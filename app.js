'use strict';

const STORAGE_KEY = 'bp-log.state.v1';
const LANG_KEY = 'bp-log.language';
const PROFILE_KEY = 'bp-log.profile.v1';

const el = id => document.getElementById(id);

let langChoice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { langChoice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

let entries = [];
let rangeDays = '7';
let currentSlot = BPCore.detectSlot(new Date());
let slotManuallyChosen = false;
let editingId = null;
let lastUndo = null;
let clearAllArmed = false;
let clearAllTimer = 0;
let deferredInstallPrompt = null;
let toastTimer = 0;
let profile = { name: '', note: '' };
let formDirtyFlag = false;

function currentLang() {
  return langChoice || detectLanguage(navigator.languages, navigator.language);
}

function t(key, vars) {
  const code = currentLang();
  const dict = messages[code] || messages.en;
  let str = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

function isFormDirty() {
  return saving || profileWrites > 0 || formDirtyFlag || Boolean(editingId) ||
    Boolean(el('sysInput')?.value.trim()) ||
    Boolean(el('diaInput')?.value.trim()) ||
    Boolean(el('pulseInput')?.value.trim()) ||
    Boolean(el('noteInput')?.value.trim());
}

// Toast with Top-Layer popover="manual" (R098) and optional Undo action (R099).
function showToast(message, options = {}) {
  const toast = el('toast');
  const textNode = el('toastText');
  const undoBtn = el('toastUndoBtn');
  if (!toast || !textNode || !undoBtn) return;

  clearTimeout(toastTimer);
  textNode.textContent = String(message ?? '');

  if (typeof options.onUndo === 'function') {
    lastUndo = options.onUndo;
    undoBtn.textContent = t('undo');
    undoBtn.hidden = false;
  } else {
    lastUndo = null;
    undoBtn.hidden = true;
  }

  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');

  const duration = options.durationMs ?? (lastUndo ? 5000 : 1800);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    lastUndo = null;
    undoBtn.hidden = true;
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, duration);
}

el('toastUndoBtn').onclick = () => {
  const fn = lastUndo;
  lastUndo = null;
  clearTimeout(toastTimer);
  const toast = el('toast');
  toast.classList.remove('show');
  el('toastUndoBtn').hidden = true;
  if (typeof toast.hidePopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
  }
  if (typeof fn === 'function') fn();
};

let snapshot = null;
let saving = false;
let profileWrites = 0;
let profileTail = Promise.resolve();

function parseStored(raw) {
  try { return JSON.parse(raw); }
  catch (error) { throw new Error('Unreadable saved data', { cause:error }); }
}

function readLog(raw) {
  if (!raw) return BPCore.createSampleEntries(new Date());
  const parsed = parseStored(raw);
  if (!Array.isArray(parsed?.entries) ||
      (parsed.schemaVersion !== undefined && parsed.schemaVersion !== BPCore.SCHEMA_VERSION)) {
    throw new Error('Unsupported log');
  }
  const list = parsed.entries.map(item => {
    const res = BPCore.validateReading(item);
    if (!res.ok) throw new Error('Invalid stored reading');
    return res.entry;
  });
  return BPCore.sortDesc(list);
}

function loadState() {
  try {
    snapshot = localStorage.getItem(STORAGE_KEY);
    entries = readLog(snapshot);
  } catch {
    entries = [];
    showToast(t('errStorage'), {durationMs: 5000});
  }
}

// Keep a short-lived revision marker while other tabs receive the storage
// event. An out-of-date tab must never overwrite a more recent revision.
function serialized(key, action) {
  if (!navigator.locks?.request) return Promise.resolve().then(action);
  const marker = key + ':saved:';
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  return navigator.locks.request(key, async () => {
    const { held } = await navigator.locks.query();
    const latest = Math.max(0, ...held.filter(l => l.name.startsWith(marker))
      .map(l => Number(l.name.slice(marker.length))));
    if (latest) {
      for (let i = 0; i < 10; i++) {
        const current = parseStored(localStorage.getItem(key));
        if (current?.revision >= latest) break;
        if (i === 9) return null;
        await delay(10);
      }
    }
    const result = action();
    if (result) {
      await new Promise(resolve => {
        navigator.locks.request(marker + result.revision, {mode:'shared'}, () => {
          resolve();
          return delay(1000);
        }).catch(resolve);
      });
    }
    return result;
  });
}

function warnUser(message) {
  const box = el('formError');
  box.textContent = t(message);
  box.hidden = false;
  showToast(t(message), {durationMs: 5000});
}

// Only additions may rebase on a newer log. All destructive operations,
// including undo and import, require the exact snapshot the user inspected.
async function changeLog(transform, message, options = {}) {
  if (saving) return;
  saving = true;
  const expected = snapshot;
  const inputs = Array.from(el('bpForm').elements).filter(e => !e.disabled);
  inputs.forEach(e => { e.disabled = true; });
  try {
    const saved = await serialized(STORAGE_KEY, () => {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw !== expected && !options.append) return null;
      const previous = raw === expected && !raw ? entries.slice() : readLog(raw);
      const next = transform(previous);
      if (!next) return null;
      const clean = BPCore.sortDesc(next);
      const revision = (parseStored(raw)?.revision || 0) + 1;
      const text = JSON.stringify({schemaVersion:BPCore.SCHEMA_VERSION, initialized:true, revision, entries:clean});
      localStorage.setItem(STORAGE_KEY, text);
      return {text, previous, clean, revision};
    });
    if (!saved) return warnUser('conflict');
    snapshot = saved.text;
    entries = saved.clean;
    el('formError').hidden = true;
    if (options.reset) resetForm();
    renderAll();
    if (el('reportDialog').open) syncReportPreview();
    if (options.after) await options.after();
    if (message) {
      showToast(message, {onUndo: () => changeLog(() => saved.previous, null, {after:options.onRestore})});
    }
  } catch {
    warnUser('errStorage');
  } finally {
    inputs.forEach(e => { e.disabled = false; });
    saving = false;
  }
}

