# bp-log 專案規則

此為獨立的 GitHub Pages Web App（**血壓與心率健康手帳 BP Log**，Top 100 #085）。先讀相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節；無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案以繁體中文溝通，公開原文與預設 HTML 為英文。

- 每次施工先依共用開工流程檢查規範更新，再按順序讀本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`、`docs/RIGHTS.md` 與 Git 工作區。預設嚴格隔離不讀其他專案。
- 版號格式維持小寫 `v` 加至少三位數字（`version.js` 內為 `const RELEASE = 'v001';`）；試作期頁首顯示低調的 `v001 · Beta by TaiOne`（純文字、不可點擊）。
- 交付前執行 `node tools/prepare-preview.mjs` 準備版號與 `offline.html`，並執行 `node --test tools/verify.mjs` 驗證靜態、雙語、離線、統計隔離、歷史版本與血壓核心計算。
- 公開收錄前 `tools/directory-names.json` 必須填妥 18 語系名稱。

## 本專案特有需求與例外

- **Beta 試作期雙語例外**：依 `publishing.md` Beta 期條款與使用者當次指示，`locales.js` 先提供完整高品質的 **`en` + `zh-TW` 雙語 UI**（其他未支援語系依 `languages.md` 規則回退至 `en`）；待轉正前（移除 `Beta` 標記）再補齊剩餘 16 語系 UI 與通過 5 角色黑盒假人驗貨（Persona QA）。`tools/directory-names.json` 已先一次備妥全部 18 語系公開名稱。
- **隱私與醫療免責底線**：100% 純前端靜態網頁（零後端、零登入、零廣告、零外部 CDN）。所有血壓／脈搏／姓名備註僅保存於本機 `localStorage`，絕不上傳或帶入網址／分享文字／GoatCounter。AHA 分級與 722 均值僅供個人紀錄與回診參考，不構成醫療診斷。
- **分享二分歸類（R053）**：本工具屬個人健康紀錄型工具，分享按鈕收置於「？」說明頁頂端，僅分享工具網址，絕不包含任何量測數據。
- **開箱體驗與備份**：首次開啟自動載入 7 天完整 722 範例資料（附明顯橫幅與一鍵清空＋Undo），並提供一鍵 JSON 備份／還原、CSV 匯出（含 UTF-8 BOM 與公式注入防護）及一鍵回診表預覽與列印（`@media print` A4/Letter 版面）。
- **GH 單線發布解耦**：新 App 首發本機完成驗收與首次 commit 後交由「GH 發布員」單線建倉與發布，開發對話不自行執行 `gh repo create`。
