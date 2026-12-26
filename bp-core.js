'use strict';

// Pure blood pressure calculation, validation, 722 Protocol, backup, CSV, and SVG chart helpers.
// Zero DOM mutations, zero network access, zero external dependencies.
const BPCore = (() => {
  const SCHEMA_VERSION = 1;
  const LIMITS = Object.freeze({
    sysMin: 40, sysMax: 300,
    diaMin: 30, diaMax: 200,
    pulseMin: 25, pulseMax: 240,
    noteMax: 140,
    profileMax: 80
  });

  const AHA_ORDER = ['normal', 'elevated', 'stage1', 'stage2', 'crisis'];
  const AHA_COLORS = Object.freeze({
    normal: '#245b42',
    elevated: '#7c560d',
    stage1: '#984410',
    stage2: '#8f2525',
    crisis: '#6e1420'
  });

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function localDateKey(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (!Number.isFinite(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function localTimeText(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (!Number.isFinite(d.getTime())) return '';
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function toDatetimeLocalValue(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (!Number.isFinite(d.getTime())) return '';
    return `${localDateKey(d)}T${localTimeText(d)}`;
  }

  function parseLocalDatetime(value) {
    if (typeof value !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
    if (m) {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0);
      return Number.isFinite(d.getTime()) ? d : null;
    }
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  function addDays(dateKey, delta) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    if (!m) return dateKey;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    d.setDate(d.getDate() + delta);
    return localDateKey(d);
  }

  function detectSlot(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (!Number.isFinite(d.getTime())) return 'am';
    return d.getHours() < 14 ? 'am' : 'pm';
  }

  // 2017 ACC/AHA blood pressure classification.
  function classifyAHA(sys, dia) {
    const s = Number(sys);
    const d = Number(dia);
    if (!Number.isFinite(s) || !Number.isFinite(d)) return null;
    if (s > 180 || d > 120) return { key: 'crisis', severity: 4, color: AHA_COLORS.crisis };
    if (s >= 140 || d >= 90) return { key: 'stage2', severity: 3, color: AHA_COLORS.stage2 };
    if (s >= 130 || d >= 80) return { key: 'stage1', severity: 2, color: AHA_COLORS.stage1 };
    if (s >= 120 && d < 80) return { key: 'elevated', severity: 1, color: AHA_COLORS.elevated };
    return { key: 'normal', severity: 0, color: AHA_COLORS.normal };
  }

  function validateReading(raw) {
    const errors = [];
    const sys = Number(raw?.sys);
    const dia = Number(raw?.dia);
    const hasPulse = raw?.pulse !== '' && raw?.pulse !== null && raw?.pulse !== undefined;
    const pulse = hasPulse ? Number(raw.pulse) : null;

    if (!Number.isInteger(sys) || sys < LIMITS.sysMin || sys > LIMITS.sysMax) errors.push('errSys');
    if (!Number.isInteger(dia) || dia < LIMITS.diaMin || dia > LIMITS.diaMax) errors.push('errDia');
    if (Number.isInteger(sys) && Number.isInteger(dia) && sys <= dia) errors.push('errOrder');
    if (hasPulse && (!Number.isInteger(pulse) || pulse < LIMITS.pulseMin || pulse > LIMITS.pulseMax)) {
      errors.push('errPulse');
    }

    const dt = raw?.recordedAt instanceof Date ? raw.recordedAt : parseLocalDatetime(raw?.recordedAt);
    if (!dt) errors.push('errTime');

    const slot = raw?.slot === 'am' || raw?.slot === 'pm' ? raw.slot : (dt ? detectSlot(dt) : 'am');
    const arm = raw?.arm === 'left' || raw?.arm === 'right' ? raw.arm : 'left';
    const note = typeof raw?.note === 'string' ? raw.note.trim().slice(0, LIMITS.noteMax) : '';

    return {
      ok: errors.length === 0,
      errors,
      entry: errors.length === 0 ? {
        id: typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : generateId(),
        recordedAt: dt.toISOString(),
        slot,
        sys,
        dia,
        pulse,
        arm,
        note,
        sample: Boolean(raw?.sample)
      } : null
    };
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'bp-' + crypto.randomUUID().slice(0, 12);
    }
    return 'bp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function mean(nums) {
    if (!nums.length) return null;
    return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
  }

  function meanFloat(nums) {
    if (!nums.length) return null;
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  }

  function avgReading(list) {
    if (!list.length) return null;
    const pulses = list.map(e => e.pulse).filter(p => Number.isFinite(p));
    const sys = meanFloat(list.map(e => e.sys));
    const dia = meanFloat(list.map(e => e.dia));
    return {
      sys: Math.round(sys),
      dia: Math.round(dia),
      sysExact: sys,
      diaExact: dia,
      pulse: pulses.length ? mean(pulses) : null,
      pp: Math.round(sys) - Math.round(dia),
      count: list.length
    };
  }

  function sortDesc(entries) {
    return [...entries].sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));
  }

  function sortAsc(entries) {
    return [...entries].sort((a, b) => new Date(a.recordedAt) - new Date(b.recordedAt));
  }

  function filterByRange(entries, rangeDays, anchorKey) {
    const sorted = sortDesc(entries);
    if (!sorted.length || rangeDays === 'all') return sorted;
    const days = Number(rangeDays);
    if (!Number.isFinite(days) || days <= 0) return sorted;
    const endKey = anchorKey || localDateKey(sorted[0].recordedAt);
    const startKey = addDays(endKey, -(days - 1));
    return sorted.filter(e => {
      const k = localDateKey(e.recordedAt);
      return k >= startKey && k <= endKey;
    });
  }

  // Computes 722 Protocol averages (7 days, 2 sessions/day AM & PM, avg per session then across sessions).
  function compute722(entries, anchorDateKey) {
    const sorted = sortAsc(entries);
    if (!sorted.length) {
      return {
        hasData: false,
        startDate: '',
        endDate: '',
        daysCovered: 0,
        sessionsCovered: 0,
        readingCount: 0,
        isComplete: false,
        overall: null,
        morning: null,
        evening: null,
        category: null,
        dayRows: []
      };
    }
    const endDate = anchorDateKey || localDateKey(sorted[sorted.length - 1].recordedAt);
    const startDate = addDays(endDate, -6);
    const inWindow = sorted.filter(e => {
      const dk = localDateKey(e.recordedAt);
      return dk >= startDate && dk <= endDate;
    });

    const byDate = new Map();
    for (const e of inWindow) {
      const dk = localDateKey(e.recordedAt);
      if (!byDate.has(dk)) byDate.set(dk, { date: dk, am: [], pm: [] });
      byDate.get(dk)[e.slot === 'pm' ? 'pm' : 'am'].push(e);
    }

    const sessionMeans = [];
    const amSessionMeans = [];
    const pmSessionMeans = [];
    let sessionsCovered = 0;

    const dayRows = [];
    for (let i = 0; i < 7; i++) {
      const dk = addDays(startDate, i);
      const bucket = byDate.get(dk);
      if (!bucket) continue;
      const amAvg = avgReading(bucket.am);
      const pmAvg = avgReading(bucket.pm);
      if (amAvg) {
        amSessionMeans.push(amAvg);
        sessionMeans.push(amAvg);
        sessionsCovered++;
      }
      if (pmAvg) {
        pmSessionMeans.push(pmAvg);
        sessionMeans.push(pmAvg);
        sessionsCovered++;
      }
      const daily = avgReading([...bucket.am, ...bucket.pm]);
      dayRows.push({
        date: dk,
        am: bucket.am,
        pm: bucket.pm,
        amAvg,
        pmAvg,
        dailyAvg: daily
      });
    }

    const summarizeSessions = list => {
      if (!list.length) return null;
      const sys = meanFloat(list.map(x => x.sysExact));
      const dia = meanFloat(list.map(x => x.diaExact));
      const pulses = list.map(x => x.pulse).filter(p => Number.isFinite(p));
      return {
        sys: Math.round(sys),
        dia: Math.round(dia),
        pulse: pulses.length ? mean(pulses) : null,
        pp: Math.round(sys) - Math.round(dia),
        sessions: list.length
      };
    };

    const overall = summarizeSessions(sessionMeans);
    const morning = summarizeSessions(amSessionMeans);
    const evening = summarizeSessions(pmSessionMeans);

    return {
      hasData: inWindow.length > 0,
      startDate,
      endDate,
      daysCovered: byDate.size,
      sessionsCovered,
      readingCount: inWindow.length,
      isComplete: byDate.size >= 7 && sessionsCovered >= 14,
      overall,
      morning,
      evening,
      category: overall ? classifyAHA(overall.sys, overall.dia) : null,
      dayRows: dayRows.reverse()
    };
  }

  function computeRangeSummary(entries) {
    const counts = { normal: 0, elevated: 0, stage1: 0, stage2: 0, crisis: 0 };
    if (!entries.length) {
      return {
        count: 0,
        avg: null,
        minSys: null, maxSys: null,
        minDia: null, maxDia: null,
        minPulse: null, maxPulse: null,
        counts,
        dayRows: []
      };
    }
    const sysVals = entries.map(e => e.sys);
    const diaVals = entries.map(e => e.dia);
    const pulseVals = entries.map(e => e.pulse).filter(p => Number.isFinite(p));
    const byDate = new Map();

    for (const e of sortAsc(entries)) {
      const cat = classifyAHA(e.sys, e.dia);
      if (cat) counts[cat.key]++;
      const dk = localDateKey(e.recordedAt);
      if (!byDate.has(dk)) byDate.set(dk, { date: dk, am: [], pm: [] });
      byDate.get(dk)[e.slot === 'pm' ? 'pm' : 'am'].push(e);
    }

    const dayRows = [...byDate.values()].reverse().map(b => ({
      date: b.date,
      am: b.am,
      pm: b.pm,
      amAvg: avgReading(b.am),
      pmAvg: avgReading(b.pm),
      dailyAvg: avgReading([...b.am, ...b.pm])
    }));

    return {
      count: entries.length,
      avg: avgReading(entries),
      minSys: Math.min(...sysVals),
      maxSys: Math.max(...sysVals),
      minDia: Math.min(...diaVals),
      maxDia: Math.max(...diaVals),
      minPulse: pulseVals.length ? Math.min(...pulseVals) : null,
      maxPulse: pulseVals.length ? Math.max(...pulseVals) : null,
      counts,
      dayRows
    };
  }

  // Realistic 7-day 722 Protocol sample dataset (28 readings, anchored to now).
  function createSampleEntries(nowInput) {
    const now = nowInput instanceof Date ? new Date(nowInput.getTime()) : new Date();
    const pattern = [
      { dayAgo: 6, am: [[128, 79, 71], [125, 78, 70]], pm: [[121, 76, 68], [119, 75, 67]] },
      { dayAgo: 5, am: [[132, 82, 74], [129, 80, 72]], pm: [[122, 77, 69], [120, 76, 68]] },
      { dayAgo: 4, am: [[124, 78, 70], [122, 77, 69]], pm: [[118, 74, 66], [117, 73, 66]] },
      { dayAgo: 3, am: [[121, 76, 68], [119, 75, 67]], pm: [[116, 73, 65], [115, 72, 64]] },
      { dayAgo: 2, am: [[126, 79, 72], [123, 77, 70]], pm: [[119, 75, 67], [118, 74, 66]] },
      { dayAgo: 1, am: [[119, 76, 69], [118, 75, 68]], pm: [[117, 74, 66], [115, 73, 65]] },
      { dayAgo: 0, am: [[118, 75, 68], [116, 74, 67]], pm: [[115, 72, 65], [114, 71, 64]] }
    ];
    const sampleNotes = {
      '6:am:0': 'Sample',
      '5:am:0': 'Slept late',
      '3:pm:1': 'After evening walk',
      '0:am:0': 'Rested 5 min'
    };
    const out = [];
    for (const day of pattern) {
      const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day.dayAgo);
      const sessions = [
        { slot: 'am', hour: 7, minute: 20, pairs: day.am },
        { slot: 'pm', hour: 21, minute: 15, pairs: day.pm }
      ];
      for (const s of sessions) {
        s.pairs.forEach(([sys, dia, pulse], idx) => {
          const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), s.hour, s.minute + idx * 2, 0, 0);
          const noteKey = `${day.dayAgo}:${s.slot}:${idx}`;
          out.push({
            id: `sample-${day.dayAgo}-${s.slot}-${idx}`,
            recordedAt: dt.toISOString(),
            slot: s.slot,
            sys,
            dia,
            pulse,
            arm: 'left',
            note: sampleNotes[noteKey] || '',
            sample: true
          });
        });
      }
    }
    return sortDesc(out);
  }

  function buildBackupPayload(entries, profile) {
    return {
      app: 'bp-log',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      profile: {
        name: typeof profile?.name === 'string' ? profile.name.slice(0, LIMITS.profileMax) : '',
        note: typeof profile?.note === 'string' ? profile.note.slice(0, LIMITS.noteMax) : ''
      },
      entries: sortDesc(entries).map(e => ({
        id: e.id,
        recordedAt: e.recordedAt,
        slot: e.slot,
        sys: e.sys,
        dia: e.dia,
        pulse: e.pulse,
        arm: e.arm,
        note: e.note || '',
        sample: Boolean(e.sample)
      }))
    };
  }

  function parseBackupPayload(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) return { ok: false, error: 'errImportFormat' };
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      return { ok: false, error: 'errImportFormat' };
    }
    const list = Array.isArray(data) ? data : (Array.isArray(data?.entries) ? data.entries : null);
    if (!list) return { ok: false, error: 'errImportFormat' };
    const entries = [];
    let skipped = 0;
    const seen = new Set();
    for (const item of list) {
      const check = validateReading(item);
      if (!check.ok) { skipped++; continue; }
      const entry = check.entry;
      const dedupeKey = entry.id || `${entry.recordedAt}|${entry.sys}|${entry.dia}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      entries.push(entry);
    }
    const profile = {
      name: typeof data?.profile?.name === 'string' ? data.profile.name.slice(0, LIMITS.profileMax) : '',
      note: typeof data?.profile?.note === 'string' ? data.profile.note.slice(0, LIMITS.noteMax) : ''
    };
    return { ok: true, entries: sortDesc(entries), skipped, profile };
  }

  function csvEscape(value) {
    let s = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replaceAll('"', '""') + '"';
    return s;
  }

  function entriesToCsv(entries, labels) {
    const headers = labels?.headers || ['Date', 'Time', 'Period', 'SYS (mmHg)', 'DIA (mmHg)', 'Pulse (bpm)', 'Arm', 'AHA Category', 'Note'];
    const lines = [headers.map(csvEscape).join(',')];
    for (const e of sortDesc(entries)) {
      const cat = classifyAHA(e.sys, e.dia);
      const slotLabel = e.slot === 'pm' ? (labels?.pm || 'Evening') : (labels?.am || 'Morning');
      const armLabel = e.arm === 'right' ? (labels?.right || 'Right') : (labels?.left || 'Left');
      const catLabel = cat ? (labels?.categories?.[cat.key] || cat.key) : '';
      lines.push([
        localDateKey(e.recordedAt),
        localTimeText(e.recordedAt),
        slotLabel,
        e.sys,
        e.dia,
        e.pulse ?? '',
        armLabel,
        catLabel,
        e.note || ''
      ].map(csvEscape).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  function escapeXml(str) {
    return String(str ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function buildTrendSvg(entries, options = {}) {
    const width = options.width || 640;
    const height = options.height || 236;
    const padL = 44;
    const padR = 16;
    const padT = 18;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const sorted = sortAsc(entries);

    if (!sorted.length) {
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="trend-svg" role="img" aria-label="${escapeXml(options.emptyLabel || 'No readings')}">
        <rect x="0" y="0" width="${width}" height="${height}" fill="none"/>
        <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#6d7872" font-size="14">${escapeXml(options.emptyLabel || 'No readings in this range')}</text>
      </svg>`;
    }

    const vals = sorted.flatMap(e => [e.sys, e.dia]);
    const minVal = Math.max(40, Math.floor((Math.min(...vals, 65) - 8) / 10) * 10);
    const maxVal = Math.min(260, Math.ceil((Math.max(...vals, 138) + 8) / 10) * 10);
    const span = Math.max(40, maxVal - minVal);
    const yOf = v => padT + plotH - ((v - minVal) / span) * plotH;
    const xOf = idx => sorted.length === 1 ? padL + plotW / 2 : padL + (idx / (sorted.length - 1)) * plotW;

    const gridSteps = [60, 80, 100, 120, 130, 140, 160, 180, 200, 220, 240].filter(v => v >= minVal && v <= maxVal);
    const bandTop = Math.max(padT, yOf(120));
    const bandBot = Math.min(padT + plotH, yOf(80));
    const normalBand = bandBot > bandTop
      ? `<rect x="${padL}" y="${bandTop.toFixed(1)}" width="${plotW}" height="${(bandBot - bandTop).toFixed(1)}" fill="#245b42" fill-opacity="0.06"/>`
      : '';

    const gridLines = gridSteps.map(v => {
      const y = yOf(v).toFixed(1);
      const isTarget = v === 120 || v === 80;
      const isThreshold = v === 130 || v === 140;
      const dash = isThreshold ? ' stroke-dasharray="4 4"' : '';
      const stroke = isTarget ? '#b9cfc4' : '#e6e3da';
      return `<line x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}" stroke="${stroke}" stroke-width="1"${dash}/>` +
        `<text x="${padL - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end" fill="#64706a" font-size="11" font-variant-numeric="tabular-nums">${v}</text>`;
    }).join('');

    const sysPath = sorted.map((e, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(e.sys).toFixed(1)}`).join(' ');
    const diaPath = sorted.map((e, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(e.dia).toFixed(1)}`).join(' ');

    const connectors = sorted.map((e, i) => {
      const x = xOf(i).toFixed(1);
      return `<line x1="${x}" y1="${yOf(e.sys).toFixed(1)}" x2="${x}" y2="${yOf(e.dia).toFixed(1)}" stroke="#d8d5cb" stroke-width="1.2"/>`;
    }).join('');

    const interactive = Boolean(options.interactive);
    const dots = sorted.map((e, i) => {
      const x = xOf(i).toFixed(1);
      const yS = yOf(e.sys).toFixed(1);
      const yD = yOf(e.dia).toFixed(1);
      const cat = classifyAHA(e.sys, e.dia);
      const tip = `${localDateKey(e.recordedAt)} ${localTimeText(e.recordedAt)} · ${e.sys}/${e.dia}${e.pulse ? ' · ' + e.pulse + ' bpm' : ''}`;
      const hitAttr = interactive ? ` data-entry-id="${escapeXml(e.id)}" tabindex="0" role="button" aria-label="${escapeXml(tip)}"` : '';
      return `<g class="chart-pt"${hitAttr}>` +
        `<title>${escapeXml(tip)}</title>` +
        `<circle cx="${x}" cy="${yS}" r="${interactive ? 5 : 3.6}" fill="${cat.color}" stroke="#fffefa" stroke-width="1.5"/>` +
        `<circle cx="${x}" cy="${yD}" r="${interactive ? 4.2 : 3.0}" fill="#536d65" stroke="#fffefa" stroke-width="1.3"/>` +
        (interactive ? `<circle cx="${x}" cy="${yS}" r="14" fill="transparent"/>` : '') +
        `</g>`;
    }).join('');

    const tickCount = Math.min(sorted.length, 6);
    const tickIndices = new Set();
    if (tickCount === 1) tickIndices.add(0);
    else {
      for (let t = 0; t < tickCount; t++) {
        tickIndices.add(Math.round((t / (tickCount - 1)) * (sorted.length - 1)));
      }
    }
    const xTicks = [...tickIndices].map(i => {
      const x = xOf(i).toFixed(1);
      const dk = localDateKey(sorted[i].recordedAt).slice(5);
      return `<text x="${x}" y="${height - 10}" text-anchor="middle" fill="#64706a" font-size="11" font-variant-numeric="tabular-nums">${escapeXml(dk)}</text>`;
    }).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="trend-svg" role="img" aria-label="${escapeXml(options.title || 'Blood pressure trend')}">
      ${normalBand}
      ${gridLines}
      ${connectors}
      <path d="${diaPath}" fill="none" stroke="#536d65" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="${sysPath}" fill="none" stroke="#2b5b52" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${xTicks}
    </svg>`;
  }

  return {
    SCHEMA_VERSION,
    LIMITS,
    AHA_ORDER,
    AHA_COLORS,
    localDateKey,
    localTimeText,
    toDatetimeLocalValue,
    parseLocalDatetime,
    addDays,
    detectSlot,
    classifyAHA,
    validateReading,
    generateId,
    avgReading,
    sortDesc,
    sortAsc,
    filterByRange,
    compute722,
    computeRangeSummary,
    createSampleEntries,
    buildBackupPayload,
    parseBackupPayload,
    csvEscape,
    entriesToCsv,
    buildTrendSvg
  };
})();

if (typeof module !== 'undefined') module.exports = BPCore;