function readProfile() {
  const parsed = parseStored(localStorage.getItem(PROFILE_KEY));
  return {
    name: typeof parsed?.name === 'string' ? parsed.name.slice(0, BPCore.LIMITS.profileMax) : '',
    note: typeof parsed?.note === 'string' ? parsed.note.slice(0, BPCore.LIMITS.noteMax) : '',
    revision: parsed?.revision || 0
  };
}
function loadProfile() {
  try {
    const {name, note} = readProfile();
    profile = {name, note};
  } catch { warnUser('errStorage'); }
}
function saveProfile(field, value, previous) {
  profileWrites++;
  profileTail = profileTail.then(async () => {
    const saved = await serialized(PROFILE_KEY, () => {
      const remote = readProfile();
      if (remote[field] !== previous && remote[field] !== value) return null;
      remote[field] = value;
      remote.revision++;
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(remote)); }
      catch (error) { throw new Error('Profile unavailable', { cause:error }); }
      return remote;
    });
    if (!saved) warnUser('conflict');
  }).catch(() => warnUser('errStorage')).finally(() => { profileWrites--; });
  return profileTail;
}


// Language setup inside Help dialog (R100).
const languageSelect = el('language');
languageSelect.add(new Option('', 'auto'));
for (const [code, dict] of Object.entries(messages)) {
  languageSelect.add(new Option(dict.name, code));
}

function ahaLabel(key) {
  const map = {
    normal: 'ahaNormal',
    elevated: 'ahaElevated',
    stage1: 'ahaStage1',
    stage2: 'ahaStage2',
    crisis: 'ahaCrisis'
  };
  return t(map[key] || 'ahaNormal');
}

function ahaHint(key) {
  const map = {
    normal: 'ahaHintNormal',
    elevated: 'ahaHintElevated',
    stage1: 'ahaHintStage1',
    stage2: 'ahaHintStage2',
    crisis: 'ahaHintCrisis'
  };
  return t(map[key] || 'ahaHintNormal');
}

