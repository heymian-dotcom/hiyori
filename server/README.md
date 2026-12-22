# 日本語日和 V2.1　獨立學習服務

[試玩同例句](../planning/ai-coach/V2.md)　·　[驗收結果](../planning/ai-coach/VERIFICATION.md)　·　[正式連線、停用同還原](DEPLOY.md)

Python 3.12、FastAPI、Pydantic、官方 OpenAI Python SDK 同 Firestore。服務按帳戶分開儲存進度同處理虛構日語練習。V3 加入自由會話、語音轉寫、朗讀同相片練習。冇電話系統或真實撥號。AI 無權選擇下一題、改自評或派 XP。

## 本機快速啟動

用 Node.js 22.12 或更新版本。備妥 Python 3.12 連 venv 同 pip，或者安裝 uv。喺專案根目錄執行以下一行。

```sh
npm ci && npm run coach:mock
```

開 [模擬電話](http://127.0.0.1:5173/#call/aoki) 或 [協調提案](http://127.0.0.1:5173/#courses/bridge/49)。用 `127.0.0.1`，因為 `localhost` 係另一個 Origin。`scripts/mock.js` 會核對題庫、喺 `server/.venv/demo` 安裝固定版本嘅基本套件，並啟動本機 Vite 同 API。要停兩邊按 Ctrl+C。第一次需要連網下載公開依賴，示範唔需要雲端帳戶、模型或金鑰。

| 模式 | 前端 | 後端 |
| --- | --- | --- |
| `off` 預設 | `npm run dev` 或 `npm run build`。Vite 直接用 `src/coachOff.jsx`，唔包含教練客戶端。 | 無設定時只提供健康狀態，教練操作回 503。 |
| `mock` 本機 | 啟動器明確設定 `HIYORI_COACH_MODE=mock`。只喺回環網址顯示「デモ」。 | `COACH_MODE=mock`，綁定 `127.0.0.1:8765`。用記憶體同固定例句。啟動器只傳入指定系統環境欄位，示範環境冇安裝 OpenAI 或 Firestore SDK。 |
| `members` 帳戶 | 前端用 `live` 建置。登入後只顯示存檔同原有課程。 | `COACH_MODE=members`，使用獨立嘅具名 Firestore，唔讀取 OpenAI 金鑰。 |
| `live` 連線 | 建置時明確設定 `HIYORI_COACH_MODE=live` 同 `HIYORI_COACH_ORIGIN`，只接受公開 HTTPS 服務來源。 | `COACH_MODE=live`、`COACH_ENABLE_LIVE=yes`、有效設定、帳戶登入及獨立 Firestore 開關同配額全部有效先可送出。 |

`file:` 同 `window.HIYORI` 一律關閉。前端唔自動讀取 `.env`，亦唔需要 `VITE_*`。伺服器只讀取程序環境，參考 [無秘密設定範例](.env.example)。啟動器以外亦可以喺 `server/` 安裝依賴後執行 `python -m coach`。`GET /healthz` 只回程序狀態同模式，唔測試模型、權限或者收費。

## 題庫只維護一份教材

1. 喺 `src/calls.js` 改電話，喺 `src/holding.js` 改會議。原有假名、音檔 ID 同課號照用。
2. 喺根目錄跑 `npm run coach:catalog`。`scripts/catalog.js` 沿 `callTurn` 走每一條路徑，用實際 `t.id`、角色、情境、對白、當輪自評同示範生成電話資料。會議取頭兩位講者、情境同 `proposals` 嘅 goals、line、phrase、note。只去除日文讀音括號。
3. 一併保留 `server/coach/catalog.json`、存檔驗證表 `server/coach/progress.json` 同 `src/catalogVersion.js`。內容嘅 SHA-256 前 20 個十六進位字元組成版本。`npm run coach:check`、`npm test`、`npm run build` 同伺服器啟動時都會檢查相應檔案。前後端版本唔同回 409，唔用錯題扣額。
4. 每題目標順序固定為 `g1`、`g2`。現有電話 5 人各 5 句，會議第 49 至 54 課各兩項要求。新增合適題目時要同步更新示範資料、數量斷言同驗收路徑。

## API 邊界

所有 `/v1/` 操作都要求精確 Origin。正式請求須經 HTTPS。登入後喺 Authorization 標頭用 Bearer 傳短效憑證。唔使用 Cookie、查詢字串、學員名或本機檔案作身份證明。回覆設定 `Cache-Control: no-store`。本機同正式登入路由分開。

| 路徑 | 用法 |
| --- | --- |
| `POST /v1/members/register` | 一次性 `invite`、`name`、`password`。建立身份同消耗邀請碼喺同一宗交易完成。重設碼只限原帳戶。 |
| `POST /v1/groups/status` | 只收群組識別碼 `group_id`（SHA-256 十六進制摘要），回覆 `pending`、`ready` 或 `expired`。無名單、認領詳情或學習進度。 |
| `POST /v1/groups/register` | 群組 `invite`、指定嘅 `name` 同私人 `password`。只接受名單內尚未認領嘅名額，無法重設密碼。 |
| `POST /v1/members/login` | 名稱同密碼。回傳 `token`、`expires_at`、`remaining_today`、`coach_enabled`、`progress` 同 `revision`。註冊同登入共享每分鐘 12 次嘅保護。 |
| `GET /v1/progress` | 讀取登入帳戶嘅結構化進度同版本。冇指定另一個學員 ID 嘅欄位。 |
| `PUT /v1/progress` | 只接受 `revision` 同 `progress`。驗證課程、日期、關卡、收藏同自評結構，限制 512 KiB。完全相同嘅重送安全，過期版本寫入不同內容會回 409。 |
| `POST /v1/demo-invite` | 只供本機示範產生一次性邀請碼。正式版同帳戶版均冇呢條路由。 |
| `POST /v1/demo` | 示範專用，傳空 JSON 物件，由伺服器建立暫時身份。正式版冇呢條路由。 |
| `GET /v1/session` | 登入後查批改模式。不限次數時回傳 `remaining_today: "unlimited"`，有限額時回傳剩餘次數。 |
| `GET /v1/capabilities` | 檢查實際開關，只回傳 `corrections` 嘅 `disabled`、`limited` 或 `unlimited`。唔會交出帳戶、用量、密鑰或發送模型請求。 |
| `POST /v1/logout` | 撤銷登入憑證，成功回 204。停用帳戶或發出重設碼會令該帳戶嘅所有現有登入失效。 |
| `POST /v1/coach` | 每次提交一個新答案。只接受下面五個欄位。 |

| 欄位 | 約束 |
| --- | --- |
| `exercise_id` | 題庫現有 ID，例如 `phone-aoki-1` 或 `bridge-49`。 |
| `catalog_version` | 同今次前端建置相符。 |
| `level` | `N4`、`N3`、`N2`、`N1`。只調整解說深淺。 |
| `answer_ja` | 必須係文字，有可見內容，最多 400 個 Unicode 字元。整個 JSON 要喺 8192 bytes 之內。 |
| `request_id` | 每次確認後由瀏覽器產生新嘅小寫 UUIDv7。只接受裝置時間同伺服器相差最多 24 小時嘅請求，令刪除去重紀錄後重放舊 ID 都無效。 |

回覆只含 `request_id`、`remaining_today`、`feedback`。模型只產生 `feedback`。`checks` 長度同目標數目一致，逐項包括 `goal_id`、`state` 同 `quote`。狀態為 `met`、`partial`、`missing`、`conflict`、`unclear`。引文要係學員原文連續片段，冇引文用空字串，漏答唔可以有引文。另外五個文字欄位係 `good_ja`、`focus_ja`、`rewrite_ja`、`why_yue`、`retry_ja`。前後端拒絕額外欄位、重複或缺少目標、超長文字同假引文。前端以 React 純文字顯示，唔解析 HTML 或 Markdown。

| HTTP 狀態 | 學員可以點做 |
| --- | --- |
| 401 | 核對邀請碼或重新登入，再次確認先提交。 |
| 403 | 核對 HTTPS 同 Origin。Pages 來源係 `https://heymian-dotcom.github.io`，冇 `/hiyori` 路徑。 |
| 409 | 如果係進度衝突，請先備份未儲存嘅修改，再登入讀取較新進度。教材不符就更新頁面。重複請求嘅舊結果唔會快取或重新產生。裝置時差太大要先校準。 |
| 422 | 核對 JSON、題號同字數，唔扣額。 |
| 429 | 登入太頻密請稍候。設有限額嘅舊版亦可能已超過分鐘或每日限額。 |
| 502、503、504 | 拒答、不完整、輸出有誤、服務停用、連線或超時。可用原有示範同自評。被接納後可能已扣額，唔會自動重試。 |

## AI 練習

`studio.py` 為每種練習定義請求格式、回覆格式、指令、輸出上限同時限。學員內容只會以 JSON 放喺 user 訊息，場景設定、破案真相同估詞答案由伺服器查表，瀏覽器只可以交編號。回覆要通過嚴格 JSON Schema 同 Pydantic 核對。太長會截短，砌唔返嘅拼句、冇空格嘅填空同混咗中日文嘅選項會移除，引用唔到學員原文嘅評語會刪走。估中詞語同しりとり重複用詞由規則判斷，唔會呼叫模型。

| 路徑 | 用法 |
| --- | --- |
| `POST /v1/ai` | `kind`、`level`、`request_id`、`data`。`kind` 係 `talk`、`review`、`scene`、`ask`、`explain`、`lesson`、`story`、`write`、`guess`、`shiritori`、`photo`、`drill`。回覆 `result`。 |
| `POST /v1/speech` | `text`（最多 420 字，可以帶讀音）、`voice`、`slow`、`request_id`。回覆 MP3。同一句同一把聲喺頁面只會要求一次。 |
| `POST /v1/transcribe` | Base64 錄音同格式。回覆 `text`。錄音唔會寫入磁碟或資料庫。 |
| `GET /v1/ai/status` | 登入後查剩餘次數、總預算同估算已用金額。 |
| `GET /v1/spend` | 登入帳戶自己嘅使費：`today`、`month`、`total`（百萬分之一美元），`since` 係開始逐人計算嘅日期，`viewer` 係可唔可以睇全隊。 |
| `GET /v1/spend/team` | 只限管理員指定嘅帳戶，其他帳戶回 `403 not_allowed`。回覆 `people`（登入名同金額）、`budget`、`other`（分唔到係邊個嘅金額）。冇練習種類、時間或者內容。 |

- **覆核題目**　`lesson`、`story`、`drill` 嘅選擇題寫好之後，伺服器會打亂選項，冇答案咁交畀模型再做一次。答案唔一致，或者有第二個都啱嘅選項，就唔會出嗰題。覆核逾時或者失敗，課堂照出，只靠格式檢查。兩次請求嘅費用一齊計。
- **朗讀**　`aloud.py` 經 Realtime API 逐句朗讀，長文按句子分開同時讀。每次都會將模型回報嘅文字同原文核對，漢字、假名同數字寫法唔同可以接受，其他差一個字就重錄一次，再唔啱就回 `misread`。網頁收唔到錄音會用裝置內置嘅日文聲。

- **使費**　每個會收費嘅回覆（批改、AI 練習、朗讀、聽寫，包括失敗但已經產生嘅）都有 `X-Hiyori-Spend: 今次,今日,今個月,總共`，單位係百萬分之一美元，日期用香港時間。用標頭係因為朗讀唔係 JSON，舊網頁亦會拒絕額外欄位。資料庫寫入失敗時只有第一個數。金額用 OpenAI 回報嘅 token、聲音 token 或者秒數，乘 `voices.py` 嘅公開價。每人累計喺 `spending/<隨機 ID>`，同 `config/spend-*` 喺同一個交易寫入，只有金額同月份。`config/people` 將隨機 ID 對返登入名，喺 AI 開通後登入時寫入。服務嘅權限只可以逐份讀，唔可以列出集合，所以總表靠呢份名單。`config/viewers` 記住邊個 ID 可以睇全隊，只可以由操作員用 `coach.admin viewer` 更改，跟帳戶唔跟名。操作員將預算由零重新計嗰陣，之前嘅用量會加入 `config/budget` 嘅 `earlier`，所以總表嘅合計唔會變少。

先核對登入憑證再讀取大型內容。每個請求照樣先喺交易預留一次，唔會自動重送，完成後記錄狀態、token 同估算費用。累計費用分散喺 `config/spend-0` 至 `config/spend-7`，減少同時寫入衝突。預算用盡回 `503 budget_spent`，每個實例最多半分鐘後先見到其他實例嘅新用量，所以可能輕微超出。有限額模式下，AI 練習用獨立嘅次數限制，唔會佔用批改額度。

## 進度同身份

- 第 3 版存檔加入 `level: "N5"`、第 79 至 142 課、`blank` 同 `match` 分項、`kana`（每組最高星數）同 `ai`（每種練習最近日期同次數）。伺服器用 `X-Hiyori-Progress: 3` 表示支援，並拒絕漏咗任何已儲存課堂、五十音或者 AI 紀錄嘅寫入。網頁遇到舊伺服器（格式 1 冇分項複習，格式 2 冇 V3 內容）只會送出對方睇得明嘅部分，完整紀錄加密留喺原本部機。

- `memory[turnId]` 保留原編號，摘要顯示最早到期項目。可選嘅 `skillMemory[turnId][mode]` 只接受 `rank`（0–4）同 `due`（公曆日期）。分項係 `listen`、`reply`、`speak`、`flash`，有相應題目先可以有 `order` 或 `ending`。N1 文件同用字仍然喺 `readings` 同 `usage`。
- 舊檔案第一次重溫某句時，沿用原到期日提醒聽力、回應同口講，分項從零開始。達標過嘅舊徽章進度保留，同一句只計一次。唔需要批量改寫資料庫。
- 進行中嘅 `record.kind` 另支援單項 `reply`、`order`、`ending`。新客戶端可讀取舊版備份。新格式加密檔案用 `hiyori-personal-2` 標記，仍用原本帳戶位置。舊版讀唔到新檔案，要先更新網頁。
- 除咗檢查版本，伺服器亦會喺同一個交易拒絕漏咗任何已儲存分項嘅寫入，回覆 `409 progress_changed`。處理衝突前先保留本機副本。詳見[升級步驟](DEPLOY.md#分項進度升級)。

- 用戶名先做 NFKC 正規化再忽略大小寫，Firestore 只用摘要查帳戶。AI 開通後，登入名原文只會喺 `config/people` 出現一次，供全隊使費用。每人隨機分配一個 ID，密碼以獨立隨機鹽同 scrypt 驗證。新邀請碼有效七日，重設碼一小時。登入憑證只喺記憶體，預設半小時到期。
- 只有明確登入先可以讀寫屬於該身份嘅進度。分數來自前端自評，唔應用於競賽或人事評核。權限、批改額度同其他帳戶嘅進度唔受用戶提交嘅遊戲數值影響。停用 AI 保留帳戶功能。
- 兩名學員嘅舊共用位置可以逐份轉入。新本機存檔用獨立鹽、PBKDF2-SHA256 同 AES-GCM，密碼唔會上傳。團隊版嘅登入密碼只透過 HTTPS 交畀指定服務驗證。日常使用見 [管理員指南](DEPLOY.md)。

## 真實接駁程式

- [老師指令](coach/teacher.txt) 逐字保留完整 Prompt 第六節，另喺 [provider.py](coach/provider.py) 加 N1 同輸出規則。只將今題可信資料放入 instructions。學員答案獨立放喺 user 訊息嘅 JSON，冇對話歷史、姓名、請求 ID、憑證、分數或其他題目。
- 用官方 `AsyncOpenAI.responses.create`，`text.format.type=json_schema`、`strict=true`、`store=false`、`max_retries=0`、`truncation=disabled`，停用工具同重新導向。唔接受用戶自訂供應商、模型或系統訊息。正式型號由管理員核實項目權限及結構化輸出支援後設定，冇後備模型。
- 呼叫前以成個 JSON 嘅 UTF-8 bytes 加 512 預留空間作 byte-level BPE 保守估算，上限 8192。呢個係本機預算檢查，實際 token 以供應商回傳為準。輸出最多 1200 tokens，包括可能嘅推理用量。連接最多 4 秒，模型總時限 18 秒，前端等待 24 秒。收唔到可信完整結果就顯示安全提示。
- 管理工具嘅團隊部署指定 `COACH_QUOTA=unlimited`。喺呢個模式，`ledger.py` 跳過個人同團隊嘅每日同每分鐘批改計數，保留開關、憑證、帳戶版本、重複 ID 檢查同用量記錄。手動部署冇指定呢個設定就沿用舊有有限額模式。登入防護同個人存檔獨立運作。
- 新版註冊同登入會送 `Accept: application/json`，支援 `remaining_today` 係非負整數或者字串 `"unlimited"`。舊版瀏覽器快取仍然送 `*/*` 時會保留帳戶功能，同時隱藏舊批改介面，避免註冊用咗邀請碼之後讀唔到結果。重新載入新版再登入即可。
- 資料庫只會因明確中止而重做交易。寫入結果不確定時，只讀核對，唔會再次預留或呼叫模型。模型呼叫永遠喺交易以外。取消、崩潰或超時都唔會自動重送。
- `coach.admin invite-team` 喺管理員私人目錄保留 0600 檔案。用一次交易發出整批七日有效嘅單人邀請，Firestore 只保留邀請同批次摘要及期限。完整名單同邀請碼唔會寫入建置、日誌或者遊戲程式。重試會核對原有批次，唔會延長期限或復原已失效嘅碼。
- 群組開通指令加上 `--group-id`，只接受隨機 24 字元群組邀請嘅 SHA-256 摘要。遊戲網址片段包含名單同私人群組邀請。程式用獨立嘅 `invitations/group-…` 文件對應每位受邀者嘅名字摘要同單人邀請，註冊時原子地消耗對應名額。普通碼、重設碼同群組邀請不可互換。過期後只需保留無名單嘅發行標記，避免 TTL 清理令舊邀請變返「未開通」。群組授權無法核實收件人嘅 WhatsApp 身份，請只喺可信嘅封閉群組使用。
- 參考 [Responses API](https://developers.openai.com/api/reference/python/resources/responses/methods/create)、[Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)、[官方 Python SDK](https://github.com/openai/openai-python)、[資料處理政策](https://developers.openai.com/api/docs/guides/your-data)。`store=false` 唔係零資料保留保證，濫用監察等上游政策另計。

## 重現測試

先喺根目錄跑前端。後端測試用獨立環境，毋須 API Key 或 Google 登入。

```sh
npm ci
npm test
npm run build
cd server
python3.12 -m venv .venv/test
. .venv/test/bin/activate
python -m pip install -r requirements-dev.txt
python -m pytest -q
ruff check coach tests
ruff format --check coach tests
```

用本機 Firestore 模擬器加測兩個獨立客戶端時，另開一個終端機，先啟動 Firebase Firestore emulator。今次用 1.23.0 同 Java 25，綁定回環網址，項目 ID 為 `demo-hiyori`。可以用 [Firebase 官方清單](https://github.com/firebase/firebase-tools/blob/master/src/emulator/downloadableEmulatorInfo.json) 對照下載位置同 SHA-256。以下例子假設 JAR 已經下載並核實。

```sh
java -jar cloud-firestore-emulator-v1.23.0.jar --host=127.0.0.1 --port=8937 --project_id=demo-hiyori --single_project_mode=true
```

喺原本 `server/` 嘅測試環境執行以下指令。只接受明確指定嘅本機回環地址，每輪用獨立模擬資料庫同匿名憑證。正式版會拒絕模擬器設定。

```sh
HIYORI_TEST_EMULATOR=127.0.0.1:8937 python -m pytest -q
```

瀏覽器測試由根目錄執行。先關閉手動啟動嘅示範，保留 5173、8765 兩個埠。要有 Playwright 所需系統套件同日文字體。測試會另喺 `test-results/coach/` 建置本機版同攔截用嘅連線版，唔會使用或改寫公開嘅 `docs/`。每次用隔離瀏覽器資料、合成邀請碼、虛構答案同 `.invalid` 域名，冇付費請求。

```sh
cd ..
python -m pip install -r e2e/requirements.txt
python -m playwright install chromium webkit
python e2e/verify.py
```

亦可指定 `python e2e/verify.py --browsers chromium`。預設可用系統 Chromium，或以 `CHROMIUM_PATH` 指定已安裝嘅測試瀏覽器。自動化結果同畫面喺 `test-results/coach/`，唔會自動寫入 Git 或 Pages。[驗收紀錄](../planning/ai-coach/VERIFICATION.md) 保留咗五張合成例句嘅畫面。受管理瀏覽器禁止直接開檔時，會清楚標示跳過該瀏覽器嘅 `file:` 部分，另外測試本機 HTTP 單檔。

[前後端整合測試](../e2e/roundtrip.py) 會攔截兩個保留測試域名。前端送出嘅標頭同內容經 ASGI 交畀實際 FastAPI 程式，使用記憶體配額同隨機合成憑證。官方 SDK 嘅網絡傳輸由 `httpx.MockTransport` 接手，普通 HTTP 傳輸一律拒絕。呢輪用本機固定例句，唔消耗真模型用量。
