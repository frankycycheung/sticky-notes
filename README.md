# Sticky Notes

輕量級 Windows 桌面便條——每張便條都是獨立、無邊框、可透明的視窗，可放在桌面任何位置；資料儲存在本機 SQLite，無須連線也可使用。

[![release](https://img.shields.io/github/v/release/frankycycheung/sticky-notes?label=release&color=e5484d)](https://github.com/frankycycheung/sticky-notes/releases)
[![platform](https://img.shields.io/badge/platform-Windows%2010%2F11-4c9eeb)](#安裝)
[![stack](https://img.shields.io/badge/Tauri%202%20·%20React%2019%20·%20Rust-24c8db)](https://v2.tauri.app/)
[![license](https://img.shields.io/badge/license-MIT-5fae62)](LICENSE)

<table>
  <tr>
    <td align="center"><img src="screenshots/manager.png" width="215" alt="管理器"></td>
    <td align="center"><img src="screenshots/note.png" width="300" alt="便條視窗"></td>
    <td align="center"><img src="screenshots/pomodoro-timer.png" width="235" alt="番茄鐘"></td>
  </tr>
  <tr align="center">
    <td><sub>管理器——分類、搜尋、拖曳排序</sub></td>
    <td><sub>便條視窗——待辦事項、附件、玻璃質感</sub></td>
    <td><sub>番茄鐘——計時、計次、統計</sub></td>
  </tr>
</table>

## 功能

**便條**

- 多視窗便條：每張便條都有獨立、透明、無邊框的視窗，自動記錄位置及大小。
- 待辦清單：在便條內加入待辦事項，勾選後會變淡，並可顯示完成進度。
- 附件：拖入或選擇檔案，使用系統預設程式開啟；圖片亦可拖入、選擇或使用 `Ctrl+V` 貼上，並支援預覽及調整大小。
- 便條樣式：支援玻璃、純色及漸層視窗樣式，並可自訂字型、文字及便條紙顏色。
- 繪圖：使用畫筆、螢光筆及橡皮擦註記，支援復原並儲存筆跡。
- 字數統計：可在設定中開啟編輯區字數顯示。

**整理與搜尋**

- 分類管理：將便條移至分類；分類可重新命名及拖曳排序。
- 優先順序：便條內可選擇高、中或低；管理器左側色條分別以紅、黃、綠色表示，並支援優先排序及排列已開啟的便條。
- 拖曳排序：分類與便條均支援滑鼠拖曳重新排序，亦可使用觸控長按。
- 搜尋：按標題及內容篩選便條。
- 時間軸：記錄便條操作，支援比較修改前後的內容。
- 回收桶：已刪除的便條保留 30 天供還原，到期自動清理。
- 匯出：單張便條可匯出為文字檔，全部資料可匯出為 JSON 或 CSV。

**專注（番茄鐘）**

- 獨立視窗，與便條管理器互不影響。
- 正計時（秒錶）及倒數計時（5／15／25／45／60 分鐘預設）。
- 計次：記錄每段用時、工作階段累計時間及計次時刻，可重新命名或刪除。
- 歷史：按日歸檔，提供今日、本週及累計統計，可展開查看每次計時。
- 迷你模式：只保留環形計時器，並保持置頂。
- 關閉視窗前會暫停並儲存進行中的計時，重新開啟後可繼續。

**系統整合**

- 視窗置頂：便條及管理器均可置頂。
- 邊緣吸附：視窗靠近螢幕邊緣時自動收起，滑鼠靠近後滑出。
- 全域快速鍵：新增便條、從剪貼簿建立便條、快速輸入及開啟番茄鐘。
- 系統匣：關閉管理器視窗只會將它收至系統匣，程式可繼續在背景執行。
- 私人分類鎖定：設定密碼後，可使用兩個安全問題重設忘記的密碼。
- 自動更新：在應用程式內檢查及安裝新版本，安裝套件會經 minisign 簽名驗證。
- 語言：支援英文及香港繁體中文，可在設定中切換。

## 番茄鐘

番茄鐘是獨立視窗，可透過**管理器左側工具列的計時器圖示**、**系統匣選單「番茄鐘」**或 `Ctrl+Shift+P` 開啟。

| 操作 | 行為 |
|------|------|
| 正計時 | 從 0 開始累加，環形進度每 25 分鐘循環一次，適合記錄不限時的專注時間 |
| 倒數計時 | 時間到後自動結束並存檔、播放提示音、將視窗置前及閃動工作列 |
| 計次 | 記錄距上一次計次的時間、工作階段累計時間及計次時刻；目前一段的時間會即時顯示 |
| 結束 | 寫入歷史；不足 30 秒且沒有計次時自動捨棄 |
| 重設 | 確認後捨棄目前工作階段及其計次 |
| 關閉 × | 關閉視窗前先暫停並儲存進行中的計時 |
| 最小化 | 視窗收至工作列但計時繼續，倒數結束時仍會提醒 |

視窗內快速鍵：`空格` 開始／暫停 · `L` 計次 · `H` 歷史 · `Esc` 收起迷你模式或返回。

<p align="center">
  <img src="screenshots/pomodoro-history.png" width="340" alt="番茄鐘歷史">
  <br>
  <sub>歷史按日歸檔，可展開查看每次計時的各個計次</sub>
</p>

計時會儲存已累計毫秒及目前執行時段的起點，依實際時間計算用時，避免因畫面更新頻率而產生偏差。關閉視窗時，進行中的計時會先暫停並存檔。

## 預設快速鍵

| 快速鍵 | 用途 |
|--------|------|
| `Ctrl+Shift+N` | 新增文字便條 |
| `Ctrl+Shift+V` | 使用剪貼簿內容建立便條 |
| `Ctrl+Shift+Q` | 開啟快速輸入欄（按 Enter 儲存為便條） |
| `Ctrl+Shift+P` | 切換番茄鐘視窗 |

可在 **設定 → 快速鍵** 修改。若註冊失敗，程式會提示衝突，例如快速鍵已被其他軟件使用。

## 安裝

從 [GitHub Releases](https://github.com/frankycycheung/sticky-notes/releases) 下載最新版本：

| 檔案 | 說明 |
|------|------|
| `Sticky.Notes_<版本>_x64-setup.exe` | NSIS 安裝程式；支援應用程式內自動更新 |
| `Sticky.Notes_<版本>_x64_en-US.msi` | MSI 安裝套件，適合批量部署 |
| `Sticky.Notes_<版本>_x64_portable.zip` | 免安裝便攜版，解壓後即可使用，資料儲存在執行檔旁 |

便攜版解壓後直接執行 `sticky-notes.exe`，毋須安裝；資料會存放在同層的 `data\` 目錄。

> 自動更新使用 `releases/latest/download/latest.json`，並驗證安裝套件的簽名。

### 資料儲存位置

| 版本 | 路徑 |
|------|------|
| 安裝版 | `%APPDATA%\com.stickynotes.app\sticky_notes.db` |
| 便攜版 | `exe 同層目錄\data\sticky_notes.db`（同層目錄須有空的 `portable.txt` 標記檔） |

建議升級前使用工具列的「匯出全部」備份。

## 技術堆疊

| 層級 | 技術 |
|------|------|
| 前端 | React 19 · TypeScript · Vite · Lucide Icons · perfect-freehand |
| 後端 | Tauri 2 · Rust · SQLite（rusqlite） |
| 更新 | tauri-plugin-updater（minisign 簽名及 `latest.json` 清單） |
| 打包 | NSIS／MSI 安裝套件及便攜版 zip |

## 開發

### 環境要求

- Windows 10／11、WebView2 執行環境及 [Tauri 2 開發先決條件](https://v2.tauri.app/start/prerequisites/)。
- [Node.js](https://nodejs.org/) 20.19 以上的 20.x 版本，或 22.12 以上版本（Vite 8 要求）。
- [Rust](https://www.rust-lang.org/tools/install) stable 工具鏈。

### 常用指令

```powershell
npm install          # 安裝依賴
npm run tauri dev    # 開發：前端熱更新及 Tauri 視窗
npm run build        # 只建置前端（tsc -b 及 vite build）
npm run tauri build  # 建置 NSIS 及 MSI 安裝套件
npm run lint         # 執行 oxlint 靜態檢查
```

開發伺服器使用 `http://localhost:1420`。若連接埠已被佔用，Vite 會顯示錯誤並停止，不會自動切換連接埠。

執行 Rust 單元測試及前端回歸測試：

```powershell
cargo test --offline --manifest-path src-tauri\Cargo.toml
node --test tests\i18n.test.cjs tests\fileDrop.test.cjs
```

更多使用及開發細節，請參閱 [繁體中文專案指南](PROJECT_GUIDE.zh-HK.md)及[英文專案指南](PROJECT_GUIDE.md)。

### 發佈新版本

1. **同步版本號**：更新 `package.json`、`src-tauri/tauri.conf.json` 及 `src-tauri/Cargo.toml`。
2. **建置**：執行 `npm run tauri:portable`，產生安裝套件及便攜版 zip。
3. **整理發佈檔案**：安裝套件位於 `src-tauri/target/release/bundle/nsis/` 和 `msi/`；便攜版位於 `src-tauri/target/release/bundle/portable/Sticky.Notes_<版本>_x64_portable.zip`，可直接上傳至 Release。
4. **簽署 NSIS 安裝套件**（金鑰位於 `~/.tauri/sticky-notes.key`）：

   ```bash
   node node_modules/@tauri-apps/cli/tauri.js signer sign \
     -f ~/.tauri/sticky-notes.key \
     -p '<金鑰密碼>' \
     'Sticky.Notes_<版本>_x64-setup.exe'
   ```

5. **產生 `latest.json`**（`signature` 使用 `.sig` 檔案的內容）：

   ```json
   {
     "version": "<版本>",
     "notes": "本次更新說明",
     "pub_date": "2026-11-22T05:25:44.829Z",
     "platforms": {
       "windows-x86_64": {
         "signature": "<.sig 檔案內容>",
         "url": "https://github.com/frankycycheung/sticky-notes/releases/download/v<版本>/<安裝套件檔名>"
       }
     }
   }
   ```

6. **建立 Release**：使用 `v<版本>` 標籤，並上傳四個發佈檔案。

   ```bash
   gh release create v<版本> --latest --title "Sticky Notes v<版本>" \
     --notes-file notes.md \
     Sticky.Notes_<版本>_x64-setup.exe \
     Sticky.Notes_<版本>_x64_en-US.msi \
     Sticky.Notes_<版本>_x64_portable.zip \
     latest.json
   ```

7. **檢查**：確認 `releases/latest/download/latest.json` 包含新版本、內置公鑰可驗證 `.sig`，以及 `/releases/latest` 已指向新標籤。

> [!WARNING]
> 更換簽名金鑰後，舊版本內置的公鑰無法驗證新簽名。已安裝舊版本的使用者須手動安裝一次，之後才能恢復自動更新。

## 專案結構

```text
Sticky_notes/
├── index.html / note.html / capture.html / pomodoro.html   # 四個視窗入口
├── src/
│   ├── App.tsx             # 管理器（分類、搜尋、時間軸、回收桶、設定）
│   ├── NoteApp.tsx         # 便條視窗（文字、待辦事項、附件）
│   ├── CaptureApp.tsx      # 快速輸入欄
│   ├── PomodoroApp.tsx     # 番茄鐘視窗
│   ├── components/         # UI 元件（包括 pomodoro/ 子目錄）
│   ├── hooks/              # 計時引擎、邊緣吸附等 hooks
│   ├── pomodoro/           # 番茄鐘資料介面、格式、偏好設定及提示音
│   ├── i18n/               # 英文及香港繁體中文文字
│   └── types.ts            # 與後端資料對應的前端型別
├── src-tauri/
│   ├── src/main.rs         # Tauri 入口、指令、視窗及系統匣
│   ├── src/db.rs           # SQLite 資料表、遷移及資料操作
│   ├── capabilities/       # 視窗 ACL 權限
│   ├── tauri.conf.json     # 打包及更新設定
│   └── Cargo.toml
├── screenshots/            # README 截圖
├── design-preview/         # 靜態設計預覽頁
└── package.json
```

## 常見問題

**檢查更新失敗？** 更新清單位於 GitHub Releases；網絡受限時可能逾時。可檢查網絡連線後重試，或下載新版本安裝。

**便攜版資料在哪裏？** 資料儲存在執行檔同層的 `data\` 目錄。必須在同層放置空的 `portable.txt` 才會啟用便攜模式，否則會使用 `%APPDATA%`。

**忘記私人分類密碼？** 前往設定中的安全選項，使用建立密碼時設定的兩個安全問題重設。

**新增視窗後按鈕無反應？** 檢查是否已在 `src-tauri/capabilities/default.json` 的 `windows` 中登記新視窗標籤；否則權限系統可能拒絕視窗 API。

## 更新日誌

請參閱 [CHANGELOG.md](CHANGELOG.md)。

## 授權

[MIT](LICENSE)