function translate() {
  const code = currentLang();
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t('appTitle');
  languageSelect.options[0].textContent = t('auto');
  languageSelect.value = langChoice || 'auto';

  el('version').textContent = `${RELEASE} · ${t('betaLabel')}`;
  for (const id of ['language', 'help', 'close']) {
    const node = el(id);
    if (node) node.setAttribute('aria-label', t(id));
  }
  el('closeReport').setAttribute('aria-label', t('close'));

  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = t(node.dataset.text);
  }
  for (const node of document.querySelectorAll('[data-placeholder]')) {
    node.setAttribute('placeholder', t(node.dataset.placeholder));
  }
  el('entryHeading').textContent = editingId ? t('editingTitle') : t('entryTitle');
  el('saveBtn').textContent = editingId ? t('updateReading') : t('saveReading');
  if (clearAllArmed) el('clearAllBtn').textContent = t('clearAllConfirm');

  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'bp-log', v: RELEASE, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }

  renderAll();
}

languageSelect.onchange = () => {
  langChoice = matchLanguage(languageSelect.value);
  try {
    if (langChoice) localStorage.setItem(LANG_KEY, langChoice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    try {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    } catch {}
  }
  translate();
};

window.addEventListener('languagechange', () => {
  if (!langChoice) translate();
});

// Slot & live AHA classification preview.
function setSlot(slot, manual = false) {
  currentSlot = slot === 'pm' ? 'pm' : 'am';
  if (manual) slotManuallyChosen = true;
  el('slotAmBtn').setAttribute('aria-pressed', String(currentSlot === 'am'));
  el('slotPmBtn').setAttribute('aria-pressed', String(currentSlot === 'pm'));
}

el('slotAmBtn').onclick = () => setSlot('am', true);
el('slotPmBtn').onclick = () => setSlot('pm', true);

el('timeInput').onchange = () => {
  if (slotManuallyChosen || !el('timeInput').value) return;
  const dt = BPCore.parseLocalDatetime(el('timeInput').value);
  if (dt) setSlot(BPCore.detectSlot(dt), false);
};

function updateLiveAha() {
  const sysVal = el('sysInput').value.trim();
  const diaVal = el('diaInput').value.trim();
  const box = el('liveAha');
  const txt = el('liveAhaText');
  const hint = el('liveAhaHint');
  const sys = Number(sysVal);
  const dia = Number(diaVal);

  if (!sysVal || !diaVal || !Number.isFinite(sys) || !Number.isFinite(dia) ||
      sys < BPCore.LIMITS.sysMin || dia < BPCore.LIMITS.diaMin || sys <= dia) {
    box.dataset.level = 'idle';
    txt.textContent = t('awaitingInput');
    hint.textContent = '';
    return;
  }
  const cat = BPCore.classifyAHA(sys, dia);
  box.dataset.level = cat.key;
  txt.textContent = ahaLabel(cat.key);
  hint.textContent = ahaHint(cat.key);
}

for (const id of ['sysInput', 'diaInput', 'pulseInput', 'noteInput']) {
  el(id).addEventListener('input', () => {
    formDirtyFlag = true;
    el('formError').hidden = true;
    if (id === 'sysInput' || id === 'diaInput') updateLiveAha();
  });
}

function resetForm() {
  editingId = null;
  formDirtyFlag = false;
  slotManuallyChosen = false;
  el('bpForm').reset();
  const now = new Date();
  el('timeInput').value = BPCore.toDatetimeLocalValue(now);
  el('armSelect').value = 'left';
  setSlot(BPCore.detectSlot(now), false);
  el('formError').hidden = true;
  el('cancelEditBtn').hidden = true;
  el('entryHeading').textContent = t('entryTitle');
  el('saveBtn').textContent = t('saveReading');
  updateLiveAha();
}

el('cancelEditBtn').onclick = () => resetForm();

el('bpForm').onsubmit = event => {
  event.preventDefault();
  const timeVal = el('timeInput').value || BPCore.toDatetimeLocalValue(new Date());
  const raw = {
    id: editingId || undefined,
    recordedAt: timeVal,
    slot: currentSlot,
    sys: el('sysInput').value.trim(),
    dia: el('diaInput').value.trim(),
    pulse: el('pulseInput').value.trim(),
    arm: el('armSelect').value,
    note: el('noteInput').value,
    sample: false
  };
  const result = BPCore.validateReading(raw);
  const errBox = el('formError');
  if (!result.ok) {
    errBox.textContent = result.errors.map(code => t(code)).join(' ');
    errBox.hidden = false;
    return;
  }
  errBox.hidden = true;

  const id = editingId;
  changeLog(list => {
    if (id) return list.some(e => e.id === id)
      ? list.map(e => e.id === id ? result.entry : e) : null;
    return list.some(e => e.id === result.entry.id) ? null : [result.entry, ...list];
  }, t(id ? 'updatedToast' : 'savedToast'), {append:!id, reset:true});
};

function startEdit(entryId) {
  const target = entries.find(e => e.id === entryId);
  if (!target) return;
  editingId = target.id;
  el('sysInput').value = String(target.sys);
  el('diaInput').value = String(target.dia);
  el('pulseInput').value = target.pulse ?? '';
  el('timeInput').value = BPCore.toDatetimeLocalValue(target.recordedAt);
  el('armSelect').value = target.arm || 'left';
  el('noteInput').value = target.note || '';
  setSlot(target.slot, true);
  el('moreDetails').open = true;
  el('cancelEditBtn').hidden = false;
  el('entryHeading').textContent = t('editingTitle');
  el('saveBtn').textContent = t('updateReading');
  el('formError').hidden = true;
  updateLiveAha();
  el('sysInput').focus({ preventScroll: false });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteEntry(entryId) {
  changeLog(list => list.filter(e => e.id !== entryId), t('deletedToast'), {reset:editingId === entryId});
}

el('clearSampleBtn').onclick = () =>
  changeLog(list => list.filter(e => !e.sample), t('clearedSampleToast'));

el('loadSampleBtn').onclick = () => {
  changeLog(list => [...list.filter(e => !e.sample), ...BPCore.createSampleEntries(new Date())],
    t('sampleLoadedToast'));
};

el('clearAllBtn').onclick = () => {
  if (!clearAllArmed) {
    clearAllArmed = true;
    el('clearAllBtn').textContent = t('clearAllConfirm');
    clearTimeout(clearAllTimer);
    clearAllTimer = setTimeout(() => {
      clearAllArmed = false;
      el('clearAllBtn').textContent = t('clearAllData');
    }, 4500);
    return;
  }
  clearTimeout(clearAllTimer);
  clearAllArmed = false;
  el('clearAllBtn').textContent = t('clearAllData');
  changeLog(() => [], t('allClearedToast'), {reset:true});
};

// Range switcher.
const rangeBtns = ['range7Btn', 'range14Btn', 'range30Btn', 'rangeAllBtn'];
for (const id of rangeBtns) {
  el(id).onclick = () => {
    rangeDays = el(id).dataset.range;
    for (const bid of rangeBtns) {
      el(bid).setAttribute('aria-pressed', String(bid === id));
    }
    renderChartAndHistory();
  };
}

// Rendering helpers.
function renderSampleBanner() {
  const hasSample = entries.some(e => e.sample);
  el('sampleBanner').hidden = !hasSample;
}

function renderSummary() {
  const s = BPCore.compute722(entries);
  const badge = el('avg722Badge');
  if (!s.hasData || !s.overall) {
    el('avg722Sys').textContent = '--';
    el('avg722Dia').textContent = '--';
    el('avgAm').textContent = '--/--';
    el('avgPm').textContent = '--/--';
    el('avgPulse').textContent = '--';
    el('avgPp').textContent = '--';
    badge.hidden = true;
    el('progressFill').style.width = '0%';
    el('progressBar').setAttribute('aria-valuenow', '0');
    el('progressText').textContent = t('protocolNoData');
    return;
  }
  el('avg722Sys').textContent = String(s.overall.sys);
  el('avg722Dia').textContent = String(s.overall.dia);
  el('avgAm').textContent = s.morning ? `${s.morning.sys}/${s.morning.dia}` : '--/--';
  el('avgPm').textContent = s.evening ? `${s.evening.sys}/${s.evening.dia}` : '--/--';
  el('avgPulse').textContent = s.overall.pulse !== null ? `${s.overall.pulse}` : '--';
  el('avgPp').textContent = `${s.overall.pp}`;
  badge.dataset.level = s.category.key;
  badge.textContent = ahaLabel(s.category.key);
  badge.hidden = false;

  const pct = Math.min(100, Math.round((s.sessionsCovered / 14) * 100));
  el('progressFill').style.width = `${pct}%`;
  el('progressBar').setAttribute('aria-valuenow', String(s.sessionsCovered));
  const prog = t('progressDays', { d: s.daysCovered, s: s.sessionsCovered, r: s.readingCount });
  el('progressText').textContent = s.isComplete ? `${prog} · ${t('protocolComplete')}` : prog;
}

function renderChartAndHistory() {
  const filtered = BPCore.filterByRange(entries, rangeDays);
  el('chartBox').innerHTML = BPCore.buildTrendSvg(filtered, {
    width: 640,
    height: 236,
    interactive: true,
    title: t('chartTitle'),
    emptyLabel: t('chartEmpty')
  });
  el('chartInspect').textContent = t('chartTapHint');

  for (const pt of el('chartBox').querySelectorAll('.chart-pt[data-entry-id]')) {
    const inspect = () => {
      const target = entries.find(e => e.id === pt.dataset.entryId);
      if (!target) return;
      const cat = BPCore.classifyAHA(target.sys, target.dia);
      const hr = target.pulse !== null ? ` · ${target.pulse} bpm` : '';
      el('chartInspect').textContent =
        `${BPCore.localDateKey(target.recordedAt)} ${BPCore.localTimeText(target.recordedAt)} · ${target.sys}/${target.dia}${hr} (${ahaLabel(cat.key)})`;
    };
    pt.addEventListener('click', inspect);
    pt.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); inspect(); }
    });
  }

  el('historyCount').textContent = t('readingsCount', { n: filtered.length });
  const container = el('historyList');
  container.replaceChildren();

  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = t('historyEmpty');
    container.append(empty);
    return;
  }

  const groups = new Map();
  for (const e of filtered) {
    const dk = BPCore.localDateKey(e.recordedAt);
    if (!groups.has(dk)) groups.set(dk, []);
    groups.get(dk).push(e);
  }

  for (const [dateKey, list] of groups.entries()) {
    const group = document.createElement('div');
    const head = document.createElement('div');
    head.className = 'day-group-head';
    head.textContent = dateKey;
    group.append(head);

    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'entry-row';

      const meta = document.createElement('div');
      meta.className = 'entry-meta';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = BPCore.localTimeText(item.recordedAt);
      const slotSpan = document.createElement('span');
      slotSpan.textContent = `${item.slot === 'pm' ? t('slotPm') : t('slotAm')} · ${item.arm === 'right' ? t('armRight') : t('armLeft')}`;
      meta.append(timeSpan, slotSpan);

      const val = document.createElement('div');
      val.className = 'entry-val';
      const bp = document.createElement('span');
      bp.className = 'entry-bp';
      bp.dir = 'ltr';
      bp.textContent = `${item.sys}/${item.dia}`;
      val.append(bp);

      if (item.pulse !== null) {
        const hr = document.createElement('span');
        hr.className = 'entry-hr';
        hr.dir = 'ltr';
        hr.textContent = `${item.pulse} bpm`;
        val.append(hr);
      }

      const cat = BPCore.classifyAHA(item.sys, item.dia);
      const pill = document.createElement('span');
      pill.className = 'aha-pill';
      pill.dataset.level = cat.key;
      pill.textContent = ahaLabel(cat.key);
      val.append(pill);

      if (item.sample) {
        const st = document.createElement('span');
        st.className = 'sample-tag';
        st.textContent = t('sampleTag');
        val.append(st);
      }

      const btns = document.createElement('div');
      btns.className = 'entry-btns';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mini-btn';
      editBtn.textContent = t('edit');
      editBtn.onclick = () => startEdit(item.id);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn del';
      delBtn.textContent = t('delete');
      delBtn.onclick = () => deleteEntry(item.id);
      btns.append(editBtn, delBtn);

      row.append(meta, val, btns);

      if (item.note) {
        const note = document.createElement('div');
        note.className = 'entry-note';
        note.textContent = item.note;
        row.append(note);
      }
      group.append(row);
    }
    container.append(group);
  }
}

