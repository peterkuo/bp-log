# BP Log 交接紀錄

## 2026-12-28 · v002 Beta 本機維護

- [驗收範圍](../tools/test-profile.json) 依 16 面向核定手機、橫向及桌面。雙語維持，實機鍵盤、安裝、安全區及實體列印不能由 Chrome 模擬替代。手動輸入，無裝置讀值。
- 本次只處理跨頁儲存。範例仍會併入統計，輸入前請先清除範例。保存時重新讀取，跨頁新增保留不同 ID，過期修改、復原或還原提示核對。缺少 Web Locks 時限單頁操作。使用合成資料驗證，本機測試不對外分享。
- 參考關係見 [專案知識庫](KNOWLEDGE.md#領域與參考關係)。v001 的已發布紀錄保留，後續由發布員處理。

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境

- 9 人陪審團公投榜 **#085｜血壓與心率健康手帳 BP Log**（健康健身與醫療照護）。
- 對標 Blood Pressure App / Qardio，砍除廣告與付費匯出報表限制，聚焦 80/20 核心：大字輸入收縮壓／舒張壓／脈搏、2017 ACC/AHA 即時分級標色、自動計算台灣心臟學會／ISH 標準 722 均值、內嵌 SVG 趨勢圖、一鍵列印回診表（`@media print`），以及 JSON 備份還原／CSV 匯出／PWA 加入主畫面引導。
- 目標裝置：全裝置 RWD（行動優先 `390×844`，兼顧桌面 `1280×800` 雙欄配置）。

## 發布規格（供 GH 發布員使用）

- **專案資料夾 / GitHub 儲存庫 / Pages 路徑**：`bp-log`（預計 `https://github.com/peterkuo/bp-log`、`https://peterkuo.github.io/bp-log/`）
- **分支與 Pages 來源**：`main` 根目錄（純靜態 HTML/CSS/JS，零建置步驟）
- **當前版本**：`v001 · Beta`（`version.js`: `const RELEASE = 'v001';`）
- **英文 About 建議**：`Private, ad-free offline blood pressure & heart rate log with AHA staging, 722 averages, JSON backup, and printable doctor reports.`
- **多語目錄名稱**：`tools/directory-names.json` 已填妥全部 18 語系並通過驗證
- **GoatCounter 統計**：`https://taione.goatcounter.com/count`，固定路徑 `/bp-log/`，僅在 `https://peterkuo.github.io/bp-log/`（含 `index.html`）連線頂層可見時送出一次

## 施工前查核與適用條件

- 查核日期：2026-12-26
- 規範依據：`webapp-kit` 的 `AGENTS.md`、`START.md`、`publishing.md`、`design.md`、`languages.md`、`legal.md`、`docs/TASTE.md`。
- 使用者授權：當次明確授權一次完成實作、自動化驗收、本機 Git 首次提交、填妥多語目錄名稱與交接文件（標註待 GH 發布）、登記 Local 清單並釋放鎖，嚴禁本對話執行 `gh repo create` 或修改 `webApps`。
- 適用特例與暫緩：
  - **Beta 試作期雙語**：依 `publishing.md` 與本次指示，UI 先提供完整 `en` + `zh-TW`（其餘語系自動回退 `en`），待轉正移除 `Beta` 標記前補齊 16 語系 UI 與通過 5 角色黑盒假人驗貨（Persona QA）。
  - **分享按鈕（R053）**：屬個人健康紀錄工具，置於「？」說明頁頂端，僅分享工具網址，絕不包含血壓數據。
  - **頂列減肥（R100）**：語系選單 `#language` 收折於「？」頂端，主頁頂列只留標題、`v001 · Beta by TaiOne` 與 `？`。
  - **Siri 捷徑／多份安裝**：首版暫不實作（個人連續健康紀錄適合單一主畫面圖示＋JSON 備份）。

## 檔案分工、資料保存、版本與快取機制

- `index.html` / `style.css` / `app.js`：畫面結構、無印風暖紙樣式、`@media print` A4 回診表、表單互動、SVG 圖表與報表預覽、JSON/CSV 匯出匯入、Top Layer Undo Toast（`popover="manual"`）。
- `bp-core.js`：純函式計算核心（AHA 2017 分級、驗證、722 均值與每日時段彙整、7 天範例資料、JSON 備份解析與去重、CSV BOM＋公式注入防護、內嵌 SVG 趨勢圖產生器），零 DOM/網路依賴。
- `locales.js`：`en` + `zh-TW` 雙語字典。
- `site.js` / `sw.js` / `download.js` / `versions.js` / `version.js`：瀏覽器與主畫面快取隔離、手動更新檢查（填寫中不強制重載）、`Ctrl+S`/`⌘S` 離線下載、按需歷史版本、GoatCounter 統計隔離。
- `localStorage` 鍵：`bp-log.state.v1`（含 `schemaVersion: 1`、`initialized`、`entries`）、`bp-log.profile.v1`、`bp-log.language`。

## 本機預覽、測試與驗證指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

- 已測項目與結果（2026-12-26）：
  - `node tools/prepare-preview.mjs`：`Preview v001`（`offline.html` 同步產生）
  - `node --test tools/verify.mjs`：**22/22 PASS**（含 18 語系 `directory-names.json`、雙語 UI、GoatCounter `/bp-log/` 隔離、離線單檔、SW 快取隔離、AHA 2017 邊界、驗證、722 均值、JSON 備份／損毀防護、CSV BOM＋公式注入防護、SVG 圖表）
  - `stability-lint.mjs bp-log --strict`：**0 error(s), 0 warn(s)**
  - `stability-smoke.mjs bp-log`：**5/5 gates PASS**（乾淨載入、損毀 `localStorage` 自癒、3 視窗零溢位、離線互動、連點防呆）
  - 無頭 Edge E2E 實測（桌面 `1280×800` 與手機 `390×844`）：0 水平溢位、全可見按鈕 `≥ 44×44px` 且通過 `elementFromPoint` Hit-Test、首屏同時容納輸入卡與 722 均值主讀數、AHA 即時分級、新增／編輯／刪除與 5 秒 Undo Toast、驗證錯誤提示、回診表預覽＋`#printOnlySheet` SVG 圖表、繁中切換＋`feedback` 連結參數、清空範例保留自訂紀錄、`localStorage` 重整還原、`file://` `offline.html` 開啟與新增、`0 console.error / pageerror / HTTP >= 400`。
- 共用測試清單（Local）：已執行 `catalog.mjs --add bp-log` 與 `--refresh` 登記。
- 待實機驗收項目：iPhone Safari / iPadOS Safari / Android Chrome 主畫面安裝、頂端動態島安全區清晰度、螢幕鍵盤彈出與捲動、實機列印／PDF 輸出、離線單檔搬至空資料夾斷網開啟。
- 待 GH 發布員執行：建倉 `peterkuo/bp-log`、推送 `main`、啟用 Pages、驗證正式站 `https://peterkuo.github.io/bp-log/`、投遞 `directory-queue`（並加註 `Beta` 標籤）。

## 已知限制與下一步

- Beta 版尚未提供 16 種其他 UI 語系，轉正前須一次補齊並跑 Persona QA。
- 尚未做實機 iOS/Android 觸控與鍵盤驗證、正式站 GoatCounter 入帳查證及 Google Search Console 驗證。
- `history/index.json` 為空陣列 `[]`（首發尚無舊版）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T14:36:48.512Z
- **GitHub 儲存庫**：https://github.com/peterkuo/bp-log（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/bp-log/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs bp-log --sync --queue` 投遞至 `webApps` 待合批收錄。
