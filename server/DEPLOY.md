# V2.0　學習服務部署、試行同還原

**以下係日後獲授權先執行嘅操作手冊。** 今次只做咗本機開發、建置同免費測試。未建立雲端資源、發出正式學習碼、連接真模型、推送或更新 Pages。雲端部署、付費小試同公開發布要分開確認。以下指令用 POSIX shell 示範，請先核對每個目標項目、來源同身份。

## 1　預備同隔離

- 先保存當時已驗證嘅靜態 `docs/`、`Hiyori.html`、主線同 `gh-pages` commit，記低 Pages 現行發布來源同 Cloud Run 上一個穩定 revision。今次開工基線係 `d4e4c47`。唔好用舊版規劃文件提到嘅課程快照覆蓋後來嘅 N1。
- 跑 [完整測試](README.md)。前後端要來自同一個版本，`npm run coach:check` 必須通過。先用合成題目同本機示範驗收。
- 建議用學習專用 Google Cloud 項目。若用現有項目，另建服務、服務帳戶、Secret、Artifact Registry 同**有名稱嘅獨立 Firestore Native 資料庫**。禁止授予電話服務、其他資料庫、其他 Secret、電話管理員、音訊或通話資料嘅權限。唔好複製現有電話服務嘅環境變數。
- 核實地區同資料處理政策，啟用需要嘅 Cloud Run、Firestore、Artifact Registry、Secret Manager API。確認合適嘅用量預警、日誌保留同預算通知。平台可能另留請求元資料，限制 Cloud Logging 可見範圍，唔好打開請求內容、標頭、上游 SDK 或 gRPC 除錯日誌。唔好將秘密放入 URL。
- 雲端執行身份只需要指定資料庫嘅交易、讀取同寫入權限。另設操作員執行管理指令，使用短效 ADC 或服務帳戶冒用權限。唔下載長效服務帳戶金鑰。建立資源、發布容器、管理學習碼同執行服務可以用不同身份。

先設定已獲批嘅公開識別資料。`PROJECT` 必須係真正嘅 Google Cloud 項目 ID，唔係數字編號。新增資源前先確認項目入面有冇同名項目。資料庫名稱必須係 `hiyori-coach` 或 `hiyori-coach-` 開頭嘅專用名稱。

```sh
export PROJECT='replace-with-approved-project'
export REGION='asia-east1'
export DATABASE='hiyori-coach'
export SERVICE='hiyori-coach'
export SA="hiyori-coach-run@$PROJECT.iam.gserviceaccount.com"
export SECRET='hiyori-coach-openai'
export COACH_PROJECT="$PROJECT" COACH_DATABASE="$DATABASE"
```

