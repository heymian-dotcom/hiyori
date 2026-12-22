# 日本語日和　Google Cloud 安裝同管理

遊戲用 GitHub Pages。團隊帳戶、跨裝置進度同文字批改由另一個 Google Cloud Run 服務處理。**只有安裝咗後端、完成 Pages 接駁、啟用 AI，同事再用自己嘅帳戶登入，先可以交答案批改。** 純本機版同訪客仍然可以玩。

## 一條連結邀請全組

適用於已經收到私人群組管理連結嘅東京項目管理員。管理頁同遊戲邀請係兩條唔同嘅連結。遊戲連結持有人可以認領名單內未用嘅名，程式無法核對 WhatsApp 身份。需要逐人核實身份時可用下文嘅個人邀請碼。

1. 用原本嘅管理連結開啟「一條連結，邀請全組」。確認名單，撳「分享邀請，揀 WhatsApp 群組」或者「複製成段 WhatsApp 邀請」。只傳到受邀同事嘅群組。群組唔需要收到管理頁、雲端指令、API Key 或密碼。
2. 同事撳自己個名，設定最少 10 個字嘅獨立密碼。雲端未開通時，「この端末で始める」會先加密儲存喺本機。開通後，用同一部機同瀏覽器重開原連結，揀返自己個名。核對清楚，確認沿用遊戲密碼，先會將紀錄複製到個人雲端帳戶。原有本機紀錄會保留，兩邊之後唔會合併。已登記嘅同事可以直接揀「ログイン」。
3. 只有項目管理員需要做一次雲端開通。撳「複製開通指令」，打開同一頁嘅 Google Cloud Shell。見到 `$` 就貼上，撳 Enter。核對項目、名單、[支援地區](https://developers.openai.com/api/docs/supported-countries)同收費後，輸入 `y` 再撳 Enter。程式會沿用 Secret Manager 已啟用嘅最新版本。舊版帳戶服務會先用 Cloud Build 原區更新，保留帳戶同存檔。只想喺帳戶服務開群組，可以揀 `i`。未確認開通之前，請保留本機記錄。
4. 見到「群組連結已開通」或者喺管理頁撳「重新檢查開通狀態」核對。狀態檢查唔會請求付費答案。中途斷線可以重貼相同指令。新名額七日有效。同一名單已發過嘅碼沿用原本期限，個人碼同群組名額共用一次註冊機會。用過、已撤回或已過期嘅名額唔會重開。已註冊嘅帳戶可以繼續登入。

管理員指令只包含名單同識別碼摘要。瀏覽器會將群組邀請片段從網址列移除。重新載入後如要再發邀請，請由最初嘅私人管理連結重新打開。請勿將任何真實群組連結放入 Git、公開文件、查詢參數或日誌。

## 一次過邀請同事同啟用不限次數批改

適用於已經有 Cloud Run 帳戶服務嘅團隊。管理員喺自己嘅 Google Cloud Shell 執行。下面係範例，代號只用嚟分辨私人檔案中嘅邀請碼，學員註冊時可以自選登入名。請勿放入 API Key、密碼或邀請碼。

1. 喺 `https://heymian-dotcom.github.io/hiyori/setup/?v=7#YOUR_PROJECT_ID/tokyo/team/user01,user02,user03,user04,user05,user06` 換成項目 ID、原本地區（`tokyo` 或 `hk`）同自己嘅分發代號。代號用 2 至 24 個英文字母、數字、底線或連字號，以英文字母或數字開頭。名單只喺網址片段同要複製嘅指令入面，可能留喺瀏覽及終端歷史。唔好轉發管理連結。
2. 撳「複製啟用指令」同「打開 Google Cloud Shell」。見到舊選單先輸入 `0` 離開。見到 `$` 就貼上指令，按 Enter。喺終端直接操作亦可以將下面第 4 步指令最後加上 ` --region asia-northeast1 --team user01,user02,user03,user04,user05,user06`，根據原有地區調整。
3. 核對項目、地區、名單、費用同 [OpenAI 支援地區](https://developers.openai.com/api/docs/supported-countries)。已喺 Secret Manager 儲存 OpenAI 專用密鑰就輸入 `y` 下載邀請同更新服務。輸入 `i` 就只下載邀請，唔改 AI 設定。**免費試玩唔會呼叫模型。啟用後已註冊同事主動提交嘅批改按實際 API 用量收費。**
4. 接受私人文字檔案下載，喺「檔案」打開 `team-*.txt`。每位同事只收自己代號下面嘅一個碼，有效七日。唔好轉發成份檔案。原始私密檔案只放管理員主目錄。撤回未用嘅碼時，用文字檔列出嘅單人檔名喺管理選單揀 10。
5. 選 `y` 後請保留終端視窗。舊服務需要用 Google Cloud Build 建置新版容器，沿用原有地區同資料庫，建置同日誌可能收費。見到「已啟用不限次數批改」代表服務版本同批改開關已核對。呢一步唔會提交付費答案。重新登入遊戲，在「AI添削」確認見到「添削回数の制限なし」。

中途斷線可重貼同一指令。用同一個 Google 帳戶同原有代號名單會沿用同一批碼，已用、到期或撤回嘅碼唔會重開。即使後續建置失敗，已下載嘅邀請仍然有效。下載唔成功可重試揀 `i`。遺失原檔或者要補發個別邀請，請用管理選單揀 3。唔好將新同事加到舊名單重發，名單改動會建立另一批碼。

## 已有服務，手機斷線或者要派邀請碼

Cloud Run 見到 `hiyori-coach` 綠剔，就先檢查現有服務。單獨派碼毋須重新建置。用原本嘅 Google 帳戶，喺[東京管理指引](https://heymian-dotcom.github.io/hiyori/setup/?v=7#YOUR_PROJECT_ID/tokyo/team)或者[香港管理指引](https://heymian-dotcom.github.io/hiyori/setup/?v=7#YOUR_PROJECT_ID/hk/team)將 `YOUR_PROJECT_ID` 換成實際 ID。揀返安裝時用嘅地區。

1. 撳「複製管理指令」，再撳「打開 Google Cloud Shell」。舊選單顯示「請輸入數字」就先輸入 `0` 再按 Enter。已經見到 `$` 就直接貼指令，按 Enter。
2. 指令最後有 `--manage`，會自動核對現有服務。通過之後揀 **3**，為一位同事下載一份邀請碼。每位同事要有自己嘅碼。想開通 AI，再跟下面第 7、8 步。
3. 如果舊版安裝程式報錯，請用呢個新版選單重新檢查。Google 入口有時會直接向 `/healthz` 回覆 404。新版核對實際接收流量嘅版本，再用遊戲嘅 `/v1/progress` 檢查網站來源、登入要求同資料庫存取。唔需要真人帳戶，亦唔會提交答案。

## 第一次安裝

請先核對 [OpenAI API 支援地區](https://developers.openai.com/api/docs/supported-countries)。如服務或學員喺未支援地區，包括目前未列入名單嘅香港，先跳過下文第 7、8 步。帳戶、存檔同邀請可以獨立運作。

建議用電腦。每一步都喺自己嘅 Google 帳戶進行。請勿將 Google 驗證碼、帳單資料、OpenAI API Key、邀請碼或密碼傳畀開發者。

1. 喺 [Google Cloud 首頁](https://console.cloud.google.com/home/dashboard) 揀日語學習專用嘅項目，抄低 **Project ID**。未有可以 [建立項目](https://console.cloud.google.com/projectcreate)。名稱可自訂，ID 可能有數字尾碼。
2. 喺 [帳單](https://console.cloud.google.com/billing/linkedaccount) 確認已連結帳單帳戶。Google Cloud 同 OpenAI API 分開計費。請設定 [Google 預算通知](https://console.cloud.google.com/billing/budgets) 同 OpenAI 用量通知。通知唔會自動停用服務。
3. 開啟 [Google Cloud Shell](https://shell.cloud.google.com/)，或者喺右上角撳「啟用 Cloud Shell」`>_`，再按「繼續」。如出現「授權」視窗，確認係自己嘅項目先繼續。用一般 Cloud Shell，從外部 GitHub 連結開啟嘅臨時環境可能冇權限。
4. 將下面指令嘅 `YOUR_PROJECT_ID` 換成實際 ID，整行貼落終端，按 Enter。指令只下載呢個公開 GitHub 倉庫同開啟選單，唔需要 GitHub 登入。可先 [睇安裝程式](../scripts/hiyori_cloud.py)。

```sh
d=$(mktemp -d) && git clone --depth 1 https://github.com/heymian-dotcom/hiyori.git "$d" && cd "$d" && python3 scripts/hiyori_cloud.py YOUR_PROJECT_ID
```

5. 輸入 **1** 再按 Enter。程式會核對項目 ID 同帳單。請先確認專案、權限、地區同費用，再輸入 `y`。預設香港 `asia-east2`，可用獨立帳戶同存檔。設於日本嘅團隊如需要喺東京建立服務，請喺第 4 步指令最後加 ` --region asia-northeast1`。Firestore 位置建立後唔可以直接改。**日後管理要用返原本嘅地區**。亦可用[手機指引](https://heymian-dotcom.github.io/hiyori/setup/#YOUR_PROJECT_ID)揀地區，將網址入面嘅 `YOUR_PROJECT_ID` 換成自己嘅 ID。
6. 等到出現「已通過 Cloud Run、網頁來源同 Firestore 認證檢查」。**只需回覆嗰一行以 `https://` 開始、以 `.run.app` 結尾嘅網址**，由維護者完成下面嘅 GitHub 接駁。未有 API Key 都可以先啟用帳戶同雲端進度。
7. 想開批改，喺 [OpenAI Platform](https://platform.openai.com/settings/organization/projects) 使用獲准嘅學習專用 API 項目，確認有 API 帳單同模型權限，喺 [API Keys](https://platform.openai.com/api-keys) 建立專用密鑰。ChatGPT 訂閱同 API 用量分開。跟安裝畫面提供嘅 **Google Secret Manager** 連結，喺 `hiyori-coach-openai` 撳「新增版本」，只喺 Secret 值欄貼上密鑰，儲存。唔好寫入程式、環境設定檔、終端、對話、網址或 GitHub。
8. 返 Cloud Shell 選 **2**。核對密鑰版本、模型同費用，輸入 `y` 先會接駁同開放不限次數批改。程式只取版本號，唔會讀出密鑰或提交答案。
9. 選 **3**，確認下載 `.secret` 文字檔。每人一次，兩人就分開執行兩次。用核准嘅私人途徑分別交付，唔好連同遊戲網址放入群組。邀請碼七日內有效，成功登記一次即失效。選 **0** 離開。日後可重新執行第 4 步，原有進度會留喺 Firestore。

## 第 3 步上傳失敗或者手機斷線

如果 Docker 顯示「FINISHED」，之後上傳去 Artifact Registry 出現 `connection refused`，唔需要刪除或轉移 Firestore。新版選項 1 只會為暫時網絡故障重試同一個映像，最多嘗試三次。權限或者憑證錯誤唔會自動重試。

1. 舊版管理選單先揀 0。喺同一個 Git 目錄可執行 `git pull --ff-only`，或者照第 4 步喺新嘅 Cloud Shell 重新下載。重開選單要用返同一個項目同地區。
2. 如果 **Cloud Build 已經試過但未成功**，先揀 **12**。亦可喺第 4 步指令最後加 ` --check-build`，先睇上次日語建置結果再入選單。只檢查指定地區最近 30 項中屬於呢個遊戲嘅最新一項，唔會啟用服務或重送建置。舊版本冇保存詳細日誌，可能只見到狀態同退出碼。見到 `WORKING` 或 `QUEUED` 先等候，見到 `SUCCESS` 就揀 4 檢查服務。
3. 確認需要建置先揀 **11**，核對權限同費用後確認。Google 會喺所選地區用 [Cloud Build](https://cloud.google.com/build/pricing) 讀取呢個公開 GitHub 倉庫嘅指定提交，只建置 `server`。會啟用 Cloud Build 同 Cloud Logging API，為 `hiyori-coach-build` 專用身份授予日語容器倉庫嘅 Writer 權限及項目 `roles/logging.logWriter`。唔會向建置身份授予 Firestore、日誌或 Secret 讀取權，唔使用預設 Compute 身份。Google 可能收取建置同[日誌費用](https://cloud.google.com/logging/pricing)，唔會自動開啟 OpenAI。
4. 等到「已通過」再複製服務網址。中途斷線可用同一個版本再揀 11，會先查進行中或成功嘅建置。只有來源、身份同映像摘要確認後先會部署。新建置逐步檢查服務檔案、下載 Python、建置、隔離網絡測試載入，再由 Google 上傳映像。Cloud Logging 會保存建置輸出，不另設儲存桶。管理工具會針對已核對嘅建置編號讀取最近 30 日最多 100 項記錄，只顯示預先定義嘅提示。請限制日誌存取，唔好轉發原始日誌。失敗後改用另一個提交版本或者重新建置可能另計費用。

## 同事點玩

可以分開轉發[遊戲連結](https://heymian-dotcom.github.io/hiyori/#play)同[手機圖解（PDF）](https://heymian-dotcom.github.io/hiyori/team-guide.pdf)。圖解入面係操作示例，並無邀請碼。手機如果唔識開啟 `.secret`，可以只喺個人裝置嘅下載副本檔名最後加 `.txt`，用內置文字預覽。唔好用網上轉檔工具。Cloud Shell 嘅原檔名保持不變，方便有需要時撤回。

用手機開 [共用入口](https://heymian-dotcom.github.io/hiyori/#play)，建議用 Safari 或 Chrome。見到「招待コードで新規登録」就係已接駁版本。輸入個人邀請碼、2 至 24 個字嘅暱稱同至少 10 個字嘅獨立密碼。**唔好用公司密碼。** 第一次可揀新進度、匯入舊版記錄、複製本機加密記錄或還原備份。原本嘅本機加密記錄會保留，兩邊之後唔會自動合併。

下次揀「ログイン」，用同一個名同密碼就可以喺另一部手機繼續。試 AI 可以揀「海外監査 → 電話練習」，聽完或打開字幕之後，撳「AI添削」。確認輸入嘅係虛構內容，再提交。只有學員主動提交先會用模型。共用裝置請撳右上角頭像再撳「ログアウト」。

## 管理員選單

| 選項 | 用途 |
| --- | --- |
| 1　安裝 | 檢查現有服務，已安裝就保留原設定。新安裝預設只開帳戶同存檔。 |
| 2　接駁 | 有需要時更新容器，暫停批改，釘選最新啟用嘅 Secret 版本，部署同檢查後開放不限次數批改。輪換密鑰可以重做，再停用舊版本。 |
| 3　邀請 | 發出一個七日有效嘅新碼。儲存在操作員私密目錄，唔會喺畫面回印。 |
| 4　檢查 | 檢查網站來源、匿名拒絕、資料庫讀取同服務模式。唔會測試付費模型。 |
| 5　用量 | 香港當日全體預留次數、各種 AI 練習次數、請求狀態、token 數量、估算費用同預算餘額。 |
| 6 / 7 | 即時暫停新批改，或者確認後恢復。已經送出嘅請求可能會完成。 |
| 8　重設密碼 | 先核實本人，輸入原登入名。原密碼同所有已登入裝置即時失效。重設碼一小時有效，喺註冊畫面用原名同新密碼重設。保留進度同配額。 |
| 9　停用 | 停用指定登入名並取消全部登入。保留進度，需新重設碼先可重新啟用。 |
| 10　撤回 | 用下載檔案代號撤回未使用嘅碼。已登記嘅帳戶請用 9。 |
| 11　接續上傳 | 改由 Google Cloud Build 讀取公開版本，喺同一地區建置、上傳同部署。 |
| 12　查建置 | 只顯示最近一次日語建置嘅結果同 Google 記錄連結。唔會重送。 |
| 13　預算 | 設定全隊 AI 總預算（美元），可以由零重新計算已用金額。 |
| 14　全隊使費 | 揀邊個遊戲帳戶可以睇每人用咗幾多錢。再設定會取代之前嗰個，唔輸入就取消。 |
| 15　GitHub | 停用[由 GitHub 自動更新](#由-github-自動更新)。再貼一次接駁指令就恢復。 |

原始私密檔案喺 `~/.hiyori/PROJECT_ID/private/`，權限 0600。Cloud Shell 關閉後可能清除舊檔，請用合適嘅密碼管理工具。碼遺失或外洩就撤回，已登記嘅帳戶可以停用同重設。管理指令需要 Google ADC，Cloud Shell 預設提供。除咗[全隊使費](#每人使費)可以由你指定嘅遊戲帳戶讀取，管理員功能唔會部署為公開 API。程式使用本機 Python 3.11 以上嘅虛擬環境，不需長效 Google 金鑰。

## 升級到 V3

V3 加入 N5 課程、五十音進度同九種 AI 練習。網頁同後端可以分開更新，兩邊都更新先有齊功能。 用下面嘅[更新頁或者指令](#分項進度升級)就得，沿用原有密鑰、帳戶、邀請同環境設定，唔使再接駁 OpenAI。完成後 `X-Hiyori-Progress` 會變成 3。網頁認得三種舊格式：冇呢個標頭（未做過分項進度升級）、2 同 3，會按後端支援嘅格式儲存。

- **如果網頁先更新**　語速、課程同中文輔助即刻用得。新課進度會加密留喺學員部機，舊有嘅部分照常同步，畫面會有提示。後端更新後，用同一部機登入，揀「この端末の続きから」就會補返。AI 練習會顯示等待更新。
- **總預算**　`COACH_BUDGET_USD` 預設 200。每次請求按公開價目估算費用，全隊合計到頂就停用全部 AI。管理選單 **13** 可以改金額，或者由零重新計算，毋須重新部署。估算同實際帳單會有出入，請同時喺 OpenAI 項目設定用量上限。
- **模型**　文字沿用 `OPENAI_MODEL`。朗讀用 `gpt-realtime-2.1-mini`，聽寫用 `gpt-transcribe`，可以用 `OPENAI_SPEECH_MODEL`、`OPENAI_LISTEN_MODEL` 更改。你嘅 OpenAI 項目要有呢兩個模型嘅權限。OpenAI [公佈](https://developers.openai.com/api/docs/deprecations) `gpt-4o-mini-tts` 喺 2027 年 1 月 6 日停用、`gpt-4o-mini-transcribe` 喺 2 月 26 日停用，所以 2026 年 12 月 22 日或之前部署嘅後端，要喺嗰日之前更新一次。冇更新嘅話，網頁會改用手機內置嘅日文聲。換用未列價嘅文字模型，用 `COACH_PRICE=輸入/快取輸入/輸出`（每百萬 token 美元）填返價錢，否則會用偏高嘅估算，提早停用。
- **費用參考**　按 2026 年 12 月 OpenAI [價目](https://developers.openai.com/api/docs/pricing)，`gpt-5.4-mini` 每百萬 token 輸入 0.75 美元、輸出 4.50 美元。朗讀按聲音 token 計，每分鐘約 0.025 美元。聽寫每分鐘 0.0045 美元。
- **升級時驗收**　更新指令會喺切換之前，用虛構內容將每種 AI 練習真正試一次，逐項顯示 ✓ 或者 ✕，成本約 0.1 美元。舊版仲用得而新版用唔到嘅功能會令更新停低，同事照用舊版。日文同廣東話嘅質素、實際收費仍然要由管理員睇過。

## 每人使費

更新後端之後，同事每次用 AI 都即時見到今次、成段對話同今日嘅金額。想喺遊戲入面睇全隊，要指定一個已經登記嘅帳戶：

- 用更新頁，喺連結最尾加 `/登入名`，例如 `upgrade.html#YOUR_PROJECT_ID/tokyo/Alex`。或者喺更新指令加 `--viewer 登入名`。已經係最新版都可以照用，唔會重新建置。
- 或者喺管理選單揀 **14**。

嗰個帳戶登入後，撳頭像就見到「全隊 AI 使費」，用選項 6 暫停咗 AI 都照樣睇到。權限跟帳戶，唔跟名，所以要登記咗先設定到，之後其他人用同一個名都攞唔到。總表有每人今日、今個月、總共同以前每個月嘅金額，冇練習種類、時間或者內容。

- **由更新嗰日開始逐人計**　之前嘅使費只有全隊總數，會列做「另外…分唔到係邊個」。更新時嘅試用都計喺嗰度。
- **登入名會存入資料庫**　之前只有摘要。AI 開通後，每人下次登入會將登入名寫入 `config/people`，用嚟對返金額。每次登入第一次用 AI 之前嘅說明畫面有寫，但係唔用 AI 嘅同事見唔到嗰個畫面，所以請喺更新前話畀大家知。
- **計法**　用 OpenAI 回報嘅實際用量乘公開價，日期用香港時間，港元按 7.8 折算。實際帳單以 OpenAI 為準。選項 13 嘅「由零重新計算」只影響全隊預算，唔會清走每人累計，亦唔會令總表嘅「總共」變少。

## 分項進度升級

如已經用日語管理工具建立服務同 Cloud Build 身份，用[東京更新頁](https://heymian-dotcom.github.io/hiyori/setup/upgrade.html#YOUR_PROJECT_ID/tokyo)或者[香港更新頁](https://heymian-dotcom.github.io/hiyori/setup/upgrade.html#YOUR_PROJECT_ID/hk)，將 `YOUR_PROJECT_ID` 換成原有項目。撳「複製更新指令」，再打開自己嘅 Cloud Shell 貼上執行。呢個指令唔使入密鑰，亦唔會更改 AI 開關、邀請、IAM 綁定或現有服務環境變數。

終端亦可以喺剛從公開 main 下載嘅乾淨版本執行 `python3 scripts/hiyori_cloud.py YOUR_PROJECT_ID --region asia-northeast1 --upgrade-progress`。按實際地區修改。Cloud Build 喺冇網絡嘅測試容器用合成帳戶確認新舊讀寫同拒絕舊客戶端漏傳分項。新映像先部署至唔接收正式流量嘅標籤網址，核對來源、登入保護、Firestore 連接、批改設定同 `X-Hiyori-Progress: 3` 後，先會準備切換。如果 AI 已經開通，跟住會喺呢個未開放嘅版本逐樣試一次真 AI。試用嘅登入碼隨機產生，完成即刻撤回，唔會顯示或者儲存。中途斷線可以重貼同一條指令。

切換前管理員工具只讀取專用資料庫嘅 `progress` 集合，逐份核對新舊格式並備份喺 Cloud Shell 嘅 `~/.hiyori/PROJECT_ID/private/progress-*.secret`。呢份明文副本只限管理員讀寫，包含隨機帳戶識別碼、版本、時間同進度，冇密碼、邀請碼、錄音或 API 金鑰。請用組織認可嘅安全位置保管，唔好上載 GitHub 或轉發。備份唔代表整個資料庫，亦唔會自動覆蓋學員嘅後續修改。若核對或備份失敗，舊版本繼續接收流量。建置、日誌同資料讀取可能收費。

1. 保留現行 Pages 建置、Cloud Run revision 同資料庫備份。提醒學員喺原瀏覽器同步或下載加密備份，保留登入密碼。未完成嘅課堂可直接續玩，唔需要重設帳戶。
2. 先更新 Cloud Run，沿用現有資料庫、身份、權限、批改設定同網址。確認所有提供流量嘅 revision 都支援舊 `memory`、新 `skillMemory` 同分項練習。舊後端會拒絕新資料，亦可能讀唔返已升級嘅記錄。
3. 用獨立測試帳戶核對舊檔讀寫、新檔寫入同登出重入。模擬舊客戶端用最新版本號提交漏咗分項嘅資料，應收到 `409 progress_changed`。再讀取，確認版本同資料冇變。唔需要批量搬遷或刪除舊欄位。
4. 再照下節建置同更新 GitHub Pages。請學員完成原分頁同步，關閉舊分頁後重新載入。檢查手機實機語音、舊備份還原、跨裝置續玩同斷線重試。
5. 已經寫入新資料後，回退只可用兼容兩種格式嘅版本。保留新格式讀寫同防覆寫檢查。遇到舊版快取或相容問題，先暫停發佈，保留用戶資料同未同步副本，再修正前端或後端。唔好清空瀏覽器或刪除分項去繞過驗證。

## 由 GitHub 自動更新

駁通一次之後，`main` 一有新版後端，GitHub 就會執行 [backend.yml](../.github/workflows/backend.yml)，做返同更新指令一樣嘅步驟：先測試，再建置，喺冇人用緊嘅新版用真 AI 逐樣試一次，全部通過先切換。有任何問題都唔會切換，同事照用舊版。每次試用約 0.1 美元。

用[接駁頁](https://heymian-dotcom.github.io/hiyori/setup/link.html#YOUR_PROJECT_ID/tokyo)逐步做，將 `YOUR_PROJECT_ID` 換成原有項目。或者喺 Cloud Shell 直接貼呢條，核對畫面講嘅內容，再輸入 `y`。貼多次亦唔會重複建立：

```sh
cd ~ && d=$(mktemp -d) && git clone --depth 1 --filter=blob:none --sparse https://github.com/heymian-dotcom/hiyori.git "$d" && git -C "$d" sparse-checkout set server scripts .github && python3 "$d/scripts/hiyori_cloud.py" YOUR_PROJECT_ID --region asia-northeast1 --link-github
```

流程檔寫咗維護者自己嘅項目 ID、項目編號同地區，唔夾就唔會做任何改動。用另一個項目或者倉庫，要先改流程檔同 `scripts/hiyori_cloud.py` 嘅 `CLAIMS`。

- **冇密鑰**　Google 用 [Workload Identity Federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation) 核對嗰次執行本身：倉庫同擁有者嘅編號、`main` 分支、呢個流程檔、`backend` 環境，同埋係咪 GitHub 自己嘅機器。PR、fork、其他分支同其他流程檔一律拒絕。存取憑證一小時內過期。
- **權限**　專用身份 `hiyori-deploy` 只可以建置、部署 `hiyori-coach`、讀寫呢個資料庫（核對存檔同建立試用碼）。佢改唔到權限、密鑰、備份，亦刪唔到資料庫。不過可以部署，就等於可以經服務接觸到學習資料同 OpenAI 密鑰。可以推送呢個倉庫任何一個分支嘅帳戶或者程式，都有辦法改到 `main`，所以要好似 Google 帳戶噉保護。請為兩邊開啟兩步驗證。
- **備份**　接駁時會開啟 Firestore 每日備份（保留 30 日）同 7 日內任何一分鐘嘅還原點，更新用嘅身份掂唔到。還原會建立一個新資料庫，唔會覆蓋現有嘅，再將需要嘅記錄搬返。用 `gcloud firestore backups list --location=asia-northeast1` 睇有咩備份，用 `gcloud firestore databases restore --source-backup=備份名稱 --destination-database=hiyori-restore` 還原。
- **想每次先批准**　喺 GitHub 倉庫 Settings → Environments → `backend` 將自己設為 Required reviewer。之後每次更新都會等你批准。
- **停用**　管理選單揀 **15**，最遲一小時內完全失效。之後 `main` 再有新版後端，流程會等十分鐘再顯示失敗，後端唔受影響。如果懷疑有人用過你個 GitHub 帳戶，先唔好貼任何指令，因為指令會執行倉庫入面嘅程式。即刻去 OpenAI 撤銷密鑰，再搵開發者核對 `main` 同[還原後端](#安全費用同還原)。
- **記錄**　喺倉庫嘅 Actions 頁。倉庫公開，所以記錄亦公開，入面冇登入名、密碼或者學習內容。

服務會喺 `/v1/capabilities` 用 `X-Hiyori-Build` 回報自己由邊啲檔案建置。同 `main` 一樣就唔會再建置，唔同就會更新，所以唔使人手改版本號。

## 維護者接駁 GitHub Pages

1. 保存現有 `main`、`gh-pages` commit 同 Cloud Run revision。確認 `BACKEND` 係核實過嘅 Cloud Run HTTPS origin，冇路徑、尾斜線、參數、帳戶或密鑰。用選項 4 核實狀態。
2. 在乾淨工作副本用 Node 22.12 以上，先跑 [完整測試](README.md)，再建置網站。後端 `COACH_ORIGIN` 係 `https://heymian-dotcom.github.io`，唔加 `/hiyori`。只有公開服務網址會編入網頁，唔會由分享連結決定服務位址。

```sh
npm ci
npm test
npm run coach:check
HIYORI_COACH_MODE=live HIYORI_COACH_ORIGIN="$BACKEND" npm run build
```

3. 檢查 `docs/`、單檔同日誌冇秘密，只將 `docs/` 內容連同 `.nojekyll` 同步去 `gh-pages` 根目錄。保留原有 `/hiyori/` 路徑、`#play`、個人舊連結同 N1 分享連結。用普通快進，發現其他改動先核對。檢查 Pages 最新建置狀態，再從公開網址驗證實際瀏覽器。
4. 驗收一個邀請碼只可登記一次、另一人睇唔到進度、登出後重開需驗證、同時存檔有衝突提示。AI 未開、額滿或故障時，自評、教材同存檔繼續使用。
5. 如要更新後端，保留上一個 revision 同現有權限。用同一版 `server/` 嘅 Dockerfile 建置新映像，部署至現有服務，先確認 `status` 同題庫版本，再同步前端。勿用未核實嘅映像。

## 安全、費用同還原

- 安裝程式會開啟 IAM、Resource Manager、Artifact Registry、Firestore、Cloud Run 同 Secret Manager API，建立專用容器倉庫、服務身份、具名 Firestore Native 資料庫、Secret 同 Cloud Run 服務。需要項目管理權。機構如禁止公開入口，請交由管理員配置合規入口。唔好移除登入或放寬組織政策。
- Cloud Run 最少 0、最多 2 個實例，單實例 1 CPU、512 MiB、並行 8、時限 45 秒。瀏覽器要可發送預檢同登入，所以 HTTP 入口公開。學員身份由服務驗證，Origin 只係附加檢查。服務身份只獲 [指定資料庫](https://docs.cloud.google.com/firestore/native/docs/manage-databases) 嘅交易同逐份文件讀寫權，接駁時另授單一 Secret 嘅讀取權。唔共用其他系統或電話服務嘅資料庫、角色或密鑰。
- [模型及定價](https://developers.openai.com/api/docs/models/gpt-5.4-mini) 預設 `gpt-5.4-mini-2026-03-17`，可用 `--model` 改做已確認支援 Responses 同 Structured Outputs 嘅型號。管理工具會明確設定 `COACH_QUOTA=unlimited`，移除個人同全體每日及每分鐘批改次數限制。保留重複請求防護，登入每分鐘全體 12 次，登入 30 分鐘有效。供應商速率同帳單限制仍然適用，取消或超時亦可能收費。Google 可能另計 Firestore 讀寫、TTL 刪除、映像、網絡同日誌等費用。
- 帳戶同進度會保留至由授權管理員按資料保留政策處理。Firestore 儲存隨機 ID、登入名摘要、加鹽密碼驗證值、帳戶版本同獨立學習記錄。AI 開通後另外有登入名同每人 AI 金額，用嚟做[全隊使費](#每人使費)。`invitations`、`sessions`、`requests`、`limits` 設 `expires_at` TTL，實際刪除有延遲，服務亦會即時檢查有效期。伺服器唔保存錄音、答案或批改原文。Google 可能保留請求元資料，限制日誌權限，唔開除錯或標頭日誌。OpenAI 資料處理按 [供應商政策](https://developers.openai.com/api/docs/guides/your-data)。
- 只喺獲准用付費模型後，人手各試一筆虛構答案。青木 `phone-aoki-1` 嘅「日本時間の午後四時までにお願いします。」應分辨香港 16 時同日本 17 時。秋山 `phone-two-0` 嘅「不正が再発しました。」應分辨未核實同已發生舞弊。第 49 課 `bridge-49` 嘅「本日中に概要をお送りします。」應指出欠最終版條件。核對前後用量，唔好為補測而重送。
- 異常時先用 6 暫停批改，同時撤銷有風險嘅密鑰或帳戶。需要回退時，由 Cloud Run「管理流量」切返已確認兼容現有存檔嘅 revision。Pages 可重新發布兼容現有存檔嘅 `docs/`，或 `HIYORI_COACH_MODE=off npm run build` 切回本機版。保留原資料庫同瀏覽器資料。刪除雲端資源前另行核實保留需要，停止批改唔會清除雲端資源或帳單。