// Printable Doctor Visit Report builder (DOM nodes only; zero untrusted innerHTML).
function formatSessionReadings(list, avg) {
  if (!list.length) return '—';
  const vals = list.map(e => `${e.sys}/${e.dia}${e.pulse !== null ? ` (${e.pulse})` : ''}`).join(', ');
  if (list.length > 1 && avg) return `${vals} → ${avg.sys}/${avg.dia}`;
  return vals;
}

function buildReportSheetElement() {
  const sheet = document.createElement('article');
  sheet.className = 'report-sheet';

  const filtered = BPCore.filterByRange(entries, rangeDays);
  const s722 = BPCore.compute722(entries);
  const rSum = BPCore.computeRangeSummary(filtered);
  const periodLabel = filtered.length
    ? `${BPCore.localDateKey(filtered[filtered.length - 1].recordedAt)} – ${BPCore.localDateKey(filtered[0].recordedAt)}`
    : t('reportAll');

  const head = document.createElement('div');
  head.className = 'report-sheet-head';
  const titleWrap = document.createElement('div');
  const h3 = document.createElement('h3');
  h3.textContent = `${t('appSubtitle')} (${t('reportDialogTitle')})`;
  titleWrap.append(h3);
  const meta = document.createElement('div');
  meta.className = 'report-meta';
  meta.textContent = `${t('reportPeriod')}: ${periodLabel} · ${t('reportPrintedAt')}: ${BPCore.localDateKey(new Date())}`;
  head.append(titleWrap, meta);
  sheet.append(head);

  if (profile.name || profile.note) {
    const prof = document.createElement('div');
    prof.className = 'report-profile';
    const parts = [];
    if (profile.name) parts.push(profile.name);
    if (profile.note) parts.push(profile.note);
    prof.textContent = parts.join(' — ');
    sheet.append(prof);
  }

  if (!filtered.length) {
    const p = document.createElement('p');
    p.textContent = t('reportNoData');
    sheet.append(p);
    return sheet;
  }

  const kpis = document.createElement('div');
  kpis.className = 'report-kpis';
  const items = [
    [t('protocolTitle'), s722.overall ? `${s722.overall.sys}/${s722.overall.dia} mmHg` : '—'],
    [t('morningAvg'), s722.morning ? `${s722.morning.sys}/${s722.morning.dia} mmHg` : '—'],
    [t('eveningAvg'), s722.evening ? `${s722.evening.sys}/${s722.evening.dia} mmHg` : '—'],
    [t('pulseAvg'), rSum.avg?.pulse !== null && rSum.avg?.pulse !== undefined ? `${rSum.avg.pulse} bpm` : '—']
  ];
  for (const [lbl, val] of items) {
    const card = document.createElement('div');
    card.className = 'report-kpi';
    const s = document.createElement('span');
    s.textContent = lbl;
    const st = document.createElement('strong');
    st.dir = 'ltr';
    st.textContent = val;
    card.append(s, st);
    kpis.append(card);
  }
  sheet.append(kpis);

  const dist = document.createElement('div');
  dist.className = 'report-dist';
  for (const key of BPCore.AHA_ORDER) {
    if (!rSum.counts[key]) continue;
    const pill = document.createElement('span');
    pill.className = 'aha-pill';
    pill.dataset.level = key;
    pill.textContent = `${ahaLabel(key)}: ${rSum.counts[key]}`;
    dist.append(pill);
  }
  if (rSum.minSys !== null) {
    const rng = document.createElement('span');
    rng.className = 'aha-pill';
    rng.textContent = `${t('reportRangeLabel')}: ${rSum.minSys}–${rSum.maxSys} / ${rSum.minDia}–${rSum.maxDia}`;
    dist.append(rng);
  }
  sheet.append(dist);

  const chartWrap = document.createElement('div');
  chartWrap.className = 'report-chart-wrap';
  chartWrap.innerHTML = BPCore.buildTrendSvg(filtered, {
    width: 680,
    height: 190,
    interactive: false,
    title: t('chartTitle'),
    emptyLabel: t('chartEmpty')
  });
  sheet.append(chartWrap);

  const tableWrap = document.createElement('div');
  tableWrap.className = 'report-table-wrap';
  const table = document.createElement('table');
  table.className = 'report-table';
  const thead = document.createElement('thead');
  const htr = document.createElement('tr');
  for (const key of ['reportTableDate', 'reportTableAm', 'reportTablePm', 'reportTableAvg', 'reportTableNote']) {
    const th = document.createElement('th');
    th.textContent = t(key);
    htr.append(th);
  }
  thead.append(htr);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const day of rSum.dayRows) {
    const tr = document.createElement('tr');
    const tdDate = document.createElement('td');
    tdDate.textContent = day.date;
    const tdAm = document.createElement('td');
    tdAm.dir = 'ltr';
    tdAm.textContent = formatSessionReadings(day.am, day.amAvg);
    const tdPm = document.createElement('td');
    tdPm.dir = 'ltr';
    tdPm.textContent = formatSessionReadings(day.pm, day.pmAvg);
    const tdAvg = document.createElement('td');
    tdAvg.dir = 'ltr';
    tdAvg.textContent = day.dailyAvg
      ? `${day.dailyAvg.sys}/${day.dailyAvg.dia}${day.dailyAvg.pulse !== null ? ` · ${day.dailyAvg.pulse}` : ''}`
      : '—';
    const tdNote = document.createElement('td');
    const notes = [...day.am, ...day.pm].map(e => e.note).filter(Boolean);
    tdNote.textContent = notes.join('; ');
    tr.append(tdDate, tdAm, tdPm, tdAvg, tdNote);
    tbody.append(tr);
  }
  table.append(tbody);
  tableWrap.append(table);
  sheet.append(tableWrap);

  const disc = document.createElement('p');
  disc.className = 'report-disclaimer';
  disc.textContent = t('reportDisclaimer');
  sheet.append(disc);

  return sheet;
}

