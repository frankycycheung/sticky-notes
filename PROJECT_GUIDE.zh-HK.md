# Sticky Notes 專案指南

## 功能概覽

### 現有功能

- **獨立便條視窗：** 每張便條都是透明、無邊框的 Tauri 視窗，支援置頂、精簡／展開模式，以及文字或待辦清單內容。
- **簡約便條外觀：** 頂部 15px 拖曳區、柔和紙張紋理與陰影；控制項只會在滑鼠懸停或鍵盤聚焦時顯示。
- **便條管理器：** 搜尋、分類、自訂拖曳排序、置頂、顏色、已開啟視窗追蹤及便條操作。
- **附件：** 可透過檔案選擇器或拖放新增一般檔案、以系統預設程式開啟，或移除附件連結而不刪除原始檔案。
- **整理與紀錄：** 待辦事項檢視、時間軸、可還原的軟刪除回收桶，以及 JSON／CSV 匯出。
- **番茄鐘：** 正計時／倒數計時、計次、歷史紀錄、統計資料，以及精簡的置頂計時器。
- **系統功能：** 全域快速鍵、系統匣選單、螢幕邊緣吸附、私人分類鎖定及已簽署的應用程式內更新。
- **語言：** 以英文為基礎文字，並可選擇英文或香港繁體中文（`zh-HK`）。
- **優先順序管理：** 管理器以紅／黃／綠色條顯示優先順序，便條內可選擇優先順序；支援優先排序、自動置頂高優先順序便條及依優先順序排列已開啟的視窗。
- **字體與便條紙：** 每張便條可設定字型、12–32px 字體大小、文字顏色、柔和便條紙顏色，以及粗體／斜體／底線／文字顏色等文字格式。
- **圖片：** 可透過圖片選擇器、拖放或編輯時按 Ctrl+V 新增圖片。圖片會縮放並編碼為 WebP，儲存於本機應用程式資料目錄，並可在便條內調整大小或全尺寸預覽。
- **繪圖覆蓋層：** 畫筆及螢光筆筆跡會以正規化向量筆劃儲存；繪圖模式會鎖定文字編輯，並支援逐筆擦除、復原及 Ctrl+Shift+D 快速鍵。

## 使用者指南

### 目前操作方式

- 預設全域快速鍵：`Ctrl+Shift+N` 建立文字便條、`Ctrl+Shift+V` 從剪貼簿文字建立便條、`Ctrl+Shift+Q` 開啟快速輸入，以及 `Ctrl+Shift+P` 切換番茄鐘視窗。可於 **設定 → 快速鍵** 修改。
- 將便條置頂可讓它顯示於其他視窗上方。雙擊管理器便條卡或便條內容，可切換精簡與展開模式。
- 按一下便條頂部的優先順序圓點，可選擇高、中或低；管理器卡片的左側色條分別顯示紅、黃或綠色。於 **設定 → 一般** 開啟 **高優先順序自動置頂**，讓新設為高優先順序的便條顯示於其他視窗上方。
- 使用管理器排序選單，依優先順序排列清單，或沿螢幕邊緣排列目前已開啟的便條。
- 滑鼠懸停或以鍵盤聚焦便條，可顯示控制項；整潔的頂部邊緣仍可用來拖曳視窗。
- 在管理器選擇便條的標記顏色；顏色會顯示於卡片的便條圖示。展開便條後，可使用精簡樣式控制項選擇字型、大小、文字顏色及便條紙顏色；選取文字後可使用文字格式工具列。
- 將一般檔案拖放至便條，或使用附件選擇器新增附件。使用圖片按鈕、拖放圖片，或在編輯器中按 Ctrl+V 貼上螢幕截圖，即可建立最佳化圖片預覽；可從預覽右下角調整大小，按一下圖片可檢視全尺寸預覽。
- 使用鉛筆按鈕或 Ctrl+Shift+D 切換繪圖模式。可選擇畫筆、螢光筆或橡皮擦；繪圖模式開啟時按 Ctrl+Z 可復原上一筆。關閉繪圖模式即可繼續編輯文字。已儲存的筆跡會在精簡模式中保持顯示，並隨便條縮放。
- 已刪除的便條會保留在回收桶中，可於自動清理前還原。
- 前往 **設定 → 一般 → 語言**，切換英文或香港繁體中文。Windows 語言不是 `zh-HK` 時，應用程式預設使用英文，直至使用者自行選擇語言。

