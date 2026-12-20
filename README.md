# 日本語日和 · 海外監査ファイル

[用手機開始](https://heymian-dotcom.github.io/hiyori/#play)　·　[Amanda 入口](https://heymian-dotcom.github.io/hiyori/#play/Amanda)　·　[Iris 入口](https://heymian-dotcom.github.io/hiyori/#play/Iris)

[N1 共用入口](https://heymian-dotcom.github.io/hiyori/#play/N1)　·　[Amanda 直入 N1](https://heymian-dotcom.github.io/hiyori/#play/Amanda/N1)　·　[Iris 直入 N1](https://heymian-dotcom.github.io/hiyori/#play/Iris/N1)

[![日本語日和 · 海外監査ファイル](public/hiyori-apac.jpg)](https://heymian-dotcom.github.io/hiyori/#play)

每日揀一個工作情境，先聽對方講，再試吓用日文回應。用手機 Safari 或 Chrome 打開就玩得，唔使登入。介面、題目同解說用日文，撳「中文 ＋」先會見到廣東話提示。

## V2.0　可選文字教練

呢個開發分支已經加入 25 句電話對白同 6 場協調提案嘅文字教練。**公開連結仍然係原有靜態版。** 想試本機示範，準備 Node.js 22.12 或以上，同埋 Python 3.12 連 pip 或 uv，喺專案根目錄執行以下一行。

```sh
npm ci && npm run coach:mock
```

開 [本機青木先生電話](http://127.0.0.1:5173/#call/aoki) 或 [本機第 49 課](http://127.0.0.1:5173/#courses/bridge/49)。見到「デモ」先係示範版。示範只對照固定例句，唔需要 API Key，唔會連接模型。原有課程、自評、分支同 XP 照常。正式連線另外要有學習服務同獨立學習碼。

[逐步試玩同日文例句](planning/ai-coach/V2.md)　·　[測試結果](planning/ai-coach/VERIFICATION.md)　·　[技術說明](server/README.md)　·　[正式部署同還原](server/DEPLOY.md)

## 第一次玩

1. 喺共用入口揀自己個名。想直接轉發俾同事，可以複製上面條連結，或者撳遊戲右上角嘅頭像，再撳「共有リンクをコピー」。
2. 建議先玩「物流」第一話。撳「会話を聞く」聽神田社長講咩，聽唔清可以用 0.75 倍速或者開「字幕」。撳右上角「資料」可以睇紀錄，同埋聽「この話のことば」入面三個重點詞嘅讀音。
3. 聽得明就揀一句合適嘅回應。答錯時撳「反応を聞く」聽對方點追問，再撳「言い直す」。最後一關將句子按示範次序砌返出嚟。
4. 「練習」會先俾你揀答案再講。「実戦」要先聽日文，未見回應選項之前就試吓自己開口。可以錄低最多 30 秒同示範比較，再揀「言えた」或者「要復習」。唔方便開咪都可以繼續。

## N1 編 · 本社への提言

「結論は急ぐまい」係叫你唔好急住落結論，份初步報告又使唔使等？[第一話](https://heymian-dotcom.github.io/hiyori/#cases/n1/67) 要聽清楚社長同董事各自嘅要求，仲要讀埋社長嘅補充指示，先揀得啱點覆日本總部。

- **即刻試玩**　[共用連結](https://heymian-dotcom.github.io/hiyori/#play/N1) 揀名後就入 N1，唔使先過 N2，亦唔會改學員本身嘅程度。想以 N1 做每日建議起點，撳右上角頭像，喺「レベル」揀 N1。兩位學員可以各自設定。
- **12 話職場任務**　每課約 10 分鐘。聽 3 段對話、選擇回應、試講、閱讀 1 份工作文件，再砌返一句完整答覆。實戰模式先講後揀，聽力唔會預先顯示字幕。
- **短練習**　N1 首頁「ミニ練習」可以單獨玩「文書読解」每輪 3 題，或者「語彙・文法」每輪 5 題。每課另有指定文件同 3 道四選一用字題。全套共 12 份文件、36 道語彙文法題。撳「例文を聞く」聽答案點讀。揀錯時先睇點解，再試多次。
- **重溫**　[只睇 N1 嘅 36 組對話](https://heymian-dotcom.github.io/hiyori/#library/N1)。對話、讀解同用字各自計重溫時間，答錯讀解唔會影響已答啱嘅對話。單獨做短練習唔會當成全課通關。

## 故事同練習

你喺虛構嘅「ひよりAPACホールディングス」做內審，連繫日本總部同亞太區多間全資子公司。區域控股公司亦負責經營企劃同部分 IT 支援。所有公司、人物、事件、數字同單據都係日語練習用嘅虛構內容。[人物同組織](https://heymian-dotcom.github.io/hiyori/#cases/people)　·　[系列設定](STORY.md)

| 入口 | 內容 |
| --- | --- |
| [物流篇 · 7 話](https://heymian-dotcom.github.io/hiyori/#cases/port) | 物流子公司過去曾經發生賄賂事件。練習追文件、核實批核紀錄、分析營業利潤率，同埋協調有分歧嘅兩位高層。 |
| [探病特別篇 · 2 話](https://heymian-dotcom.github.io/hiyori/#cases/visit) | 2 號董事手術後婉拒探病。幫黑澤部長理解「お気持ちだけで」，再安排公事由代理人處理。 |
| [越南印刷廠 · 3 話](https://heymian-dotcom.github.io/hiyori/#cases/press) | 佐伯社長一被問起就話「忘れたなあ」。試吓接住佢講，再用工作單、退料單同日期追問。 |
| [N1 本社への提言 · 12 話](https://heymian-dotcom.github.io/hiyori/#cases/n1) | 分辨婉轉反對同保留意見、解釋運費同匯率差異、核對 IT 權限、處理兩位高層嘅分歧。 |
| [電話練習 · 5 人](https://heymian-dotcom.github.io/hiyori/#cases/phone) | 每通三個回合，聽完直接講。對照示範、自評後，對方會接住講或者換個方式再問，每通都有兩個結局。 |
| [役員會議同閒聊](https://heymian-dotcom.github.io/hiyori/#courses/holding) | 保留三位高層、六段閒聊同六場會議。[二人をつなぐ一言](https://heymian-dotcom.github.io/hiyori/#courses/bridge) 可以單獨練口講協調方案。 |
| [ワスレタ先輩](https://heymian-dotcom.github.io/hiyori/#courses/senpai) | 12 課使役、受身、使役受身同閒聊，另有六題聽力賽同動詞對照表。 |
| [フレーズ帳](https://heymian-dotcom.github.io/hiyori/#library) | 按程度篩選，搜尋日文、廣東話、人物或重點詞。撳書籤收藏，亦可以單獨重溫海外監査嘅 72 組對話。 |

合共 78 課、186 組課堂對話，當中 72 課係職場主線，6 課係旅遊選修。電話練習另計。N4、N3、N2、N1 係建議難度，內容屬原創職場練習，唔提供 JLPT 官方試題或合格預測。撳頭像可以調整起點同平時語速。錄音由自己評估，唔會自動判斷發音或內容。

## 每日獎勵

- 完成一課有 30 XP，迷你練習有 10 XP。達到每日 30 XP，返首頁撳寶箱再領 10 XP。每 100 XP 升一級。連續日數以裝置本地日期計。
- 海外監査原有 12 話每話有 7 道計分題，N1 每話有 8 道，另有 3 次口講自評。通關得一星，首次作答有 5 題正確（N1 為 6 題）得兩星，全中兼三次都「言えた」得三星。答錯、使用拼句示範或者開「中文ヒント（復習扱い）」都會將該題列作重溫。重玩保留最高紀錄。
- 每粒新星有 5 XP。原有故事同 N1 每日各有一個日替挑戰，取得兩星或以上當日各可額外領 15 XP 一次。首次實戰三星有金牌同 10 XP。每篇全通關有專屬徽章同 20 XP。原有 12 面金牌解鎖柴犬偵探章。[打開監査手帳](https://heymian-dotcom.github.io/hiyori/#cases/notes)
- N1 四款徽章分別獎勵完成 12 話、12 份文件各有一次唔用提示就一答正確、累積 7 日日替獎勵，同埋集齊 12 面 N1 實戰金牌。
- 每位電話角色每日首次完成有 10 XP。每通都可以重玩，五人都試過三次「言えた」就有「電話の達人」徽章。
- 役員會議保留獨立日替獎勵、星星、印章、金牌同會後留言。各場口講協調練習每日首次完成兩項自評有 10 XP。
- 答錯嘅句子會即時排入「要復習」。答啱之後相隔 1、3、7、14 日重溫，迷你練習會優先揀到期嘅對話。

## 儲存同私隱

網站透過 GitHub Pages 公開分享。收到連結嘅人都會見到兩個學員名。個人入口只係幫你揀返本機檔案，冇登入或身分驗證。轉發網址唔會傳送你嘅分數或錄音。

- 學習紀錄、收藏、未完成嘅回合同 XP 都按學員分開儲存喺瀏覽器 localStorage。用返同一部手機、同一個瀏覽器同網址先可以繼續。清除網站資料、無痕模式或者換瀏覽器可能會失去進度。兩份檔案喺同一瀏覽器可以互相切換。
- 錄音只喺當前步驟暫存。轉到下一題或離開練習就會釋放，唔會上載。支援錄音嘅瀏覽器會喺你撳「録音する」時先要求咪高峰權限。模擬電話唔會真係打出去。
- 教材對話同角色反應預先寫好，音檔隨網站提供。預設遊戲唔需要 API、金鑰、後端或外部語音服務。
- V2.0 連線版只有你登入學習服務、核對同主動提交後，先會將今次文字答案同今題虛構資料交畀 OpenAI。唔好輸入真實客戶、合約或公司機密。唔會將回答、回饋或登入憑證寫入遊戲進度。唔登入亦可以玩。
- 建置時會另行產生單檔版 Hiyori.html，內含字體、插圖、封面同音檔。適合下載後喺電腦 Chrome 或 Edge 使用。手機檔案預覽可能限制 JavaScript、錄音同儲存，建議優先用上面嘅 HTTPS 入口。

## 開發同發布

使用 Node.js 22.12 或更新版本。

```sh
npm ci
npm run dev
npm test
npm run build
```

現行公開版源碼同靜態建置結果位於 main 分支。V2.0 開發分支保留相同網址同建置流程。GitHub Pages 由 gh-pages 分支嘅根目錄發布，每次更新將驗證過嘅 docs/ 內容連同 .nojekyll 同步到該分支。舊版 #courses/bank 連結仍然可以開啟新版役員會議。課堂編號、收藏同儲存識別碼 hiyori-v1 沿用舊版。

- src/course.js、src/japanese.js、src/holding.js 同 src/senpai.js 負責原有課堂、人物同日文介面。
- src/cases.js、src/words.js 同 src/calls.js 包含新劇情、重點詞同電話分支。src/field.js 同 src/study.js 處理評分、獎勵同重溫。
- src/advanced.js 同 src/usage.js 包含 N1 課號 67 至 78 嘅對話、工作文件同語境題。src/reading.jsx 負責兩種短練習同重溫。
- src/world.jsx、src/caseplay.jsx 同 src/phone.jsx 負責故事選單、練習同模擬電話。
- public/voice/ 嘅新課堂音檔依次用課號、回合編號同聲音類別命名。q 係提問，a 係示範回應，r 係回應後嘅對白，w 同 x 係兩種答錯後嘅追問，v 係重點詞，g 係語彙文法例句。電話檔名以 phone- 開頭。
- public/rounded.woff2 係 Noto Sans JP 字體子集。加入新漢字後應該檢查字體覆蓋。

## 素材

- 日文音訊由 [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/term/) 合成，個別語調可能同真人有出入。音声の再利用・再許諾には音声ライブラリの利用規約およびVOICEVOX音声モデル利用規約の許諾内容第3項・第4項を遵守してください。詳見 [NOTICE](public/NOTICE.txt)。
- Noto Sans JP 字體採用 SIL Open Font License 1.1，見 [OFL](public/OFL.txt)。日文對話優先用裝置字體。
- 圖像係為程式生成嘅原創插圖，介面圖示採用 Lucide。
