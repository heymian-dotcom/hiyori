import { plain, kana, cities, index } from './content.js'
import tokyo from './data/tokyo-latin.js'
import osaka from './data/osaka-latin.js'
import pocket from './data/pocket-latin.js'
import school from './school/latin.js'
export const latin = { ...tokyo, ...osaka, ...pocket, ...school }

// Cantonese and common spellings on railway signs/maps. Printed Japanese and
// recordings keep their own readings, especially 日本橋 in the two cities.
const places = {
  t01: '羽田機場 HND Haneda Airport 品川 京急',
  t02: '東京站 Tokyo Station Marunouchi 紅磚 丸之內',
  t03: '淺草 Asakusa Sensoji Kaminarimon 淺草寺 影相',
  t04: '上野 Ueno 拉麵 食券 ramen',
  t05: '新宿 Shinjuku 酒店 住宿 hotel check-in',
  t06: '澀谷 涉谷 Shibuya Hachiko 八公 約人',
  t07: '原宿 Harajuku 竹下通 試身 尺碼',
  t08: '押上 Oshiage 東京晴空塔 Skytree 門票',
  t09: '築地 Tsukiji 魚市場 街市',
  t10: '秋葉原 Akihabara 失物 雨傘 遮',
  t11: '明治神宮 Meiji Jingu 神社 相片 影相',
  t12: '新宿御苑 Shinjuku Gyoen 賞櫻 櫻花',
  t13: '銀座 Ginza 手信 禮物 包裝',
  t14: '台場 Odaiba 水上巴士 船 改期',
  t15: '吉祥寺 Kichijoji 咖啡店 等位',
  t16: '六本木 Roppongi 美術館 再入場',
  t17: '神田 Kanda 食物敏感 過敏 食物過敏 蝦 蕎麥麵 allergy',
  t18: '高尾山 Takao 登山 纜車 吊椅',
  t19: '豐洲 Toyosu 市場 吞拿魚 拍賣',
  t20: '品川 Shinagawa 新幹線 改票 趕唔切',
  t21: '歌舞伎座 Kabukiza 戲劇 睇戲',
  t22: '丸之內 Marunouchi 酒店 住宿 禁煙房 hotel',
  t23: '兩國 Ryogoku 睇相撲 sumo',
  t24: '清澄白河 Kiyosumi Shirakawa 咖啡豆 coffee',
  t25: '成田機場 Narita Airport NRT 航班取消 飛機 改機',
  o01: '關西機場 Kansai Airport KIX 南海 難波 Namba',
  o02: '道頓堀 Dotonbori 章魚燒 章魚小丸子 Takoyaki',
  o03: '大阪城 Osaka Castle 天守閣',
  o04: '心齋橋 Shinsaibashi 購物 買嘢 付款 簽卡',
  o05: '梅田 Umeda 咖啡店 coffee',
  o06: '黑門市場 Kuromon 魚市場 海鮮',
  o07: '天王寺 Tennoji 動物園 休息',
  o08: '新世界 Shinsekai 通天閣 串炸 炸串',
  o09: '海遊館 Kaiyukan 水族館 鯨鯊 aquarium',
  o10: '難波 Namba 儲物櫃 寄存行李 locker',
  o11: '新大阪 Shin-Osaka 新幹線 特大行李 shinkansen',
  o12: '中之島 Nakanoshima 美術館 語音導賞',
  o13: '鶴橋 Tsuruhashi 燒肉 牛肉 走醬',
  o14: '住吉大社 Sumiyoshi Taisha 無障礙 樓梯',
  o15: '天保山 Tempozan 摩天輪 排隊',
  o16: '大阪港 Osakako 船飛 退款 退票',
  o17: '日本橋 Nipponbashi 電器街 二手相機 保養',
  o18: '北新地 Kitashinchi 埋單 各自俾 分開俾 AA制',
  o19: '大阪站 Osaka Station 轉車 延誤 尾班車',
  o20: '萬博紀念公園 Expo Park Banpaku 雨天 演出',
  o21: '道頓堀川 Dotonbori 坐船 遊船 遲到',
  o22: '千日前 Sennichimae 道具屋筋 廚具 廚刀',
  o23: '北濱 Kitahama 露台 餐廳 訂位',
  o24: '堺 Sakai 茶道 體驗 膝頭',
  o25: '關西機場 Kansai Airport KIX 行李 寄失 行李遺失 行李延誤 行李箱 喼',
}
const byTag = {
  遊園地: '主題樂園 遊樂場 環球影城 USJ 迪士尼 Disney 樂園',
  買い物: '購物 買嘢 shopping',
  旅先: '旅行',
  交通: '搭車 交通',
  親子: '小朋友 家庭 帶小孩',
  会話: '溝通 基本 日常',
  助けて: '緊急 求助 救命 emergency',
  食事: '食飯 點餐 落單 餐廳',
}
const extra = {
  p002v: '119 救傷車 叫救護車 ambulance',
  p003v: '110 報警 警察 police',
  p004v: '護照 特區護照 passport',
  p005v: '藥房 藥店 買藥',
  p011v: '廁所 洗手間 toilet restroom',
  p015v: '的士 taxi 計程車',
  p017v: '𨋢 升降機 電梯 無障礙',
  p018v: '交通卡 IC卡 Suica ICOCA 西瓜卡',
  p021v: '食物過敏 敏感 allergy',
  p022v: '素食 素湯 湯底',
  p023v: '埋單 結帳',
  p025v: '酒店 寄存 行李 酒店入住 hotel check-in',
  p026v: '酒店 訂位 預約 hotel',
  p027v: '酒店房 房卡 hotel',
  p030v: '退稅 免稅 tax free',
  p031v: '東京迪士尼 Disney 舞濱站 Maihama',
  p032v: '大阪環球影城 USJ Universal Studios Japan 環球城',
  p034v: '增值 充值 交通卡 Suica ICOCA',
  p036v: '的士 taxi 計程車',
  p058v: '119 救傷車 叫救護車 ambulance',
  p059v: 'WiFi 網絡 上網',
  p060v: '酒店 離開 寄存 行李 hotel checkout',
}
// Preserve the distinction between は and ぱ while folding Latin diacritics.
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (x) => String.fromCharCode(x.charCodeAt(0) - 96))
    .replace(/[āīūēō]/g, (c) => 'aiueo'['āīūēō'.indexOf(c)])
    .replace(/[、。！？,./?!'’·・-]/g, '')
export const queryWords = (q) => normalize(q).split(/\s+/).filter(Boolean)
const includes = (text, words) => {
  if (!words.length) return true
  const v = normalize(text.filter(Boolean).join(' | ')).replaceAll(' ', '')
  return words.every((w) => v.includes(w))
}
const place = (s) => [
  places[s.id],
  cities[s.city],
  s.city,
  plain(s.location),
  kana(s.location),
  latin[s.id + 'p'],
  s.title,
  s.level,
]
const text = (t) => [plain(t.jp), kana(t.jp), latin[t.key], t.zh]
export const sceneMatch = (s, words) =>
  includes([...place(s), s.goal, ...s.lines.flatMap(text), ...s.words.flatMap(text)], words)
export const phraseMatch = (t, words) =>
  includes(
    [...text(t), extra[t.key], byTag[t.tag], t.tag, ...(t.scene ? place(index[t.scene]) : [])],
    words,
  )
export function role(t) {
  if (!t.scene) return t.tag
  const s = index[t.scene]
  if (t.key === s.keepsake.key) return '豆知識'
  if (s.words.some((w) => w.key === t.key)) return 'ことば'
  return s.lines.findIndex((l) => l.key === t.key) % 2 ? 'あなた' : s.host
}
