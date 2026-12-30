import { studyPlan } from './plan.js'
import { plus, schedule } from '../game.js'
import { levels } from '../data/parse.js'
import { byUnit, units, cards, words, grammar, passagesByMode, usages, syntax } from './course.js'
import {
  task,
  hintModes,
  canPick,
  sample,
  keyOf,
  series,
  validStep,
  activities,
  arcade,
  prices,
  challenge,
} from './questions.js'
import { isNoteMode } from './notebook.js'
import { belts, beltKey, beltEarned } from './dojo.js'
import { testimonies, letters } from './inn.js'
import { plays } from './stories.js'
import { orders, sweets } from './cafe.js'

export const emptyLog = () => ({
  total: 0,
  ok: 0,
  talk: 0,
  games: 0,
  tests: 0,
  adventure: false,
  chest: false,
})
export const dayStats = (p, date) => p.school.log[date] || emptyLog()
export function dailyGoals(p, date) {
  const d = dayStats(p, date)
  return [
    { title: '正解', goal: p.school.goal, now: d.ok, link: 'learn' },
    { title: '声に出す', goal: 1, now: d.talk, link: 'echo' },
    { title: 'ゲーム', goal: 1, now: d.games, link: 'games' },
  ].map((g) => ({ ...g, done: g.now >= g.goal }))
}
export function weekDays(day) {
  const start = plus(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => plus(start, i))
}
function award(p, date, n, coins, change = {}) {
  const d = p.days[date] || { xp: 0, stops: 0, review: 0, kana: 0 }
  const s = p.school
  return {
    ...p,
    days: { ...p.days, [date]: { ...d, xp: d.xp + n } },
    school: {
      ...s,
      coins: s.coins + coins,
      log: { ...s.log, [date]: { ...dayStats(p, date), ...change } },
    },
  }
}
export function claim(p, date) {
  if (dayStats(p, date).chest || !dailyGoals(p, date).every((g) => g.done)) return p
  return award(p, date, 15, 15, { chest: true })
}
export const weeklyReady = (p, date) =>
  weekDays(date).filter((d) => p.days[d]).length >= 4 && !p.school.weeks.includes(weekDays(date)[0])
export function claimWeek(p, date) {
  if (!weeklyReady(p, date)) return p
  const s = p.school
  return { ...p, school: { ...s, coins: s.coins + 30, weeks: [...s.weeks, weekDays(date)[0]] } }
}
export function earnOutfit(p, i) {
  const s = p.school
  const owned = s.owned.includes(i)
  if (!Number.isInteger(i) || !Number.isInteger(prices[i]) || (!owned && s.coins < prices[i]))
    throw Error('outfit')
  return {
    ...p,
    school: {
      ...s,
      coins: s.coins - (owned ? 0 : prices[i]),
      owned: owned ? s.owned : [...s.owned, i],
      wear: i,
    },
  }
}
export function favorite(p, id) {
  if (!Object.hasOwn(cards, id)) return p
  const s = p.school
  return {
    ...p,
    school: { ...s, liked: s.liked.includes(id) ? s.liked.filter((k) => k !== id) : [id, ...s.liked] },
  }
}
function memoryRows(p) {
  return Object.entries(p.school.memory).map(([k, value]) => {
    const [id, mode] = k.split('.')
    return { id, mode, ...value }
  })
}
export function dueList(p, day, grade) {
  return memoryRows(p)
    .filter((t) => t.due <= day && (!grade || isNoteMode(t.mode) || cards[t.id].level === grade))
    .sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due) || b.misses - a.misses)
}
export const weakItems = (p) =>
  memoryRows(p)
    .filter((t) => t.misses > 0 && t.rank < 3)
    .sort((a, b) => a.rank - b.rank || b.misses - a.misses)
