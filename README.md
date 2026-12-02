# 宿舍洗衣機即時監控系統（數位孿生模擬版）

純前端專題展示網站（HTML5／CSS3／Vanilla JS），模擬 6 台宿舍洗衣機：WM-01～03（1F 男宿）、WM-04～06（2F 女宿）。不連接實體設備，不需後端、Node.js、API Key 或外部 CDN。

## 系統功能
- 即時監控卡片：狀態、模式、階段、剩餘時間（以結束 timestamp 每秒計算）、進度、震動、功率、通知開關；樓層篩選。
- 三種洗衣模式（標準 40／快速 25／大件 55 分鐘），依經過時間自動判斷洗滌、洗清、脫水。
- 自動模擬與人工接管：每台機器各有 `autoManaged`（程式中為 `auto`），人工操作後該台改為 false，可「交回自動管理」。
- 感測器完成判定：時間結束後須震動 < 0.10g 連續 5 秒才轉為待領取；震動 > 2.00g 進入異常。
- 預約保留 5 分鐘、加入／離開候位、完成超過 10 分鐘的超時提醒（皆為模擬資料）。
- 完成通知：Web Audio 提示音與 Notification 桌面通知（點擊通知開關時才申請權限）。
- 事件紀錄、尖峰長條圖（展示用模擬數據）、還原 Demo／完整清除。
- LocalStorage 保存資料，BroadcastChannel＋storage 事件同步多分頁；同一時間只有一個分頁擔任模擬主控。

## 操作方式
1. 開啟網站即可看到六台機器。
2. 右上角「管理控制」→ 輸入密碼 **1234**（僅為前端展示用權限隔離，不是正式安全認證）。
3. 選擇機台後可切換狀態、改剩餘時間、拉震動／功率滑桿、模擬過震／完成／取衣、交回自動。

## 資料夾結構
```text
dorm-laundry-twin/
├── index.html
├── README.md
├── .nojekyll
├── css/styles.css
├── js/app.js
└── assets/icons/favicon.svg
```

## GitHub Pages 部署
1. 在 GitHub 建立新 Repository（例如 `dorm-laundry-twin`，Public）。
2. 把資料夾**內的檔案**（含 `.nojekyll`）上傳到 Repository 根目錄（Add file → Upload files）。
3. Settings → Pages → Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)`，按 Save。
4. 約 1～2 分鐘後網址為：`https://<帳號>.github.io/<Repository 名稱>/`

所有資源皆使用相對路徑，可放在子目錄中。

## 完成與未完成
已撰寫：上述全部功能。尚未實測：瀏覽器端的完整流程（含兩分頁同步、桌面通知、手機版面），交付時只做過 JavaScript 語法檢查，請部署前自行操作驗證。
未實作：IndexedDB（事件紀錄改存 LocalStorage，最多 150 筆）、完整線條圖示組、使用者端自行啟動洗衣（僅管理者可啟動）、候位自動遞補。