function syncReportPreview() {
  const preview = el('reportPreview');
  const printOnly = el('printOnlySheet');
  preview.replaceChildren(buildReportSheetElement());
  printOnly.replaceChildren(buildReportSheetElement());
}

el('printBtn').onclick = () => {
  el('reportNameInput').value = profile.name;
  el('reportNoteInput').value = profile.note;
  syncReportPreview();
  el('reportDialog').showModal();
};

for (const [id, field] of [['reportNameInput', 'name'], ['reportNoteInput', 'note']]) {
  el(id).addEventListener('input', () => {
    const previous = profile[field];
    profile[field] = el(id).value.trim();
    saveProfile(field, profile[field], previous);
    syncReportPreview();
  });
}

el('doPrintBtn').onclick = () => {
  syncReportPreview();
  if (typeof window.print === 'function') window.print();
};

window.addEventListener('beforeprint', () => syncReportPreview());

// JSON Backup / Restore & CSV Export.
function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

el('exportJsonBtn').onclick = () => {
  const payload = BPCore.buildBackupPayload(entries, profile);
  const stamp = BPCore.localDateKey(new Date());
  downloadBlob(JSON.stringify(payload, null, 2), `bp-log-backup-${stamp}.json`, 'application/json');
  showToast(t('exportJsonToast'));
};

