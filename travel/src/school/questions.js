import { cards, byUnit, grammar, words, norm, passagesByMode, syntax, usages } from './course.js'
import { levels, plain, kana } from '../data/parse.js'
import { orders, sweets } from './cafe.js'
import { isNoteMode, noteReading } from './notebook.js'
import { attributes } from './inn.js'

export const series = ['first', 'second', 'voices', 'texts']
export const arcade = [
  'theater',
  'karuta',
  'puzzle',
  'dictation',
  'boss',
  'cafe',
  'duel',
  'dojo',
  'detective',
]
export const modes = {
  line: '場面の返事',
  word: '意味',
  reverse: '日本語',
  yomi: '読み方',
  hear: '音と意味',
  spell: '書き取り',
  recite: '例文暗記',
  card: '暗記カード',
  gap: '文法',
  talk: '会話',
  tiles: '文のパズル',
  read: '読解',
  listen: '聴解',
  mine: 'マイカード',
  context: '文脈・語彙',
  star: '文の組み立て',
  order: '注文を聞く',
  mineWrite: 'マイ単語の読み',
  verb: '動詞の変身',
  clue: '聞き込み',
}
export function modeList(key) {
  const c = cards[key]
  if (!c) return []
  if (c.arc) return ['line', 'talk']
  if (c.prop !== undefined) return ['clue']
  if (c.word) return ['verb']
  if (c.tray) return ['order']
  if (c.example)
    return [
      'word',
      'reverse',
      'hear',
      'spell',
      'recite',
      'card',
      ...(c.text !== c.reading ? ['yomi'] : []),
      ...(usages[key] ? ['context'] : []),
    ]
  if (c.chunks) return ['gap', 'talk', 'tiles', ...(syntax[key] ? ['star'] : [])]
  return [key.endsWith('l') ? 'listen' : 'read']
}
export const examModes = ['moji', 'bun', 'read', 'listen']
export const examNames = {
  quick: 'ミニ模試',
  mock: '総合模試',
  moji: '文字・語彙',
  bun: '文法',
  read: '読解',
  listen: '聴解',
}
// A short, original practice format, never an official scaled JLPT score.
export const form = {
  quick: [4, 2, 2, 2],
  mock: [10, 7, 4, 4],
  moji: [10, 0, 0, 0],
  bun: [0, 8, 0, 0],
  read: [0, 0, 5, 0],
  listen: [0, 0, 0, 5],
}
export const examMinutes = { quick: 10, mock: 25, moji: 5, bun: 6, read: 10, listen: 8 }
export const unitTracks = { first: '単語 A', second: '単語 B', voices: '会話と文法', texts: '読解と聴解' }
export const activities = {
  ...unitTracks,
  theater: 'しば劇場',
  focus: '弱点対策',
  dojo: '動詞道場',
  detective: 'しば探偵',
  cafe: 'おやつ屋さん',
  duel: 'みんなの十問',
  usage: '文脈・語彙',
  syntax: '★ 文の組み立て',
  today: '今日の冒険',
  review: 'おさらい',
  wrong: 'ミスの特訓',
  favorite: 'お気に入り',
  notes: 'マイカード',
  boss: '門番バトル',
  karuta: '音かるた',
  puzzle: '文のパズル',
  dictation: 'かな道場',
  echo: 'なりきり会話',
  flash: '単語トレ',
  write: '読み方',
  speak: '例文暗記',
  sentence: '文法ドリル',
  listen: '聴解ラボ',
  read: '読解ラボ',
}
export const prices = [0, 10, 18, 25, 35, 45, 55, 70, 90, 120, 175, 250]
export const outfits = [
  '通学びより',
  '本の虫',
  '名コック',
  '桜の晴れ着',
  'お祭り',
  '雨のさんぽ',
  '船長',
  'しのび',
  '名探偵',
  '宇宙飛行士',
  '卒業生',
  'ことばの王',
]
export const district = ['学びの坂', '暮らし通り', 'ひなた商店街', '海風公園', '星見神社']
export const guardian = ['いたずらタヌキ', '招き猫のミケ', '白ぎつねのユキ', '青龍のソラ', '星の守り神']
export const bossIcon = [12, 13, 14, 15, 11]
export function sample(arr, n = arr.length, random = Math.random) {
  const out = arr.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out.slice(0, n)
}
// The seed is part of a question's save so refresh/resume cannot reshuffle any options.
function roller(seed) {
  let x = seed
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 4294967296
  }
}
export const task = (mode, id) => ({ id, mode, seed: Math.floor(Math.random() * 4294967296) })
export const validStep = (t, notes = []) =>
  !!t &&
  typeof t.id === 'string' &&
  typeof t.mode === 'string' &&
  Number.isInteger(t.seed) &&
  t.seed >= 0 &&
  t.seed < 4294967296 &&
  (isNoteMode(t.mode)
    ? notes.some((n) => n.id === t.id && (t.mode === 'mine' || noteReading(n)))
    : Object.hasOwn(cards, t.id) && modeList(t.id).includes(t.mode))