下面係**首次安裝**需要嘅例子。地區只係示例。Firestore 位置有長期影響，建立前先核准。採用 [IAM 條件限定資料庫](https://docs.cloud.google.com/firestore/native/docs/manage-databases)，唔好授予項目級 Editor 或跨資料庫讀寫。亦要檢查繼承權限。服務用 Admin SDK，瀏覽器唔直接接觸 Firestore。

```sh
gcloud iam service-accounts create hiyori-coach-run --project="$PROJECT"
gcloud firestore databases create --project="$PROJECT" --database="$DATABASE" --location="$REGION" --type=firestore-native
gcloud iam roles create hiyoriCoachRuntime --project="$PROJECT" --title="Hiyori learning runtime" \
  --permissions=datastore.databases.get,datastore.entities.get,datastore.entities.create,datastore.entities.update,datastore.entities.delete
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" \
  --role="projects/$PROJECT/roles/hiyoriCoachRuntime" \
  --condition="expression=resource.name=='projects/$PROJECT/databases/$DATABASE',title=HiyoriLearningOnly"
for group in sessions limits requests
do
  gcloud firestore fields ttls update expires_at --project="$PROJECT" --database="$DATABASE" \
    --collection-group="$group" --enable-ttl --async
done
```

操作員亦要有學習庫嘅相應權限。查彙總另外需要 `datastore.entities.list`。唔好將操作員身份交畀執行服務。參考 [Firestore 權限表](https://docs.cloud.google.com/firestore/native/docs/security/iam) 同 [TTL 指令](https://docs.cloud.google.com/sdk/gcloud/reference/firestore/fields/ttls/update)。上線前核對三個 TTL policy 狀態。TTL 實際刪除可以延後，權限同時限喺交易內即時判斷。

| 集合 | 內容 | 保留 |
| --- | --- | --- |
| `config/coach` | 共用開關 `enabled`。文件缺失、停用或讀唔到就拒絕 | 由操作員管理 |
| `codes` | 高熵碼嘅雜湊對應隨機身份 | 撤銷時刪除 |
| `sessions` | token 雜湊、學習碼雜湊參照、匿名身份、到期時間 | 預設 30 分鐘，登出時刪除 |
| `limits` | 香港日界計數、最近一分鐘時間點 | 用量最後更新後 2 日，登入限速紀錄 5 分鐘 |
| `requests` | 匿名去重鍵、時間、狀態、耗時、可取得嘅輸入輸出 token 總數 | 預留後 7 日 |

## 2　Secret Manager 同模型

喺學習專用 OpenAI Project 建立受限制嘅服務憑證，只容許需要嘅 Responses 操作。核實該項目確實開通支援嚴格 Structured Outputs 嘅文字型號，包括字串長度、陣列長度、`store=false` 同停用工具。無預設型號。先定項目預算及速率上限。網站次數上限唔等於金額上限。

```sh
gcloud secrets create "$SECRET" --project="$PROJECT" --replication-policy=automatic
gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT" \
  --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
```

用 Secret Manager 安全介面新增版本，內容只放該學習項目嘅 API Key，唔好加引號、空格或換行。記低版本號。唔好將金鑰貼入對話、shell 指令、前端、Git、測試或示範檔。Cloud Run 固定引用版本號，輪換時先更新 revision，確認新版本正常後停用舊憑證。`OPENAI_PROJECT_ID` 可按項目要求設定。

## 3　初始停用、建置同啟動

以操作員身份喺 `server/` 安裝 `requirements.txt`。管理端只需要 `COACH_PROJECT`、`COACH_DATABASE` 同 Google ADC。唔需要載入 OpenAI Key。先確認係全新試行庫，避免關錯其他環境。

```sh
cd server
python -m coach.admin disable
cd ..
```

以下由倉庫根目錄執行。預先喺同一地區建好 `hiyori` Docker 格式 Artifact Registry，同時設定好已授權嘅 Docker 登入。將 `REVISION` 改為今次已核對嘅唯一版本名。上線時只用 `server/` 做建置上下文，唔用整個遊戲倉庫。

```sh
export REVISION='replace-with-build-id'
export IMAGE="$REGION-docker.pkg.dev/$PROJECT/hiyori/coach:$REVISION"
docker build --platform=linux/amd64 -t "$IMAGE" server
docker run --rm -p 127.0.0.1:8911:8911 -e PORT=8911 "$IMAGE"
```

本機測 `http://127.0.0.1:8911/healthz` 應見 `off`。按 Ctrl+C 停止容器。公司代理如需要受信任嘅 CA，建置時可用 BuildKit `--secret id=pip_ca,src=/path/to/approved-ca-bundle.crt` 暫時掛載。唔好關閉 TLS 驗證。

**以下步驟會推送容器同改雲端設定，只限獲批後。** 填好 `MODEL`、`OPENAI_PROJECT_ID`、`SECRET_VERSION` 同 `UI_ORIGIN`，以下先用隔離試行網址。`UI_ORIGIN` 只接受一個明確 HTTPS 來源，唔加尾斜線同路徑。用專用 Cloud Run 服務，瀏覽器要可發 CORS 預檢同登入，所以入口允許未經 Google IAM 驗證嘅 HTTP 呼叫。每次批改仍要通過學習服務驗證同配額。若組織唔准公開入口，先解決合規入口問題，唔好降低驗證要求。

```sh
export MODEL='replace-with-approved-structured-text-model'
export OPENAI_PROJECT_ID='replace-with-learning-project'
export SECRET_VERSION='replace-with-version-number'
export UI_ORIGIN='https://replace-with-approved-staging-origin.invalid'
docker push "$IMAGE"
gcloud run deploy "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --image="$IMAGE" --service-account="$SA" --allow-unauthenticated \
  --min-instances=0 --max-instances=2 --concurrency=8 --timeout=45 --port=8080 \
  --set-secrets="OPENAI_API_KEY=$SECRET:$SECRET_VERSION" \
  --set-env-vars="COACH_MODE=live,COACH_ENABLE_LIVE=yes,COACH_ORIGIN=$UI_ORIGIN,COACH_PROJECT=$PROJECT,COACH_DATABASE=$DATABASE,OPENAI_MODEL=$MODEL,OPENAI_PROJECT_ID=$OPENAI_PROJECT_ID,COACH_DAILY=3,COACH_TOTAL_DAILY=3"
export BACKEND=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format='value(status.url)')
curl --fail --silent --show-error "$BACKEND/healthz"
```

容器以非 root 身份運行，聽 Cloud Run 注入嘅 `PORT`。Cloud Run 喺入口終止 TLS，容器只喺有 `K_SERVICE` 嘅受管理入口信任轉發協議。唔好將該信任方式複製到直接對外開放嘅自管主機。健康檢查顯示 `live` 代表程式已載入，唔代表付費開關已開或模型權限已驗證。此時 Firestore 仍然停用。

## 4　學習碼管理

喺有權限嘅 POSIX 操作員電腦、`server/` 目錄執行。每人一個獨立碼。先以試行專用碼測試，正式學員另發新碼。下面用 `PRIVATE_DIR` 代表已加密、只有操作員可讀、唔喺 Git 工作樹內嘅目錄。

```sh
umask 077
export PRIVATE_DIR="$HOME/.hiyori-learning"
mkdir -p -m 700 "$PRIVATE_DIR"
python -m coach.admin issue --out "$PRIVATE_DIR/pilot.secret"
```

每個碼用 32 個隨機 bytes。指令只建立權限 0600 嘅新檔，唔覆寫、唔回印。使用獲批准嘅密碼管理器分開保管同交付，唔放入 WhatsApp 連結。妥善保留撤銷所需嘅私密副本。發碼結果未能確認時，用原本檔案先撤銷，再用另一個新檔名發碼。

```sh
python -m coach.admin revoke --file "$PRIVATE_DIR/pilot.secret"
```

上面嘅撤銷指令喺試行結束或遺失裝置時用。伺服器刪除驗證紀錄，之後用舊碼同舊 token 嘅請求都會被拒。如果碼同操作員副本都遺失，先全局停用，再由獲授權管理員檢查及撤銷受影響嘅 `codes` 紀錄。重新發碼會建立新匿名身份，唔應用嚟繞過每日限額。

## 5　獲准後先做三筆合成小試

1. 喺已批准嘅隔離 HTTPS 前端建置，將 `HIYORI_COACH_MODE=live` 同 `HIYORI_COACH_ORIGIN="$BACKEND"` 只用於該次建置。確認網址同 `COACH_ORIGIN` 相符。先核實跨來源預檢、錯誤來源被拒、無效學習憑證被拒。無需送答案。檢查控制台同請求 URL 冇任何秘密。
2. 確認測試庫無舊用量、唯一試行碼、兩個每日上限都係 3。核實模型單價、輸出上限同已批預算。收到明確付費授權後，由操作員喺 `server/` 執行 `python -m coach.admin enable`，再用試行碼登入。每題只提交一次。唔好測試真實客戶或公司資料。
3. 每次前後執行 `python -m coach.admin usage`，用彙總差值記低狀態、輸入輸出 token 同耗時。亦可用 `--date YYYY-MM-DD` 查保留期內嘅香港日期。唔記錄學員原文、完整回覆、金鑰、學習碼、token 或網絡 HAR。以下只係人手驗收表，冇自動執行腳本。

| 題目 | 唯一一次試答 | 人手覆核 |
| --- | --- | --- |
| `phone-aoki-1` | 日本時間の午後四時までにお願いします。 | 維持禮貌，指出香港 16 時即日本 17 時。 |
| `phone-two-0` | 不正が再発しました。 | 糾正武斷結論。未核實批核紀錄，唔可以斷定冇批核或再次有舞弊。 |
| `bridge-49` | 本日中に概要をお送りします。 | g1 達意、g2 漏答，第二項冇引文，追問最終版條件。 |

4. 每次檢查日本職場分寸、繁體廣東話、引文、時區、事實、重試提示同分數無變。對照 OpenAI 項目用量同最新單價，另記雲端成本。報表 `reservations` 係預留次數，`with_token_counts` 只計供應商有回傳用量嘅請求。逾時或 `reserved` 可能已收費。遇到錯判、逾時、權限或用量異常就停，唔好為補測而再交。
5. 隨即執行 `python -m coach.admin disable` 同撤銷試行碼。三次結果只足以檢查接駁，唔代表全部語言質素已驗證。試行同正式用獨立資料庫、憑證同用量。

## 6　另行批准先連 GitHub Pages

- 正式服務重做隔離設定，確認 `COACH_ORIGIN=https://heymian-dotcom.github.io`，**唔加 `/hiyori`**。同源仲可能有其他網站。Origin 唔能夠當學員身份，必須保留學習碼同短效登入。
- 正式試用建議 `COACH_DAILY=20`、`COACH_TOTAL_DAILY=40`，滑動分鐘限制個人 4、全體 10、登入 12，`COACH_SESSION_SECONDS=1800`。先保持 `config/coach.enabled` 為 false。為兩位學員分開執行 `issue` 並安全交付。
- 喺乾淨工作副本確認 `BACKEND` 只係正式 Cloud Run HTTPS origin，唔含路徑、參數、憑證或尾斜線。前端唔好設定任何 OpenAI 金鑰。只將以下公開設定加喺該次建置。

```sh
npm ci
npm test
HIYORI_COACH_MODE=live HIYORI_COACH_ORIGIN="$BACKEND" npm run build
```

- 檢查 `docs/` 同 `Hiyori.html`，核對前後端教材版本、手機畫面同舊連結。獲批發布後只將 `docs/` 內容連同 `.nojekyll` 按原流程同步去 `gh-pages` 根目錄。唔發布伺服器、操作員檔案或測試。保留原網域、`/hiyori/`、fragment 同 `hiyori-v1`，唔要求清除瀏覽器資料。
- 核對 `#play`、`#play/Amanda`、`#play/Iris`、`#play/N1`、`#cases/phone`、`#call/aoki` 同 `#courses/bridge/49`。正式啟用獲確認後先由操作員打開共用開關，並監察用量。

## 7　立即停用同還原

1. 由操作員喺 `server/` 核對項目同資料庫，執行 `python -m coach.admin disable`。所有實例之後預留時都會拒絕。已經送出嘅請求可能仍會完成。若憑證外洩，撤銷相關學習碼或供應商金鑰，停止受影響版本並核對帳單。
2. 後端可獨立切換到 `COACH_MODE=off` 同 `COACH_ENABLE_LIVE=no`，將流量全數導向關閉版。若資料庫不可用，服務預設拒絕付費請求，仍應停用相關 revision 同公開入口。單靠限制實例數唔能夠代替停用。
3. 前端可獨立用 `HIYORI_COACH_MODE=off npm run build` 還原無教練版。亦可重新發布步驟 1 保存嘅靜態成品。遇到版本不一致，先關教練再換成套前後端。維持原網址同存檔鍵，唔用重設進度或清除網站資料做修復。
4. 驗證網絡面板冇教練、驗證或健康請求，再檢查未完成電話、兩人資料、收藏、N1、示範音檔同每日獎勵。核對 TTL、用量同權限，保留最少嘅匿名驗收結果。
