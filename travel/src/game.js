import { cities, levels, index, routeList, scenes } from './content.js'
import pocket from './data/pocket.js'
import { kanaIds } from '../../src/kana.js'
import { freshSchool, readSchool } from './school/save.js'
export const skills = ['reply', 'listen', 'build', 'talk', 'bonus']
export const labels = {
  reply: '返事',
  listen: '聞き取り',
  build: '文を作る',
  talk: '話す',
  bonus: '旅の豆知識',
}
export const names = { N5: '入門', N4: '初級', N3: '中級', N2: '上級', N1: '達人' }
export const topics = {
  N5: 'まずはひと言',
  N4: '希望を伝える',
  N3: '会話をつなぐ',
  N2: '条件を聞き取る',
  N1: '行間を読む',
}
export const library = [
  ...pocket,
  ...scenes.flatMap((s) => [...s.lines, ...s.words, s.keepsake].map((t) => ({ ...t, scene: s.id }))),
]
export const cards = Object.fromEntries(library.map((x) => [x.key, x]))
export const keyPrefix = 'tabibiyori-progress-1:'
export const fresh = () => ({
  version: 2,
  school: freshSchool(),
  city: 'tokyo',
  level: 'N5',
  stamps: {},
  saved: [],
  days: {},
  reviews: {},
  runs: {},
  drills: {},
  kana: {},
  prefs: { speed: 1, ruby: true, latin: false, zh: true, hard: false },
})
export const today = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  )
export const plus = (date, n) =>
  new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export function streak(days, date = today()) {
  let count = 0,
    at = days[date] ? date : plus(date, -1)
  while (days[at]) {
    count++
    at = plus(at, -1)
  }
  return count
}
export const xp = (p) => Object.values(p.days).reduce((n, d) => n + d.xp, 0)
export const completed = (p, city, level) => routeList(city, level).filter((s) => p.stamps[s.id]).length
export const unlocked = (p, s) =>
  !!s && (s.station === 1 || !!p.stamps[routeList(s.city, s.level)[s.station - 2].id])
export function nextStop(p) {
  const route = routeList(p.city, p.level)
  return (
    route.find((s) => p.runs[s.id]) ||
    route.find((s) => !p.stamps[s.id]) ||
    route.find((s) => p.stamps[s.id].stars < 3) ||
    route[0]
  )
}
export function nextRoute(p, s) {
  const n = scenes.indexOf(s)
  for (let i = 1; i <= scenes.length; i++) {
    const stop = scenes[(n + i) % scenes.length]
    if (!p.stamps[stop.id] && unlocked(p, stop)) return stop
  }
  return null
}
export function mixed(n, random = Math.random) {
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}
export function start(s, hard = false, only = null, random = Math.random) {
  if (only && !skills.includes(only)) throw Error('mode')
  const tiles = mixed(s.chunks.length, random)
  if (tiles.every((v, i) => v === i)) tiles.push(tiles.shift())
  return {
    id: s.id,
    hard,
    only,
    at: 0,
    scores: [],
    order: { reply: mixed(3, random), listen: mixed(3, random), build: tiles, bonus: mixed(3, random) },
    misses: [],
    input: [],
    show: false,
    hint: false,
    heard: false,
    done: false,
  }
}
export const skill = (r) => r.only || skills[r.at]
export const complete = (r) => r.at === (r.only ? 1 : skills.length)
export function answer(r, action, value) {
  if (complete(r)) return r
  const mode = skill(r)
  if (action === 'next' && r.done)
    return {
      ...r,
      at: r.at + 1,
      misses: [],
      input: [],
      hint: false,
      heard: false,
      show: false,
      done: false,
      scores: [...r.scores, !r.misses.length && !r.hint],
    }
  if (r.done) return r
  if (action === 'show' && r.hard && mode === 'reply') return { ...r, show: true }
  if (action === 'heard' && ['reply', 'listen'].includes(mode) && !r.heard) return { ...r, heard: true }
  if (action === 'hint' && (['build', 'listen'].includes(mode) || (r.hard && mode === 'reply')))
    return { ...r, hint: true }
  if (mode === 'talk' && action === 'talk') return { ...r, done: true, hint: !value }
  if (mode === 'build') {
    if (action === 'add' && r.order.build.includes(value) && !r.input.includes(value))
      return { ...r, input: [...r.input, value] }
    if (action === 'remove') return { ...r, input: r.input.filter((v) => v !== value) }
    if (action === 'reset') return { ...r, input: [] }
    if (action === 'check' && r.input.length === r.order.build.length) {
      const alternate = accepted[r.id]?.includes(r.input.join(''))
      if (alternate || r.input.every((n, i) => n === i)) return { ...r, done: true }
      return { ...r, misses: [1], input: [] }
    }
    return r
  }
  if (
    action === 'choose' &&
    ['reply', 'listen', 'bonus'].includes(mode) &&
    r.order[mode].includes(value) &&
    !r.misses.includes(value)
  ) {
    if (mode === 'reply' && r.hard && !r.show) return r
    if (mode === 'listen' && !r.heard && !r.hint) return r
    if (value === 0) return { ...r, done: true }
    return { ...r, misses: [...r.misses, value] }
  }
  return r
}
// Either order of two independent modifiers is idiomatic in these lines.
const accepted = Object.fromEntries(
  't02 t05 t08 t09 t10 t12 t13 t16 t17 t18 t19 o07 o08 o13 o20 o21'.split(' ').map((id) => [id, ['102']]),
)
export const due = (p, day = today()) =>
  Object.entries(p.reviews)
    .filter(([, v]) => v.due <= day)
    .sort(([, a], [, b]) => a.due.localeCompare(b.due) || a.rank - b.rank)
    .map(([k]) => k.split('.'))
