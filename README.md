# BP Log

A free, private, ad-free offline blood pressure and heart rate log for iPhone, iPad, Android phones and tablets, and desktop browsers. Built around the 80/20 essentials: large-font SYS/DIA/pulse entry, instant 2017 ACC/AHA classification, automatic 722 protocol averages, inline SVG trend charts, and one-click printable doctor visit reports.

> Live site (pending first GitHub Pages publish): `https://peterkuo.github.io/bp-log/` · Directory: [Web Apps by TaiOne](https://peterkuo.github.io/webApps/)

## Core features

- **Fast, large-font logging**: Enter systolic (SYS), diastolic (DIA), and optional pulse with automatic Morning/Evening detection and inline validation.
- **Instant AHA staging**: Color-coded 2017 ACC/AHA categories (Normal, Elevated, Stage 1 HTN, Stage 2 HTN, Hypertensive crisis).
- **Automatic 722 averages**: Computes overall 7-day average, Morning & Evening session averages, pulse mean, pulse pressure, and progress toward a full 7-day / 14-session week.
- **Trend chart & history**: Zero-dependency inline SVG trend chart with 7d / 14d / 30d / All filters, interactive point inspection, edit, and delete with 5-second Undo.
- **Printable doctor report**: Opens a clean preview with optional local-only name/medication note, KPI summary, AHA distribution, SVG chart, and daily AM/PM table formatted for A4/Letter printing or Save as PDF.
- **Ready out of the box**: Includes clearly labeled 7-day sample data on first open with one-click clear and reload options.
- **Local backup & export**: One-click JSON backup/restore (with validation and deduplication) plus UTF-8 CSV export (with formula-injection protection).

> **Disclaimer**: BP Log is a personal logging tool for clinic discussion only. It does not provide medical diagnosis or emergency advice.

## Privacy & page views

All readings, notes, and report labels stay exclusively in your browser’s `localStorage`. Nothing is uploaded to any server, and sharing from Help (?) shares only the public app link without any health data.

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/bp-log/` using a fixed title and random cache buster. It excludes URL parameters, fragments, readings, notes, and actions. Local previews, offline launches, and downloaded HTML files skip counting.

## Updates, offline use & Add to Home Screen

- **Browser tabs** check for updates when opened or reloaded.
- **Installed apps** keep a separate cached copy and update only via **? → Check for updates and install** (never reloading mid-entry).
- **Standalone offline HTML**: With the page focused, press `Ctrl+S` / `⌘S` or click **? → Download offline HTML**. Saved files stay fixed at their release even when online.
- **iPhone / iPad**: Open in Safari → Share → Add to Home Screen → Add (enable *Open as Web App* if shown).
- **Android**: Open in Chrome → `⋮` menu → Install app or Add to Home screen.

## Languages

During **Beta** (`v001 · Beta`), the UI provides complete **English** and **Traditional Chinese (`zh-TW`)** translations. Unsupported primary languages fall back to English. Full 18-locale UI translation is planned before removing the Beta label. The public directory file (`tools/directory-names.json`) already includes all 18 localized display names.

## Version history

Open **Help (?) → Version history** while online to open or download earlier releases in isolated storage without affecting your current app.

## Development

Requires Node.js 22.15+ or 24+ and Git.

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Preview opens at [http://127.0.0.1:4173/](http://127.0.0.1:4173/).

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md) · [Rights](docs/RIGHTS.md)
