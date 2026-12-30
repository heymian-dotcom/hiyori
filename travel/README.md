# 旅びより　東京・大阪

[手機即玩](https://heymian-dotcom.github.io/hiyori/travel/)　·　[一頁玩法 PDF](https://heymian-dotcom.github.io/hiyori/travel/guide.pdf)　·　[隨身日語](https://heymian-dotcom.github.io/hiyori/travel/#book)　·　[Google 會員同 AI 交接](ANTIGRAVITY.md)

朋友撳開就可以玩，唔使註冊。公開版冇載入會員 SDK，亦唔會向付費 AI 或公司服務發送任何請求。工作篇沿用原本網址同存檔。旅遊版只喺「設定 → その他の教材・クレジット」保留工作篇入口。

## 今晚試邊一站？

| 難度 | 東京篇 | 大阪篇 |
| --- | --- | --- |
| N5　講一兩句 | [羽田機場問路](https://heymian-dotcom.github.io/hiyori/travel/#visit/t01)、東京站、淺草、上野、新宿 | [關西機場搭車](https://heymian-dotcom.github.io/hiyori/travel/#visit/o01)、道頓堀、大阪城、心齋橋、梅田 |
| N4　講出偏好 | [澀谷約人](https://heymian-dotcom.github.io/hiyori/travel/#visit/t06)、原宿、押上、築地、秋葉原 | [黑門市場揀食法](https://heymian-dotcom.github.io/hiyori/travel/#visit/o06)、天王寺、新世界、海遊館、難波 |
| N3　跟進細節 | [明治神宮影相禮儀](https://heymian-dotcom.github.io/hiyori/travel/#visit/t11)、新宿御苑、銀座、台場、吉祥寺 | [新大阪預約行李位](https://heymian-dotcom.github.io/hiyori/travel/#visit/o11)、中之島、鶴橋、住吉大社、天保山 |
| N2　釐清條件 | [六本木再入場安排](https://heymian-dotcom.github.io/hiyori/travel/#visit/t16)、神田、高尾山、豐洲、品川 | [大阪港停航退款](https://heymian-dotcom.github.io/hiyori/travel/#visit/o16)、日本橋、北新地、大阪站、萬博紀念公園 |
| N1　聽出言外之意 | [歌舞伎座只睇一幕](https://heymian-dotcom.github.io/hiyori/travel/#visit/t21)、丸之內、兩國、清澄白河、成田機場 | [道頓堀川趕上船](https://heymian-dotcom.github.io/hiyori/travel/#visit/o21)、千日前、北濱、堺、關西機場 |

兩個城市各有五條路線。每條第一站都開放，之後逐站解鎖。N5 至 N1 係學習難度參考。練習中嘅路線、時間、收費、入場同過敏原安排以現場同官方公布為準。成田機場位於千葉縣，喺東京行程用作離境情境。

### 每站約三分鐘

1. 撳「先にことばを見る」預習兩個關鍵詞，隨時可以跳過。「練習」有字幕，「実戦」先開口再揀答案。揀啱先會見到日文示範。
2. 回應、聽力、砌句、口講後，再答一題當地豆知識。答錯可重試。口講自己評分，可以跟讀、錄低重播，亦可以唔開咪。錄音只留喺當前畫面，最長 30 秒。
3. 首次過站有 25 XP，每粒最佳星值 5 XP。首四項第一次全對有三星，兩至三項啱有兩星，完成至少一星。豆知識首次答啱有金星同額外 10 XP，錯咗可以重溫補領。每日第一站加 10 XP。每條路線集齊五個印章有獎章。
4. 去「パスポート → 復習」重溫個別技能。答錯、用作答提示或揀「要復習」會留返今日，答啱會按 1、3、7、14 日間隔排期。同一個到期項目每日首次補啱加 5 XP。

### 旅途中即用

- 「フレーズ帳」可以搵 60 句隨身日語、200 句對話、100 個詞同 50 個豆知識用語。支援繁中、日文、假名、羅馬字同常用地名。試吓「洗手間」、「救護車」、「KIX」、「USJ」或「にっぽんばし」。未解鎖都睇到全部會話。
- 喇叭播日文，烏龜掣慢播，右上角「設定」可調整語速、振假名、羅馬字同廣東話。放大掣可以將日文畀對方睇。另設平假名、片假名同 34 組小測驗。
- 出發前用 Safari 或 Chrome 開旅遊網址，去「設定 → オフライン・離線下載」。約 13 MB，等到見到「已可離線使用」，再開飛行模式試播一句。下載中斷可以續傳。瀏覽器可能清理暫存，換瀏覽器要再下載。
- 遊戲將進度留喺目前瀏覽器。換機、清除網站資料或離開內置瀏覽器前，去「設定 → 旅の記録・備份與還原」下載 JSON。還原會取代當前旅遊記錄。備份冇錄音、對話紀錄或登入資料。按兩次確認先可以清除本機嘅旅遊記錄。

## 開發同測試

訪客版用 Node.js 22.12 或以上嘅 22.x，亦可用 24.12 或以上嘅 24.x。選用會員功能時請用 24.12 或以上嘅 24.x。喺 Git 儲存庫根目錄執行，毋須會員設定就可以建置公開版。

```sh
npm ci
npm run travel:dev
```

正式建置如下。語音測試另需 Python 3 同 FFmpeg。最後兩個指令分別核對本機同公開版檔案，公開網址要等 GitHub Pages 發佈完成先執行。

```sh
npm run travel:test
npm run travel:audio
npm run travel:build
python3 travel/scripts/check-release.py
python3 travel/scripts/check-release.py --live
```

如要一次核對公開版全部檔案，用 `python3 travel/scripts/check-release.py --all`。本機測試用 Python Playwright 同 Chromium、WebKit，會自行開臨時 HTTP 伺服器。

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install playwright
python -m playwright install chromium webkit
python travel/test/phone.py chromium flow train layout mic conflict offline allstations
python travel/test/phone.py webkit flow train layout mic conflict offline allstations
TRAVEL_URL=https://heymian-dotcom.github.io/hiyori/travel/ python travel/test/phone.py chromium launch
TRAVEL_URL=https://heymian-dotcom.github.io/hiyori/travel/ python travel/test/phone.py chromium travelpack
```

`mic` 只用模擬音軌。缺少 MediaRecorder 嘅引擎會驗證免錄音路徑。`offline` 會令本機測試伺服器拒絕連線，用另一個分頁重新載入同播音，再驗證移除教材後進度仍喺度。自動測試唔等於真機實測。

離線更新測試可以用上一個有相同語音嘅 Pages 版本。以下會喺臨時目錄重現大阪 N2 第一題答錯後再升級，檢查直接開關卡網址、重新整理、答錯記錄、選項次序同錄音會唔會受影響。舊版玩家可以先連網重新整理，再喺「設定 → 離線下載 → 檢查更新」更新本機包。

```sh
prior="$(mktemp -d)"
git archive ab835b2 travel | tar -x -C "$prior"
TRAVEL_PREVIOUS_DIST="$prior/travel" python travel/test/phone.py chromium upgrade
TRAVEL_PREVIOUS_DIST="$prior/travel" python travel/test/phone.py webkit upgrade
```

### 改教材

- `src/data/tokyo.js`、`osaka.js` 同 `parse.js` 定義場景、語意、分句、選項、豆知識同讀音。每題資料索引 0 係正解，畫面會打亂選項。唔好重用或更改現有 ID。
- `feedback.js` 按原本選項提供提示。`keepsakes.js` 係額外豆知識語音。`pocket.js` 放隨身句。改動後執行 `node travel/scripts/member-catalog.js --write` 更新會員場景摘要。
- `scripts/narration.py` 以 VOICEVOX Nemo 本機合成，依賴根目錄 `scripts/voice.py` 嘅讀音工具、VOICEVOX Core、Nemo 模型、Open JTalk 字典同 FFmpeg。按腳本開頭設 `VOICEVOX_RUNTIME` 同需要嘅 `VOICEVOX_DICT`。用 `python3 travel/scripts/narration.py tokyo`、`osaka` 或 `pocket` 分組重製。先更新 `scripts/phrasing.txt`，再核對語音清單、朗讀同聽感。原有 101 段假名語音隨版附上。
- `scripts/preview.py` 由原創插畫同 HTML 輸出分享圖片及圖示。`scripts/guide.py` 產生 PDF，需要 Playwright、Chromium、Noto Sans CJK HK 同 Python qrcode 套件，Ghostscript 可以壓細檔案。

### 發佈時保留舊網站

GitHub Pages 使用 `gh-pages` 分支根目錄。工作篇同旅遊篇有獨立建置。發佈旅遊版只複製 `travel/dist/` 去該分支嘅 `travel/`。GitHub Pages 唔需要任何伺服器密鑰。唔好將 `travel/member`、測試目錄、整個原始碼庫或設定檔複製上去。

```sh
git fetch origin gh-pages
publish_dir=$(mktemp -d)
git worktree add --detach "$publish_dir/pages" origin/gh-pages
mkdir -p "$publish_dir/pages/travel"
cp -a travel/dist/. "$publish_dir/pages/travel/"
git -C "$publish_dir/pages" add -- travel
git -C "$publish_dir/pages" diff --cached --shortstat
git -C "$publish_dir/pages" diff --cached --name-only | cut -d/ -f1 | sort -u
```

核對輸出只有 `travel` 後先發佈。保留前一個版本嘅資源檔，令仍開住舊頁面嘅朋友可以完成練習。遇到遠端有新版本就重新同步，避免強制推送。

```sh
git -C "$publish_dir/pages" commit -m "Update travel lessons under /travel only"
git -C "$publish_dir/pages" push origin HEAD:refs/heads/gh-pages
git worktree remove "$publish_dir/pages"
```

日後更新公司版時，記得保留 Pages 上嘅 `travel/` 目錄。若用 rsync 同步公司版，可加 `--exclude=/travel/`，唔好搭配 `--delete-excluded`。兩個網站同屬一個網域，路徑分開並無額外來源隔離。旅遊版 Service Worker 限定喺 `/hiyori/travel/`，唔會控制公司頁面。

## 授權

音聲合成由 VOICEVOX Nemo 提供，詳見 [語音及程式庫授權](public/NOTICE.txt)。字型使用 [Noto Sans JP](public/OFL.txt) 同 [Zen Maru Gothic](public/OFL-ZenMaru.txt)。