export function record(p, t, correct, date) {
  const s = p.school
  if (!validStep(t, s.notes) || typeof correct !== 'boolean') throw Error('response')
  const k = keyOf(t),
    m = s.memory[k]
  const updated = schedule(m, date, correct)
  const paid = correct && m?.paid !== date && (!m || m.due <= date)
  const v = {
    rank: updated.rank,
    last: updated.last,
    due: updated.due,
    paid: paid ? date : m?.paid || null,
    misses: (m?.misses || 0) + (correct ? 0 : 1),
  }
  const d = dayStats(p, date)
  return award(
    { ...p, school: { ...s, memory: { ...s.memory, [k]: v } } },
    date,
    paid ? 3 : 0,
    paid ? 1 : 0,
    {
      total: d.total + 1,
      ok: d.ok + (correct ? 1 : 0),
      talk: d.talk + (['talk', 'recite'].includes(t.mode) ? 1 : 0),
    },
  )
}
export const unitScore = (p, id) => series.reduce((sum, k) => sum + (p.school.stars[id + '.' + k] || 0), 0)
export const cleared = (p, id) => series.every((k) => !!p.school.stars[id + '.' + k])
export function pair(id) {
  const u = byUnit[id]
  return units.filter((a) => a.level === u.level && Math.ceil(a.number / 2) === Math.ceil(u.number / 2))
}
export const bossOpen = (p, id) =>
  Object.hasOwn(byUnit, id) && byUnit[id].number % 2 === 0 && pair(id).every((u) => cleared(p, u.id))
