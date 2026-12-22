// The step-by-step courses, lessons 79 onwards. Numbers are permanent: saved
// progress, bookmarks and audio files refer to them.
import u01 from './u01.js'
import u02 from './u02.js'
import u03 from './u03.js'
import u04 from './u04.js'
import u05 from './u05.js'
import u06 from './u06.js'
import u07 from './u07.js'
import u08 from './u08.js'
import u09 from './u09.js'
import u10 from './u10.js'
import u11 from './u11.js'
import u12 from './u12.js'
import u13 from './u13.js'
import u14 from './u14.js'
import u15 from './u15.js'
import u16 from './u16.js'

// Shared by the built-in lessons and the ones AI writes for a single learner.
export const asLesson = (source) => ({
  ...source,
  core: true,
  turns: source.turns.map((t, i) => ({
    ...t,
    id: source.number + '-' + i,
    number: source.number,
    topic: source.topic,
    level: source.level,
    role: source.role,
    core: true,
    choicesZh: [t.meaning, ...t.wrong],
  })),
})
export const core = [u01, u02, u03, u04, u05, u06, u07, u08, u09, u10, u11, u12, u13, u14, u15, u16]
  .flat()
  .map(asLesson)
export const units = [
  ['N5', 'はじめの一歩', '打招呼、名、數字', 79, 81],
  ['N5', '時間と予定', '幾點、幾號、每日做乜', 82, 84],
  ['N5', '買い物と注文', '問價、買嘢、嗌嘢飲', 85, 87],
  ['N5', '場所と移動', '喺邊度、有邊個、點去', 88, 90],
  ['N5', '好みと感想', '鍾意、形容、食評', 91, 93],
  ['N5', '誘う・頼む', '約人、請人幫手、問可唔可以', 94, 96],
  ['N5', '昨日と今', '過去、而家、唔舒服', 97, 99],
  ['N5', '気持ちと順番', '想做、比較、先後次序', 100, 102],
  ['N4', 'できること', '識得、試過、人哋幫手', 103, 105],
  ['N4', '予定と予想', '打算、覺得、睇落好似', 106, 108],
  ['N4', 'もしも', '如果、一撳就', 109, 111],
  ['N4', '約束とアドバイス', '一定要、最好、預先準備', 112, 114],
  ['N4', '理由と失敗', '因為、可惜、一路一路', 115, 117],
  ['N4', '変化と様子', '變得、易用、好似', 118, 120],
  ['N4', '敬語デビュー', '店員敬語、幫人做嘢', 121, 122],
  ['N3', '決まりごとと相談', '決定、應該、投訴、規則', 123, 126],
  ['N3', '伝える力', '數字變化、教人、推辭、病徵', 127, 130],
  ['N3', '信頼される話し方', '租屋、電郵、報告、新聞', 131, 134],
  ['N2', '言いにくいことを伝える', '風險、答問、加價、討論', 135, 138],
  ['N2', '場をまとめる', '補位、道歉、舉報、致辭', 139, 142],
].map(([level, title, titleZh, from, to]) => ({
  level,
  title,
  titleZh,
  lessons: core.filter((l) => l.number >= from && l.number <= to),
}))

// Six small steps around each short exchange, never the same kind twice in a row.
export const coreSteps = [
  [0, 'match'],
  [0, 'listen'],
  [0, 'reply'],
  [0, 'blank'],
  [0, 'speak'],
  [1, 'listen'],
  [1, 'reply'],
  [1, 'order'],
  [1, 'blank'],
  [2, 'listen'],
  [2, 'reply'],
  [2, 'blank'],
  [2, 'speak'],
]
export const stepSize = (t, mode) =>
  mode === 'order' ? t.chunks?.length : mode === 'match' ? (t.id.endsWith('-0') ? 6 : 0) : 3