export function schedule(prev, day, correct) {
  if (!correct) return { rank: 0, due: day, last: day }
  if (prev?.due > day) return prev
  const rank = Math.min((prev?.rank || 0) + 1, 4)
  return { rank, due: plus(day, [1, 3, 7, 14][rank - 1]), last: day }
}
export function daily(p, day, kind, n) {
  const d = p.days[day] || { xp: 0, stops: 0, review: 0, kana: 0 }
  const prize = kind === 'stops' && !d.stops ? 10 : 0
  const amount = n + prize
  return { ...p, days: { ...p.days, [day]: { ...d, xp: d.xp + amount, [kind]: d[kind] + 1 } } }
}
export function finish(p, r, day = today()) {
  if (!complete(r) || !unlocked(p, index[r.id])) throw Error('not complete')
  const s = index[r.id],
    reviews = { ...p.reviews },
    runs = { ...p.runs },
    drills = { ...p.drills }
  const prior = p.stamps[s.id]
  if (r.only && (!prior || !skills.includes(r.only) || !reviews[s.id + '.' + r.only]))
    throw Error('no review')
  let n = 0
  const keys = r.only ? [r.only] : skills
  keys.forEach((k, i) => {
    const id = s.id + '.' + k
    delete drills[id]
    if (r.only && r.scores[i] && reviews[id]?.due <= day && reviews[id]?.paid !== day) n += 5
    const before = reviews[id]
    const update = schedule(before, day, r.scores[i])
    const paid = r.only && r.scores[i] && before?.due <= day ? day : before?.paid
    reviews[id] = paid ? { ...update, paid } : update
  })
  const stamps = { ...p.stamps }
  if (!r.only) {
    delete runs[s.id]
    const first = r.scores.slice(0, 4).filter(Boolean).length
    const stars = first === 4 ? 3 : first >= 2 ? 2 : 1
    const bonus = r.scores[4]
    n = (!prior ? 25 : 0) + Math.max(0, stars - (prior?.stars || 0)) * 5 + (bonus && !prior?.bonus ? 10 : 0)
    stamps[s.id] = {
      stars: Math.max(stars, prior?.stars || 0),
      day: prior?.day || day,
      bonus: bonus || !!prior?.bonus,
      hard: !!prior?.hard || r.hard,
    }
  } else if (r.only === 'bonus' && r.scores[0] && prior && !prior.bonus) {
    stamps[s.id] = { ...prior, bonus: true }
    n += 10
  }
  return daily({ ...p, stamps, reviews, runs, drills }, day, r.only ? 'review' : 'stops', n)
}
export function updateRun(p, r) {
  if (r.only) return { ...p, drills: { ...p.drills, [r.id + '.' + r.only]: r } }
  return { ...p, city: index[r.id].city, level: index[r.id].level, runs: { ...p.runs, [r.id]: r } }
}
export const bonusPhrase = (day) =>
  pocket[((Date.parse(day + 'T12:00:00Z') / 86400000) | 0) % pocket.length]
export const validDate = (str) =>
  typeof str === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(str) &&
  Number.isFinite(Date.parse(str)) &&
  plus(str, 0) === str
const dict = (x) => x && typeof x === 'object' && !Array.isArray(x)
const fits = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
const check = (test) => {
  if (!test) throw Error('invalid progress')
}
const bool = (b) => typeof b === 'boolean'
const distinct = (a, max) =>
  Array.isArray(a) && new Set(a).size === a.length && a.every((i) => fits(i, max - 1))