## 開發者指南

### 技術堆疊與目錄結構

- 前端：React 19、TypeScript、Vite 及 Lucide 圖示。
- 桌面與後端：Tauri v2 及 Rust。管理器、便條、快速輸入及番茄鐘視窗各自使用獨立 HTML 入口。
- 資料持久化：透過 `rusqlite` 使用 SQLite；Tauri 指令位於 `src-tauri/src/main.rs`。

```text
index.html / note.html / capture.html / pomodoro.html
src/
  App.tsx, NoteApp.tsx, CaptureApp.tsx, PomodoroApp.tsx
  components/       共用管理器／設定／待辦事項／時間軸介面
  hooks/            視窗與計時器 hooks
  pomodoro/         計時器資料輔助程式與偏好設定
  types.ts          與 Rust payload 對應的前端模型
src-tauri/
  src/main.rs       Tauri 初始化、指令、系統匣、動態便條視窗
  src/db.rs         SQLite 結構、遷移、模型及查詢
  capabilities/     Tauri v2 視窗／API 權限
  tauri.conf.json   視窗、前端、安全性及打包設定
```

### SQLite 與本機資產

- `db::init_db` 建立基礎資料表；`db::migrate` 透過 `meta.schema_version` 執行資料庫遷移。目前 schema 版本為 5。
- 新增欄位時，須同步更新 Rust 資料庫結構、`NOTE_COLS`／row mapping、TypeScript 介面及測試 fixtures。遷移須可安全重複執行，並保留現有便條與分類資料。
- 多個便條欄位使用專用原子指令更新；優先順序、字體、便條紙顏色、筆跡、置頂、分類及視窗樣式不可加入可能包含舊資料的整筆便條寫入流程。
- `content` 保留純文字供搜尋及匯出使用；`rich_content` 儲存經清理的文字格式標記。筆跡以 JSON 儲存，座標正規化至 0–1。
- 已安裝版本將資料儲存在 `%APPDATA%\com.stickynotes.app`；便攜版本在存在 `portable.txt` 時，使用執行檔旁的 `data\` 目錄。
- 一般檔案附件保留原始路徑。最佳化圖片以 WebP 格式儲存在 `<resolved app data>\images\`；SQLite 只儲存相對路徑，並以 `managed = 1` 標記。Asset protocol 權限只授予受管理的圖片檔案。

### 本地化

- `src/i18n/en.ts` 的英文文字是來源。於 `t()` 呼叫中使用小寫開頭的 camelCase 查找鍵（例如 `deleteNote`），並在 `src/i18n/zh-HK.ts` 維持相同鍵值。
- 只支援英文（`en`）及香港繁體中文（`zh-HK`）。保留使用者撰寫的便條內容及資料庫儲存的分類名稱。
- 資料庫沒有分別標記原有的預設分類。介面及 CSV 匯出會翻譯與六個舊預設名稱完全相同的分類，包括同名的自訂分類；其他名稱不變。JSON 匯出保留儲存的原始名稱，不會改寫以前產生的標題及計次名稱。

### Windows 開發與打包

需求：Windows 10／11、Node.js、穩定版 Rust、WebView2 及 Tauri v2 Windows 開發先決條件。

```powershell
npm install
npm run build
npm run lint
node --test tests\i18n.test.cjs
node --test tests\fileDrop.test.cjs
npm run tauri dev
npm run tauri build
npm run tauri:portable
cargo test --offline --manifest-path src-tauri/Cargo.toml
```

`npm run build` 會先執行 `tsc -b`，再執行 Vite production build。資料庫遷移測試請使用記憶體 SQLite；不要使用使用者的 AppData 資料庫執行開發測試。前端開始呼叫新的 Tauri API 時，須同步檢查 `src-tauri/capabilities/default.json`。

開發伺服器使用 `http://localhost:1420`，與 Tauri 的 `devUrl` 一致。若 1420 埠已被佔用，Vite 會顯示錯誤並停止，不會自動切換埠號；請釋放該埠，或同時更新兩處設定。