export const hintModes = ['hear', 'listen', 'spell', 'order', 'mineWrite', 'verb', 'clue']
export const canPick = (mode) =>
  ['line', 'word', 'reverse', 'yomi', 'hear', 'listen', 'gap', 'context', 'star', 'read', 'clue'].includes(
    mode,
  )
const flips = [
  'かが',
  'きぎ',
  'くぐ',
  'けげ',
  'こご',
  'さざ',
  'しじ',
  'すず',
  'せぜ',
  'そぞ',
  'ただ',
  'ちじ',
  'つず',
  'てで',
  'とど',
  'はば',
  'ひび',
  'ふぶ',
  'へべ',
  'ほぼ',
  'ぱば',
  'ぴび',
  'ぷぶ',
  'ぺべ',
  'ぽぼ',
  'しち',
  'きけ',
  'こく',
  'うい',
  'ぬむ',
  'にみ',
  'おう',
  'えい',
  'ゃょ',
  'ゅょ',
  'ゃゅ',
]
// Use plausible reading contrasts such as voicing, small っ or a long vowel.
// Wrong strings are only shown as quiz alternatives and are never vocalized.
const alsoRead = {
  学生: ['がくしょう'],
  本: ['もと'],
  父: ['とう'],
  母: ['かあ'],
  兄: ['けい'],
  弟: ['おとと'],
  夜: ['よ'],
  行く: ['ゆく'],
  魚: ['うお'],
  店: ['たな'],
  木: ['もく'],
  空: ['から', 'あき', 'くう'],
  今日: ['こんにち', 'こんじつ'],
  明日: ['あす', 'みょうにち'],
  昨日: ['さくじつ'],
  体: ['てい', 'たい'],
  頭: ['かしら', 'こうべ', 'とう'],
  目: ['もく'],
  足: ['そく'],
  来る: ['きたる'],
  上手: ['うわて', 'かみて'],
  汚れる: ['けがれる'],
  降る: ['くだる'],
  風: ['ふう'],
  形: ['かた', 'なり'],
  細い: ['こまい'],
  立場: ['たてば'],
  人気: ['ひとけ'],
  執着: ['しゅうじゃく'],
  画期的: ['がっきてき'],
}
const impossible =
  /^[ぁぃぅぇぉゃゅょっんー]|[^きぎしじちぢにひびぴみり][ゃゅょ]|っ[やゆよわんっあいうえおー]|[っ]$/