// Only restore gameplay fields. Other keys in an imported JSON file are never persisted.
function checkRun(r, s, only = null) {
  check(
    dict(r) &&
      r.id === s.id &&
      r.only === only &&
      bool(r.hard) &&
      fits(r.at, only ? 0 : 4) &&
      Array.isArray(r.scores) &&
      r.scores.length === r.at &&
      r.scores.every(bool),
  )
  check(
    [r.show, r.hint, r.heard, r.done].every(bool) &&
      distinct(r.misses, 3) &&
      !r.misses.includes(0) &&
      distinct(r.input, s.chunks.length),
  )
  const mode = skill(r)
  check(!r.show || (r.hard && mode === 'reply'))
  check(!r.heard || mode === 'listen' || mode === 'reply')
  check(!r.hint || mode === 'listen' || mode === 'build' || (r.hard && mode === 'reply'))
  if (mode === 'talk') check(!r.done && !r.misses.length)
  if (mode === 'reply' && r.hard && (r.done || r.misses.length)) check(r.show)
  if (mode === 'listen' && (r.done || r.misses.length)) check(r.heard || r.hint)
  if (mode !== 'build') check(!r.input.length)
  else {
    check(r.misses.length === 0 || (r.misses.length === 1 && r.misses[0] === 1))
    if (r.done) check(r.input.length === s.chunks.length && answer({ ...r, done: false }, 'check').done)
  }
  const order = {}
  for (const kind of ['reply', 'listen', 'bonus', 'build']) {
    const length = kind === 'build' ? s.chunks.length : 3
    check(distinct(r.order?.[kind], length) && r.order[kind].length === length)
    order[kind] = r.order[kind]
  }
  const { id, hard, at, scores, misses, input, show, hint, heard, done } = r
  return { id, hard, only, at, scores, order, misses, input, show, hint, heard, done }
}
export function readProgress(data) {
  check(
    dict(data) &&
      [1, 2].includes(data.version) &&
      typeof data.city === 'string' &&
      Object.hasOwn(cities, data.city) &&
      levels.includes(data.level),
  )
  const { prefs, saved } = data
  const drills = data.drills === undefined ? {} : data.drills
  check(
    [data.stamps, data.days, data.reviews, data.runs, drills, data.kana, prefs].every(dict) &&
      Object.keys(data.days).length <= 20000,
  )
  const { speed, zh, latin, ruby, hard } = prefs
  check(
    [zh, latin, ruby, hard].every(bool) &&
      Number.isFinite(speed) &&
      speed >= 0.5 &&
      speed <= 1.5 &&
      Number.isInteger(speed * 20),
  )
  check(
    Array.isArray(saved) &&
      saved.length <= library.length &&
      new Set(saved).size === saved.length &&
      saved.every((k) => typeof k === 'string' && Object.hasOwn(cards, k)),
  )
  const p = {
    ...fresh(),
    school:
      data.version === 1 && data.school === undefined
        ? freshSchool(data.level)
        : readSchool(data.school, validDate, plus),
    city: data.city,
    level: data.level,
    saved,
    prefs: { speed, zh, latin, ruby, hard },
  }
  for (const [id, stamp] of Object.entries(data.stamps)) {
    check(
      Object.hasOwn(index, id) &&
        dict(stamp) &&
        unlocked(data, index[id]) &&
        fits(stamp.stars, 3) &&
        stamp.stars > 0 &&
        validDate(stamp.day) &&
        bool(stamp.bonus) &&
        bool(stamp.hard),
    )
    p.stamps[id] = { day: stamp.day, stars: stamp.stars, bonus: stamp.bonus, hard: stamp.hard }
  }
  for (const [d, record] of Object.entries(data.days)) {
    check(
      validDate(d) &&
        dict(record) &&
        ['xp', 'review', 'stops', 'kana'].every((k) => fits(record[k], 1000000)),
    )
    const { xp, review, stops, kana } = record
    p.days[d] = { xp, review, stops, kana }
  }
  for (const [key, v] of Object.entries(data.reviews)) {
    const [id, k] = key.split('.')
    check(
      key === id + '.' + k &&
        Object.hasOwn(p.stamps, id) &&
        skills.includes(k) &&
        dict(v) &&
        fits(v.rank, 4) &&
        validDate(v.due) &&
        validDate(v.last) &&
        (v.paid === undefined || validDate(v.paid)),
    )
    check(v.due === plus(v.last, [0, 1, 3, 7, 14][v.rank]))
    p.reviews[key] = { rank: v.rank, last: v.last, due: v.due, ...(v.paid ? { paid: v.paid } : {}) }
  }
  for (const id of Object.keys(p.stamps)) check(skills.every((k) => p.reviews[id + '.' + k]))
  for (const [k, n] of Object.entries(data.kana)) {
    check(kanaIds.includes(k) && fits(n, 10))
    p.kana[k] = n
  }
  for (const [id, r] of Object.entries(data.runs)) {
    check(Object.hasOwn(index, id) && unlocked(p, index[id]))
    p.runs[id] = checkRun(r, index[id])
  }
  for (const [key, r] of Object.entries(drills)) {
    check(Object.hasOwn(p.reviews, key))
    const [id, mode] = key.split('.')
    p.drills[key] = checkRun(r, index[id], mode)
  }
  return p
}