export function nextQuest(p) {
  const route = units.filter((u) => u.level === p.school.grade)
  for (const u of route) {
    const kind = series.find((k) => !p.school.stars[u.id + '.' + k])
    if (kind) return { u, kind }
    if (bossOpen(p, u.id) && !p.school.stars[u.id + '.boss']) return { u, kind: 'boss' }
  }
  return { u: [...route].sort((a, b) => unitScore(p, a.id) - unitScore(p, b.id))[0], kind: null }
}
const byGrade = (arr, grade) => arr.filter((c) => c.level === grade)
function mixStudy(p, items, mode, count) {
  const memory = p.school.memory
  const rank = (c) => memory[c.key + '.' + mode]?.rank ?? -1
  return sample(items)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, count)
    .map((c) => task(mode, c.key))
}
export function planDay(p, day) {
  const grade = p.school.grade,
    count = p.school.goal
  const due = dueList(p, day, grade)
  const available = byGrade(units, grade),
    log = dayStats(p, day)
  const idx = available.findIndex(
    (u) => !cleared(p, u.id) && u.words.some((w) => !p.school.memory[w.key + '.word']),
  )
  const slot = idx < 0 ? Math.floor(Date.parse(day + 'T12:00:00Z') / 86400000) % available.length : idx
  const u = available[slot]
  const list = [],
    known = new Set()
  function push(t) {
    if (!t || known.has(t.id) || list.length >= count) return
    known.add(t.id)
    list.push(task(t.mode, t.id))
  }
  for (const c of due.slice(0, Math.ceil(count / 2))) push(c)
  const first = sample(u.words).sort(
    (a, b) =>
      (p.school.memory[a.key + '.word']?.rank ?? -1) - (p.school.memory[b.key + '.word']?.rank ?? -1),
  )
  const take = (mode) => {
    const w = first.find((w) => !known.has(w.key))
    if (w) push({ mode, id: w.key })
  }
  if (list.length === 0) take('word')
  if (!list.some((x) => x.mode === 'talk')) {
    const target =
      sample(u.grammar).find((c) => !known.has(c.key)) ||
      sample(byGrade(grammar, grade)).find((c) => !known.has(c.key))
    push({ mode: 'talk', id: target.key })
  }
  take('hear')
  if (count >= 8) {
    const a = u.grammar.find((g) => !known.has(g.key))
    if (a) push({ mode: 'gap', id: a.key })
    const longer = (log.total + new Date(day + 'T12:00:00Z').getUTCDay()) % 2 ? 'read' : 'listen'
    push({ mode: longer, id: longer === 'listen' ? u.listening.key : u.reading.key })
  }
  take('reverse')
  for (const w of [...first, ...sample(byGrade(words, grade))]) {
    if (list.length === count) break
    push({ mode: known.size % 3 === 0 && w.text !== w.reading ? 'yomi' : 'word', id: w.key })
  }
  return list
}
function lessonSteps(p, u, kind) {
  if (kind === 'first' || kind === 'second') {
    const items = kind === 'first' ? u.words.slice(0, 5) : u.words.slice(5)
    return sample(items).map((w, i) => {
      const m = p.school.memory[w.key + '.word']
      return task(
        m?.rank
          ? sample(['hear', 'reverse', ...(w.reading !== w.text ? ['yomi'] : [])], 1)[0]
          : ['word', 'reverse', 'word', 'hear', 'word'][i],
        w.key,
      )
    })
  }
  if (kind === 'voices')
    return ['talk', 'gap'].flatMap((mode) => sample(u.grammar).map((c) => task(mode, c.key)))
  if (kind === 'texts') return [task('read', u.reading.key), task('listen', u.listening.key)]
  if (kind === 'boss' && bossOpen(p, u.id)) {
    const zone = pair(u.id)
    const mini = sample(
      zone.flatMap((x) => x.words),
      4,
    ).map((w, i) => task(['word', 'reverse', 'hear', w.text !== w.reading ? 'yomi' : 'hear'][i], w.key))
    const gs = sample(
      zone.flatMap((x) => x.grammar),
      2,
    )
    return [
      ...mini,
      task('gap', gs[0].key),
      task('tiles', gs[1].key),
      task('listen', zone[0].listening.key),
      task('read', zone[1].reading.key),
    ]
  }
  throw Error('locked')
}
function makeSteps(p, kind, id, day) {
  if (series.includes(kind) || kind === 'boss') return lessonSteps(p, byUnit[id], kind)
  if (kind === 'focus') return studyPlan(p.school, id, day)
  if (kind === 'today') return planDay(p, day)
  if (kind === 'review' || kind === 'wrong')
    return (kind === 'review' ? dueList(p, day) : weakItems(p)).slice(0, 10).map((a) => task(a.mode, a.id))
  if (kind === 'notes')
    return sample(p.school.notes)
      .sort(
        (a, b) =>
          (p.school.memory[a.id + '.mine']?.rank ?? -1) - (p.school.memory[b.id + '.mine']?.rank ?? -1),
      )
      .slice(0, 10)
      .map((n) => task('mine', n.id))
  if (kind === 'favorite')
    return sample(p.school.liked, 10).map((k) =>
      task(
        cards[k].prop !== undefined
          ? 'clue'
          : cards[k].word
            ? 'verb'
            : cards[k].example
              ? 'reverse'
              : cards[k].chunks || cards[k].arc
                ? 'talk'
                : cards[k].tray
                  ? 'order'
                  : k.endsWith('r')
                    ? 'read'
                    : 'listen',
        k,
      ),
    )
  if (!levels.includes(id)) throw Error('grade')
  const vocab = byGrade(words, id)
  switch (kind) {
    case 'detective':
      return [0, 1, 2].map((prop) => {
        const choices = byGrade(testimonies, id).filter((c) => c.prop === prop)
        const recent = p.school.work?.steps.find((t) => t.mode === 'clue' && cards[t.id].prop === prop)
        return task('clue', sample(choices.filter((c) => c.key !== recent?.id))[0].key)
      })
    case 'karuta':
      return sample(vocab, 10).map((c) => task('hear', c.key))
    case 'cafe':
      return mixStudy(p, byGrade(orders, id), 'order', 5)
    case 'puzzle':
      return mixStudy(p, byGrade(grammar, id), 'tiles', 5)
    case 'dictation':
      return mixStudy(p, vocab, 'spell', 6)
    case 'flash':
      return mixStudy(p, vocab, 'word', 10)
    case 'write':
      return mixStudy(
        p,
        vocab.filter((w) => w.text !== w.reading),
        'yomi',
        8,
      )
    case 'echo':
      return mixStudy(p, byGrade(grammar, id), 'talk', 5)
    case 'speak':
      return mixStudy(p, vocab, 'recite', 5)
    case 'sentence':
      return mixStudy(p, byGrade(grammar, id), 'gap', 5)
    case 'usage':
      return mixStudy(
        p,
        vocab.filter((w) => usages[w.key]),
        'context',
        6,
      )
    case 'syntax':
      return mixStudy(
        p,
        byGrade(grammar, id).filter((g) => syntax[g.key]),
        'star',
        5,
      )
    case 'listen':
    case 'read':
      return mixStudy(p, byGrade(passagesByMode[kind], id), kind, 3)
    default:
      throw Error('activity')
  }
}
export function begin(p, kind, id, date, custom) {
  if (!Object.hasOwn(activities, kind)) throw Error('activity')
  let steps
  if (kind === 'duel') steps = challenge(id, custom || date)
  else if (kind === 'theater') {
    if (typeof custom !== 'string' || !Object.hasOwn(plays, custom) || plays[custom].level !== id)
      throw Error('play')
    steps = plays[custom].turns.map((c) => task('line', c.key))
  } else if (kind === 'dojo') {
    if (!levels.includes(id) || !['0', '1', '2'].includes(custom)) throw Error('belt')
    steps = sample(belts[id][custom].verbs).map((c) => task('verb', c.key))
  } else if (custom) {
    if (
      ![
        'review',
        'wrong',
        'favorite',
        'notes',
        'echo',
        'speak',
        'flash',
        'write',
        'sentence',
        'read',
        'listen',
      ].includes(kind)
    )
      throw Error('custom')
    steps = custom.map((t) => task(t.mode, t.id))
  } else steps = makeSteps(p, kind, id, date)
  if (!steps.length || steps.length > 30 || !steps.every((t) => validStep(t, p.school.notes)))
    throw Error('empty')
  const work = { kind, id, steps, scores: [], checked: null, earned: 0, coins: 0, result: null }
  if (kind === 'theater') {
    work.arc = custom
    work.spoken = []
  }
  if (kind === 'duel') work.challenge = custom || date
  if (kind === 'detective')
    work.inn = {
      layout: [...sample([0, 1, 2, 3]), ...sample([0, 1, 2, 3])],
      heard: [0, 0, 0],
      filters: [null, null, null],
      letter:
        p.school.thanks < letters.length ? p.school.thanks : Math.floor(Math.random() * letters.length),
    }
  return { ...p, school: { ...p.school, work } }
}
export const combo = (scores) => scores.length - scores.lastIndexOf(false) - 1
export const bestCombo = (scores) =>
  scores.reduce(([best, streak], v) => [Math.max(best, v ? streak + 1 : 0), v ? streak + 1 : 0], [0, 0])[0]