el('importJsonBtn').onclick = () => {
  el('importJsonInput').value = '';
  el('importJsonInput').click();
};

el('importJsonInput').onchange = async () => {
  const file = el('importJsonInput').files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const res = BPCore.parseBackupPayload(text);
    if (!res.ok) {
      showToast(t(res.error || 'errImportFormat'), { durationMs: 3200 });
      return;
    }
    const incoming = res.entries;
    const addedFields = ['name','note'].filter(f => !profile[f] && res.profile[f]);
    const updateProfile = async restore => {
      for (const field of addedFields) {
        const before = restore ? res.profile[field] : '';
        if (profile[field] !== before) continue;
        profile[field] = restore ? '' : res.profile[field];
        await saveProfile(field, profile[field], before);
      }
    };
    const msg = res.skipped
      ? t('importSkippedToast', { n: incoming.length, s: res.skipped })
      : t('importSuccessToast', { n: incoming.length });
    await changeLog(list => {
      const map = new Map(list.map(e => [e.id, e]));
      for (const e of incoming) {
        if (map.has(e.id) && JSON.stringify(map.get(e.id)) !== JSON.stringify(e)) return null;
        map.set(e.id, e);
      }
      return [...map.values()];
    }, msg, {after:() => updateProfile(false), onRestore:() => updateProfile(true), reset:!!editingId});

  } catch {
    showToast(t('errImportFormat'), { durationMs: 3200 });
  }
};

