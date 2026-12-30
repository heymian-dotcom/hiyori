# 旅びより　Google 會員同 AI 會話交接

目前 [公開版](https://heymian-dotcom.github.io/hiyori/travel/) 已可免登入玩 N5 至 N1 共 50 課、文化祭、遊戲、模試同東京大阪 50 站。玩家唔需要做以下設定。呢份說明畀日後負責 Firebase、Google 登入同付費 AI 嘅專案擁有人或 Google Antigravity 使用。

## 部署前先確認

- 預設將「有 key」理解為由管理員派發、綁定個人 Google 身份嘅旅遊版通行碼。使用者唔需要提供 OpenAI API key。普通玩家有完整關卡，只有 AI 文字會話需要 Google 登入同有效通行碼。
- 日後啟用前，需要一個獨立嘅 Firebase 專案、已啟用 Google 登入、可部署第二代 Cloud Functions 嘅權限同帳單，另需旅遊版專用 OpenAI 項目同預算。公司版後端、會員、邀請碼、金鑰同學習資料唔會用到。
- 已備妥客戶端、伺服器函式、發碼工具、模擬測試同獨立建置。公開版無啟用登入，亦無呼叫真實付費模型。上線前請核實當時模型供應、收費、資料政策同專案地區。
- Firebase Authentication 會保留帳戶資料，包括 UID 同 Google 提供嘅登入資料。遊戲冇另設會員資料庫，唔會另存姓名、電郵、密碼、通行碼、對話或錄音。若要求任何服務都完全唔留身份資料，請保持訪客版。
- 學習同旅遊進度喺瀏覽器以訪客或會員編號分開儲存。會員編號由專案同 Firebase UID 派生，可以用嚟連結記錄，請當成個人資料保護。冇雲端同步。登入、AI 通行碼同當前對話放喺記憶體，重新載入後要再登入。共用裝置請先備份，再喺登出前清除自己嗰份本機學習同旅遊記錄。
- v2 存檔新增 `school`，包括自訂卡、答題同口講自評進度、試卷、遊戲存檔同收藏。同一個瀏覽器可以讀 v1，唔好將呢啲附加資料送到模型。現有可選 AI 只處理旅遊情境，課程、文化祭對話同自訂筆記全部喺本機運行。
- 使用 AI 時只會將情境、呢輪發言同最多四輪上下文傳畀 OpenAI，唔帶登入令牌、編號或通行碼。Responses API 設 `store: false`。服務供應商可能按政策保留安全紀錄。唔好輸入真姓名、訂單、公司、病歷或付款資料。
- 工作篇同旅遊篇用同一 GitHub Pages 網域。兩者分開使用程式同資料鍵，但瀏覽器視為同一來源。如果之後需要更強隔離，請先配置獨立網域，同步更新授權網域、函式 Origin、分享卡及網址，並提醒玩家先備份。

## 畀 Antigravity 嘅開工指示

> 請先閱讀本檔、travel/README.md 同 travel/member/。保留旅遊版全部關卡、語音、離線包、舊存檔 ID 同公司版入口。檢查 Firebase 專案只屬於旅遊版，先跑測試同模擬雙帳戶流程。所有密鑰經 Google Secret Manager 設置，不得放入對話、原始碼、終端指令參數、URL、Pages 或測試報告。未核實 Google 身份同個人通行碼前，唔可以呼叫 OpenAI。Firebase 專案、真實登入同測試預算未備妥時，保留現有訪客版。部署函式後先用測試身份確認授權、登出、停用、私隱同費用，再單獨發佈旅遊版。唔好改工作篇嘅後端、資料庫、GitHub 根站或分享網址。

## 1　設定 Google

1. 去 [Firebase 控制台](https://console.firebase.google.com/) 建立或揀選旅遊專案，記低 Project ID。唔需要開 Analytics 或 Firestore。第二代 Cloud Functions 需要可計費專案，請預先設預算提示。
2. 進入 Authentication → Sign-in method，啟用 Google，設定支援電郵。Authentication → Settings → Authorized domains 加入 `heymian-dotcom.github.io`。填網域就可以，唔好加路徑或 https。
3. Project settings → General → Your apps 註冊 Web 應用。由 Firebase 設定物件抄以下三個公開欄位落本機 `travel/member/web.json`，用自己嘅值代替括號提示。其餘欄位留空或刪除。這個檔案已排除喺 Git 之外。

```json
{
  "projectId": "<獨立旅遊專案 ID>",
  "apiKey": "<Firebase Web app 公開 API 識別值>",
  "appId": "<Firebase Web app ID>"
}
```

呢個 `apiKey` 係 Firebase 公開 Web 設定，會送到瀏覽器。OpenAI 密鑰、服務帳戶金鑰同發碼密鑰一律唔可以填落去。Google OAuth 同意畫面、測試使用者、API 限制同公司組織政策要按你嘅專案核實。

## 2　先測試，再接服務

會員版請用 Node 24.12 或以上嘅 24.x、npm、Firebase CLI 16 同 gcloud。函式執行環境係 nodejs24。以下由儲存庫根目錄開始。

```sh
npm ci
npm ci --prefix travel/member
npm ci --prefix travel/member/functions
npm run travel:test
npm run travel:members
python3 travel/scripts/check-release.py --members
```

本機模擬唔需要 Firebase 憑證。安裝 [Playwright 測試環境](README.md) 後，以下指令只會喺臨時目錄產生假登入版本，切勿上載測試包。

```sh
demo="$(node travel/test/membership.mjs)"
TRAVEL_DIST="$demo" python travel/test/phone.py chromium account
TRAVEL_DIST="$demo" python travel/test/phone.py webkit account
```

## 3　擁有人喺 Cloud Shell 啟用函式

以下涉及 Google Cloud 計費資源，只喺同意使用會員版同配置好專案後執行一次。請先確認 Firebase CLI 同 gcloud 已登入有部署權限嘅專案擁有人。檢查列出嘅項目名稱，只可以係專用旅遊專案。

```sh
cd travel/member
PROJECT_ID=$(node -p "require('./web.json').projectId")
gcloud projects describe "$PROJECT_ID" --format="table(projectId,name)"
firebase projects:list
```

首次建立發碼密鑰。直接經管道交畀 Secret Manager，唔會喺畫面印出。日後更新程式無需重做，換掉發碼密鑰會令全部舊通行碼失效。

```sh
openssl rand -hex 32 | firebase functions:secrets:set TRAVEL_PASS_SECRET --data-file=- --project "$PROJECT_ID"
```

用下一個指令嘅隱藏輸入提示設定旅遊專用嘅 OpenAI 密鑰。只喺可信任嘅終端輸入。函式讀兩項 Secret Manager 密鑰，對外網址由 projectId 同東京區域組成。

```sh
firebase functions:secrets:set TRAVEL_OPENAI_KEY --project "$PROJECT_ID"
firebase deploy --only functions:travel --project "$PROJECT_ID"
firebase functions:list --project "$PROJECT_ID"
```

確認 `tabiCoach` 喺 `asia-northeast1`。如開發環境要改網址，請一併更新 `auth.js` 同 `functions/index.js`，維持伺服器端嘅來源、Google 專案、帳戶狀態同通行碼檢查。函式允許瀏覽器發送請求，每次會用 Firebase Admin 驗證 Google 身份、停用或撤銷狀態及通行碼。唔靠前端隱藏按鈕控制費用。上線前核對執行身份只具有必要權限，包括讀兩項密鑰及核對登入身份。計費、請求大小同時間有保護，實例數限制無法代替預算監察。

## 4　發碼同驗收

1. 喺同一受控網域，例如 Pages 下嘅旅遊測試路徑，測試會員建置。測試網址即使冇公開宣傳，仍然可以經網絡開啟，只放可公開嘅靜態資產。iPhone 用 Safari，Android 用 Chrome，避免 WhatsApp 內置瀏覽器攔阻 Google 彈窗。
2. 玩家登入後撳「AI 会話」，私下交 24 位旅人編號畀管理員。先核實收件人。管理員喺有權讀取發碼密鑰嘅機器，進入 `travel/member`，執行以下指令。旅人編號係十六進制字串。

```sh
read -r -p '請輸入 24 位旅人編號 ' NUMBER
node issue.mjs "$NUMBER"
unset NUMBER
```

3. 只將個人通行碼私下交畀本人。同一編號重發會得到相同通行碼。玩家唔需要知道 API key。需要撤銷單一玩家時，去 Firebase Authentication 停用該帳戶或撤銷身份，下一次請求會重新核實。要重新批出全部通行碼，可以換發碼密鑰並重新部署函式。
4. 用 A、B 兩個測試身份確認訪客、無碼、錯碼、B 用 A 嘅碼、停用身份都無法呼叫付費模型。先批出可接受嘅小額測試預算，再試一輪合法日語對話同廣東話回應。登出、重新載入、共用裝置、離線、撤銷同備份還原要分開確認。測試報告只留結果。
5. 按 [旅遊發佈步驟](README.md) 只發佈已核對嘅會員建置。若想回復訪客版，喺根目錄執行 `npm run travel:build` 再發佈。想完全暫停 AI 收費，另行停用或移除旅遊函式，因為已經開住嘅會員版本仍可能呼叫原有函式。更新離線包前舊教材仍由本機保留。