export const atStep = (w) => w.steps[w.scores.length]
export function investigate(p, i, action, value) {
  const s = p.school,
    w = s.work
  if (!w?.inn || w.result || ![0, 1, 2].includes(i)) return p
  const inn = { ...w.inn, heard: [...w.inn.heard], filters: [...w.inn.filters] }
  if (action === 'hint') inn.heard[i] = 2
  else if (action === 'hear') inn.heard[i] = inn.heard[i] || 1
  else if (action === 'filter' && inn.heard[i] && [0, 1].includes(value))
    inn.filters[i] = inn.filters[i] === value ? null : value
  else return p
  return { ...p, school: { ...s, work: { ...w, inn } } }
}
export function deduce(p, date) {
  const w = p.school.work
  if (!w?.inn || w.result || w.inn.heard.includes(0) || w.inn.filters.includes(null)) return p
  const scores = w.steps.map((t, i) => w.inn.heard[i] === 1 && w.inn.filters[i] === cards[t.id].bit)
  const next = w.steps.reduce((prev, t, i) => record(prev, t, scores[i], date), p)
  const work = { ...w, scores, ...gain(p, next, date) }
  return finishRound(next, date, work)
}
const gain = (before, after, date) => ({
  earned: (after.days[date]?.xp || 0) - (before.days[date]?.xp || 0),
  coins: after.school.coins - before.school.coins,
})
export function revealHint(p) {
  const r = p.school.work
  if (!r || r.inn || r.result || r.checked !== null || r.hint || !hintModes.includes(atStep(r).mode))
    return p
  return { ...p, school: { ...p.school, work: { ...r, hint: true } } }
}
export function respond(p, correct, date, picked) {
  const r = p.school.work
  if (!r || r.inn || r.result || r.checked !== null) return p
  if (r.hint) correct = false
  const next = record(p, atStep(r), correct, date)
  const delta = gain(p, next, date)
  const work = { ...r, checked: correct, earned: r.earned + delta.earned, coins: r.coins + delta.coins }
  if (canPick(atStep(r).mode) && Number.isInteger(picked) && picked >= 0 && picked <= 3)
    work.picked = picked
  return { ...next, school: { ...next.school, work } }
}
export function advance(p, date, spoken) {
  const r = p.school.work
  if (!r || r.result || r.checked === null) return p
  const scores = [...r.scores, r.checked],
    ok = scores.filter(Boolean).length
  const lost = r.kind === 'boss' && scores.length - ok >= 3
  const work = { ...r, scores, checked: null }
  delete work.hint
  delete work.picked
  // Choosing a suitable response and being able to say it are separate skills.
  // A driver cannot award two oral attempts by re-entering the feedback page.
  if (r.kind === 'theater') {
    if (typeof spoken !== 'boolean') return p
    const next = record(p, { ...atStep(r), mode: 'talk' }, spoken, date)
    const delta = gain(p, next, date)
    work.spoken = [...r.spoken, spoken]
    work.earned += delta.earned
    work.coins += delta.coins
    p = next
  }
  if (!lost && scores.length < r.steps.length) return { ...p, school: { ...p.school, work } }
  return finishRound(p, date, work, lost)
}
function finishRound(p, date, work, lost = false) {
  const r = work,
    scores = work.scores,
    ok = scores.filter(Boolean).length
  const pass = r.kind === 'dojo' ? 0.8 : r.kind === 'detective' ? 1 : 0.5
  const stars =
    lost || ok < pass * scores.length ? 0 : ok === scores.length ? 3 : ok / scores.length >= 0.75 ? 2 : 1
  const s = { ...p.school },
    d = dayStats(p, date)
  let xp = 0,
    coins = 0,
    stats = {}
  if (series.includes(r.kind) || r.kind === 'boss') {
    const key = r.id + '.' + r.kind
    const prev = s.stars[key] || 0
    if (stars > prev) {
      s.stars = { ...s.stars, [key]: stars }
      xp = (stars - prev) * 4 + (!prev ? (r.kind === 'boss' ? 30 : 5) : 0)
      coins = stars - prev + (!prev && r.kind === 'boss' ? 15 : 0)
    }
  }
  if (r.kind === 'today' && ok && !d.adventure) {
    xp += 10
    coins += 5
    stats.adventure = true
  }
  const points = ok * 100 + bestCombo(scores) * 25
  let record = false
  if (arcade.includes(r.kind)) {
    const belt = r.kind === 'dojo' ? cards[r.steps[0].id].belt : null
    const key = belt !== null ? beltKey(r.id, belt) : r.id + '.' + r.kind
    if (belt !== null && stars && !beltEarned(p, r.id, belt)) {
      xp += 15
      coins += 10
    }
    if (points > (s.scores[key] || 0)) {
      s.scores = { ...s.scores, [key]: points }
      record = true
    }
    if (stars) stats.games = d.games + 1
  }
  const result = { stars, points, record }
  if (r.kind === 'detective' && r.steps.every((t, i) => r.inn.filters[i] === cards[t.id].bit)) {
    stats.games = d.games + 1
    if (s.thanks < letters.length) {
      s.thanks++
      coins += 6
    }
  }
  if (r.kind === 'theater' && stars && !s.endings.includes(r.arc)) {
    s.endings = [...s.endings, r.arc]
    xp += 12
    coins += 8
  }
  if (r.kind === 'duel') {
    const key = r.challenge + '.' + r.id
    const previous = s.challenges[key]
    s.challenges = {
      ...s.challenges,
      [key]: { first: previous?.first ?? points, best: Math.max(previous?.best ?? 0, points) },
    }
  }
  if (
    ['cafe', 'duel'].includes(r.kind) &&
    ok / scores.length >= 0.6 &&
    !s.treats.includes(date) &&
    s.treats.length < sweets.length
  ) {
    result.sweet = s.treats.length
    s.treats = [...s.treats, date]
    coins += 8
  }
  const final = { ...work, earned: r.earned + xp, coins: r.coins + coins, result }
  return award({ ...p, school: { ...s, work: final } }, date, xp, coins, stats)
}
export function finishBoard(p, grade, kind, points, date, cleared) {
  const s = p.school,
    d = dayStats(p, date),
    key = grade + '.' + kind
  const beat = (s.scores[key] || 0) < points
  return award(
    { ...p, school: { ...s, scores: beat ? { ...s.scores, [key]: points } : s.scores } },
    date,
    0,
    0,
    { games: d.games + (cleared ? 1 : 0) },
  )
}
export function examBonus(p, date) {
  const n = dayStats(p, date).tests
  return award(p, date, n ? 0 : 10, n ? 0 : 5, { tests: n + 1 })
}