function readings(c, random) {
  const s = c.reading,
    pool = new Set()
  for (let i = 0; i < s.length; i++) {
    if (i && ['っ', 'う', 'い'].includes(s[i]) && s.length >= 3 && s[i - 1] !== 'っ')
      pool.add(s.slice(0, i) + s.slice(i + 1))
    for (const swap of flips)
      if (swap.includes(s[i])) pool.add(s.slice(0, i) + swap.replace(s[i], '') + s.slice(i + 1))
  }
  const allowed = (v) => v !== s && !impossible.test(v) && !alsoRead[c.text]?.includes(v)
  for (const v of pool) if (!allowed(v)) pool.delete(v)
  const near = words.filter((w) => w.level === c.level && allowed(w.reading) && w.text !== w.reading)
  const others = sample(near, near.length, random).sort(
    (a, b) => Math.abs(a.reading.length - s.length) - Math.abs(b.reading.length - s.length),
  )
  return [...new Set([...sample([...pool], 3, random), ...others.map((x) => x.reading)])].slice(0, 3)
}
export function question(step, notes = []) {
  const { id, mode, seed } = step
  if (isNoteMode(mode)) return { c: notes.find((n) => n.id === id) }
  const c = cards[id],
    random = roller(seed)
  if (mode === 'clue') {
    const choices = sample(attributes[c.prop], 2, random)
    const answer = attributes[c.prop][c.bit]
    return { c, choices, answer, correct: choices.indexOf(answer) }
  }
  if (mode === 'order') {
    const size = ['N5', 'N4'].includes(c.level) ? 4 : 6
    const known = Array.from(new Set([...c.tray, ...c.extras]))
    const all = [
      ...known,
      ...sample(
        sweets.map((_, i) => i).filter((i) => !known.includes(i)),
        size - known.length,
        random,
      ),
    ]
    return { c, menu: sample(all, size, random) }
  }
  if (mode === 'tiles') {
    const order = sample(
      c.chunks.map((_, i) => i),
      c.chunks.length,
      random,
    )
    if (order.every((n, i) => n === i)) order.push(order.shift())
    return { c, order }
  }
  if (['talk', 'recite', 'spell', 'card', 'verb'].includes(mode)) return { c }
  if (mode === 'star') {
    const { before, after, chunks } = syntax[id]
    const pos = 1 + Math.floor(random() * 2)
    const choices = sample(chunks, 4, random)
    const answer = chunks[pos]
    return { c, before, after, chunks, pos, choices, answer, correct: choices.indexOf(answer) }
  }
  if (mode === 'context') {
    const { ask, options, note } = usages[id]
    const choices = sample(options, 4, random)
    return { c, ask, note, choices, answer: options[0], correct: choices.indexOf(options[0]) }
  }
  let source = c.options
  if (c.example) {
    const peers = byUnit[c.unit].words.filter(
      (x) => x.key !== id && x.zh !== c.zh && x.reading !== c.reading,
    )
    const prop = mode === 'reverse' ? 'jp' : 'zh'
    source =
      mode === 'yomi'
        ? [c.reading, ...readings(c, random)]
        : [c[prop], ...sample(peers, 3, random).map((w) => w[prop])]
  }
  const choices = sample(source, 4, random)
  return { c, choices, answer: source[0], correct: choices.indexOf(source[0]) }
}
export const typedCorrect = (c, input) => !!input && norm(kana(c.jp)) === norm(input)
export const ordered = (c, order) =>
  order.length === c.chunks.length && order.map((i) => plain(c.chunks[i])).join('') === plain(c.jp)
export const served = (c, selected) =>
  Array.isArray(selected) &&
  selected.length === c.tray.length &&
  [...selected].sort().every((n, i) => n === [...c.tray].sort()[i])
export const keyOf = (t) => t.id + '.' + t.mode
export const groupOf = (mode) =>
  ['word', 'yomi', 'reverse', 'context'].includes(mode)
    ? 'moji'
    : ['gap', 'star'].includes(mode)
      ? 'bun'
      : mode
export const validExam = (t) => examModes.includes(groupOf(t.mode))
export function randomExam(grade, type) {
  if (!levels.includes(grade) || !Object.hasOwn(form, type)) throw Error('exam')
  const [moji, bun, read, listen] = form[type],
    select = (arr, n) =>
      sample(
        arr.filter((x) => x.level === grade),
        n,
      )
  const seen = new Set()
  const from = (arr, mode, n) =>
    select(
      arr.filter((x) => !seen.has(x.key)),
      n,
    ).map((c) => {
      seen.add(c.key)
      return task(mode, c.key)
    })
  return [
    ...from(
      words.filter((w) => w.text !== w.reading),
      'yomi',
      Math.ceil(moji / 2),
    ),
    ...from(
      words.filter((w) => usages[w.key]),
      'context',
      Math.floor(moji / 2),
    ),
    ...from(grammar, 'gap', bun - Math.ceil(bun / 4)),
    ...from(
      grammar.filter((g) => syntax[g.key]),
      'star',
      Math.ceil(bun / 4),
    ),
    ...from(passagesByMode.read, 'read', read),
    ...from(passagesByMode.listen, 'listen', listen),
  ]
}

export function challengeDay(date) {
  return (
    typeof date === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  )
}
// Identical daily draw for every player, including responses and menu order.
// Only the calendar date and level are needed in the shareable URL.
export function challenge(grade, date) {
  if (!levels.includes(grade) || !challengeDay(date)) throw Error('invalid daily challenge')
  const random = roller(Number(date.replaceAll('-', '')) * 10 + Number(grade[1]))
  const used = new Set()
  const pick = (mode, source, pred = () => true) => {
    const choices = source.filter((c) => c.level === grade && !used.has(c.key) && pred(c))
    const id = choices[Math.floor(random() * choices.length)].key
    used.add(id)
    return { mode, id, seed: Math.floor(random() * 4294967296) }
  }
  return [
    pick('reverse', words),
    pick('yomi', words, (w) => w.reading !== w.text),
    pick('hear', words),
    pick('context', words, (w) => usages[w.key]),
    pick('gap', grammar),
    pick('order', orders),
    pick('tiles', grammar),
    pick('star', grammar, (g) => syntax[g.key]),
    pick('read', passagesByMode.read),
    pick('listen', passagesByMode.listen),
  ]
}