el('exportCsvBtn').onclick = () => {
  const csv = BPCore.entriesToCsv(entries, {
    headers: t('csvHeaders').split(','),
    am: t('slotAm'),
    pm: t('slotPm'),
    left: t('armLeft'),
    right: t('armRight'),
    categories: {
      normal: t('ahaNormal'),
      elevated: t('ahaElevated'),
      stage1: t('ahaStage1'),
      stage2: t('ahaStage2'),
      crisis: t('ahaCrisis')
    }
  });
  const stamp = BPCore.localDateKey(new Date());
  downloadBlob(csv, `bp-log-${stamp}.csv`, 'text/csv;charset=utf-8');
  showToast(t('exportCsvToast'));
};

// Share app URL only (R053 — personal health logger, never includes health readings).
el('shareBtn').onclick = async () => {
  const shareUrl = 'https://peterkuo.github.io/bp-log/';
  const text = `${t('shareText')}\n${shareUrl}`;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: t('appTitle'), text: t('shareText'), url: shareUrl });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(t('shareCopied'));
      return;
    }
  } catch {}
  showToast(shareUrl, { durationMs: 3500 });
};

const installPwaBtn = el('installPwaBtn');
if (installPwaBtn) {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installPwaBtn.hidden = false;
  });

  installPwaBtn.onclick = async () => {
    if (!deferredInstallPrompt) return;
    try {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
    } catch {}
    deferredInstallPrompt = null;
    installPwaBtn.hidden = true;
  };
}

// Help dialog & keyboard shortcut (`?`).
el('help').onclick = () => el('helpDialog').showModal();
document.addEventListener('keydown', event => {
  if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!el('helpDialog').open && !el('reportDialog').open) {
      event.preventDefault();
      el('helpDialog').showModal();
    }
  }
});

// Gentle global error boundary (recovers in-place cleanly in both web and offline modes).
el('reloadBtn').onclick = () => {
  const banner = el('runtimeErrorBanner');
  if (banner) banner.hidden = true;
  loadState();
  loadProfile();
  resetForm();
  translate();
};
window.addEventListener('error', () => {
  const banner = el('runtimeErrorBanner');
  if (banner) banner.hidden = false;
});
window.addEventListener('unhandledrejection', () => {
  const banner = el('runtimeErrorBanner');
  if (banner) banner.hidden = false;
});

function renderAll() {
  renderSampleBanner();
  renderSummary();
  renderChartAndHistory();
}

// Initialize.
loadState();
loadProfile();
const initNow = new Date();
el('timeInput').value = BPCore.toDatetimeLocalValue(initNow);
setSlot(BPCore.detectSlot(initNow), false);
translate();
