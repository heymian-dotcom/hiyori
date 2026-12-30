import { levels } from '../data/parse.js'
import { byUnit, cards } from './course.js'
import {
  activities,
  prices,
  series,
  validStep,
  hintModes,
  canPick,
  form,
  examModes,
  groupOf,
  examMinutes,
  challenge,
  challengeDay,
} from './questions.js'
import { validNote, isNoteMode } from './notebook.js'
import { plays } from './stories.js'
import { sweets } from './cafe.js'
import { letters, validLayout } from './inn.js'
export function freshSchool(grade = 'N5') {
  return {
    grade,
    goal: 8,
    coins: 0,
    wear: 0,
    owned: [0],
    liked: [],
    notes: [],
    memory: {},
    log: {},
    stars: {},
    scores: {},
    weeks: [],
    work: null,
    test: null,
    history: [],
    treats: [],
    endings: [],
    challenges: {},
    thanks: 0,
    target: null,
  }
}
const check = (ok) => {
  if (!ok) throw Error('invalid learning progress')
}
const table = (t) => t && typeof t === 'object' && !Array.isArray(t)
const num = (n, max = 10000000) => Number.isInteger(n) && n >= 0 && n <= max
const yes = (b) => typeof b === 'boolean'
const unique = (a, max, valid) =>
  Array.isArray(a) && a.length <= max && new Set(a).size === a.length && a.every(valid)
const pick = (v, keys) => Object.fromEntries(keys.map((k) => [k, v[k]]))
const member = (t, k) => typeof k === 'string' && Object.hasOwn(t, k)
function stepsOf(t, notes) {
  check(Array.isArray(t.steps) && t.steps.length > 0 && t.steps.length <= 30)
  return t.steps.map((q) => {
    check(validStep(q, notes))
    return pick(q, ['mode', 'id', 'seed'])
  })
}
function readExam(t, finished = false) {
  check(table(t) && levels.includes(t.grade) && member(form, t.type))
  const steps = stepsOf(t, [])
  const n = steps.length,
    expected = form[t.type].flatMap((count, i) => Array(count).fill(examModes[i]))
  check(
    n === expected.length &&
      new Set(steps.map((t) => t.id)).size === n &&
      steps.every((q, i) => cards[q.id].level === t.grade && groupOf(q.mode) === expected[i]),
  )
  check(
    num(t.at, n - 1) &&
      num(t.start, 8640000000000000) &&
      (!t.end ? t.end === 0 : t.end === t.start + examMinutes[t.type] * 60000),
  )
  check(
    Array.isArray(t.answers) && t.answers.length === n && t.answers.every((i) => i === null || num(i, 3)),
  )
  check(Array.isArray(t.flags) && t.flags.length === n && t.flags.every(yes))
  const out = { ...pick(t, ['grade', 'type', 'start', 'end', 'at', 'answers', 'flags']), steps }
  if (finished) {
    check(
      num(t.finish, t.end || 8640000000000000) &&
        t.finish >= t.start &&
        num(t.earned, 200) &&
        num(t.coins, 100),
    )
    return { ...out, ...pick(t, ['finish', 'earned', 'coins']) }
  }
  return out
}
function readWork(r, notes) {
  check(
    table(r) &&
      member(activities, r.kind) &&
      (levels.includes(r.id) || member(byUnit, r.id)) &&
      num(r.earned, 1000) &&
      num(r.coins, 1000),
  )
  const steps = stepsOf(r, notes)
  const { scores, result, checked } = r
  check(
    Array.isArray(scores) &&
      scores.length <= steps.length &&
      scores.every(yes) &&
      (yes(checked) || checked === null),
  )
  if (series.includes(r.kind) || r.kind === 'boss') {
    check(
      member(byUnit, r.id) &&
        steps.length === { first: 5, second: 5, voices: 4, texts: 2, boss: 8 }[r.kind],
    )
    check(
      steps.every(
        (t) =>
          !isNoteMode(t.mode) &&
          (r.kind === 'boss' ? cards[t.id].level === byUnit[r.id].level : cards[t.id].unit === r.id),
      ),
    )
    if (r.kind === 'boss') check(byUnit[r.id].number % 2 === 0)
  } else {
    check(levels.includes(r.id))
    if (r.kind === 'cafe')
      check(steps.length === 5 && steps.every((t) => t.mode === 'order' && cards[t.id].level === r.id))
    if (r.kind === 'dojo')
      check(
        steps.length === 5 &&
          new Set(steps.map((t) => t.id)).size === 5 &&
          steps.every(
            (t) =>
              t.mode === 'verb' &&
              cards[t.id].level === r.id &&
              cards[t.id].belt === cards[steps[0].id].belt,
          ),
      )
    if (r.kind === 'notes') check(steps.every((t) => isNoteMode(t.mode)))
  }
  const lost = r.kind === 'boss' && scores.filter((x) => !x).length >= 3
  const finished = scores.length === steps.length || lost
  if (finished)
    check(
      checked === null &&
        table(result) &&
        num(result.stars, 3) &&
        num(result.points, 5000) &&
        yes(result.record),
    )
  else check(result === null)
  const out = {
    ...pick(r, ['kind', 'id', 'earned', 'coins', 'checked', 'scores']),
    steps,
    result: result && pick(result, ['stars', 'points', 'record']),
  }
  if (r.kind === 'theater') {
    check(member(plays, r.arc) && plays[r.arc].level === r.id)
    check(
      steps.length === 3 && steps.every((q, i) => q.mode === 'line' && q.id === plays[r.arc].turns[i].key),
    )
    check(Array.isArray(r.spoken) && r.spoken.length === scores.length && r.spoken.every(yes))
    out.arc = r.arc
    out.spoken = r.spoken
  }
  if (r.kind === 'detective') {
    const inn = r.inn
    check(table(inn) && validLayout(inn.layout) && num(inn.letter, letters.length - 1))
    check(
      steps.length === 3 &&
        steps.every((t, i) => t.mode === 'clue' && cards[t.id].level === r.id && cards[t.id].prop === i),
    )
    check(checked === null && r.hint === undefined && [0, 3].includes(scores.length))
    check(Array.isArray(inn.heard) && inn.heard.length === 3 && inn.heard.every((n) => num(n, 2)))
    check(
      Array.isArray(inn.filters) &&
        inn.filters.length === 3 &&
        inn.filters.every((v, i) => (!finished && v === null) || (num(v, 1) && !!inn.heard[i])),
    )
    check(scores.every((v, i) => v === (inn.heard[i] === 1 && inn.filters[i] === cards[steps[i].id].bit)))
    out.inn = pick(inn, ['layout', 'letter', 'heard', 'filters'])
  }
  if (r.hint !== undefined) {
    check(!finished && r.hint === true && checked !== true && hintModes.includes(steps[scores.length].mode))
    out.hint = true
  }
  if (r.picked !== undefined) {
    check(
      !finished &&
        yes(checked) &&
        num(r.picked, steps[scores.length].mode === 'clue' ? 1 : 3) &&
        canPick(steps[scores.length].mode),
    )
    out.picked = r.picked
  }
  if (r.kind === 'duel') {
    check(challengeDay(r.challenge) && levels.includes(r.id))
    const expected = challenge(r.id, r.challenge)
    check(
      steps.length === expected.length &&
        steps.every(
          (q, i) => q.id === expected[i].id && q.mode === expected[i].mode && q.seed === expected[i].seed,
        ),
    )
    out.challenge = r.challenge
  }
  if (result?.sweet !== undefined) {
    check(['duel', 'cafe'].includes(r.kind) && num(result.sweet, sweets.length - 1))
    out.result.sweet = result.sweet
  }
  return out
}
// Restore only known fields. Questions are reconstructed from IDs, not imported text or URLs.
export function readSchool(s, validDate, plus) {
  check(table(s) && levels.includes(s.grade) && [5, 8, 15].includes(s.goal) && num(s.coins))
  check(
    unique(s.owned, prices.length, (i) => num(i, prices.length - 1)) &&
      s.owned.includes(0) &&
      s.owned.includes(s.wear),
  )
  check(
    unique(s.liked, Object.keys(cards).length, (k) => member(cards, k)) && unique(s.weeks, 3000, validDate),
  )
  check(
    Array.isArray(s.notes) &&
      s.notes.length <= 300 &&
      s.notes.every(validNote) &&
      new Set(s.notes.map((n) => n.id)).size === s.notes.length,
  )
  check([s.memory, s.log, s.stars, s.scores].every(table) && Object.keys(s.log).length <= 20000)
  const out = {
    ...freshSchool(s.grade),
    ...pick(s, ['goal', 'coins', 'wear', 'owned', 'liked', 'weeks']),
    notes: s.notes.map((n) =>
      pick(n, n.deck ? ['jp', 'kana', 'zh', 'id', 'deck'] : ['jp', 'kana', 'zh', 'id']),
    ),
  }
  if (s.target != null) {
    check(table(s.target) && levels.includes(s.target.grade) && challengeDay(s.target.date))
    out.target = pick(s.target, ['grade', 'date'])
  }
  if (s.thanks !== undefined) {
    check(num(s.thanks, letters.length))
    out.thanks = s.thanks
  }
  if (s.endings !== undefined) {
    check(unique(s.endings, Object.keys(plays).length, (k) => member(plays, k)))
    out.endings = s.endings
  }
  if (s.treats !== undefined) {
    check(unique(s.treats, sweets.length, validDate))
    out.treats = s.treats
  }
  if (s.challenges !== undefined) {
    check(table(s.challenges))
    for (const [k, v] of Object.entries(s.challenges)) {
      const [date, l] = k.split('.')
      check(
        k === date + '.' + l &&
          challengeDay(date) &&
          levels.includes(l) &&
          table(v) &&
          num(v.first, 1250) &&
          num(v.best, 1250) &&
          v.first <= v.best,
      )
      out.challenges[k] = pick(v, ['first', 'best'])
    }
  }
  for (const [key, m] of Object.entries(s.memory)) {
    const [id, mode] = key.split('.')
    check(key === id + '.' + mode && validStep({ id, mode, seed: 0 }, out.notes))
    check(
      table(m) &&
        num(m.rank, 4) &&
        num(m.misses) &&
        validDate(m.last) &&
        validDate(m.due) &&
        m.due === plus(m.last, [0, 1, 3, 7, 14][m.rank]) &&
        (m.paid === null || validDate(m.paid)),
    )
    out.memory[key] = pick(m, ['rank', 'misses', 'last', 'due', 'paid'])
  }
  for (const [day, d] of Object.entries(s.log)) {
    const keys = ['ok', 'total', 'talk', 'games', 'tests']
    check(
      validDate(day) &&
        table(d) &&
        keys.every((k) => num(d[k])) &&
        d.ok <= d.total &&
        d.talk <= d.total &&
        yes(d.chest) &&
        yes(d.adventure),
    )
    out.log[day] = pick(d, [...keys, 'chest', 'adventure'])
  }
  for (const [key, v] of Object.entries(s.stars)) {
    const [id, kind] = key.split('.')
    check(
      key === id + '.' + kind &&
        member(byUnit, id) &&
        (series.includes(kind) || (kind === 'boss' && byUnit[id].number % 2 === 0)) &&
        v > 0 &&
        num(v, 3),
    )
    out.stars[key] = v
  }
  for (const [key, v] of Object.entries(s.scores)) {
    const [id, kind] = key.split('.')
    check(
      key === id + '.' + kind &&
        num(v) &&
        (kind === 'boss'
          ? member(byUnit, id) && byUnit[id].number % 2 === 0
          : levels.includes(id) &&
            [
              'match',
              'easy',
              'hunt',
              'puzzle',
              'dictation',
              'karuta',
              'cafe',
              'duel',
              'detective',
              'theater',
              'dojo0',
              'dojo1',
              'dojo2',
            ].includes(kind)),
    )
    out.scores[key] = v
  }
  out.work = s.work === null ? null : readWork(s.work, out.notes)
  out.test = s.test === null ? null : readExam(s.test)
  check(Array.isArray(s.history) && s.history.length <= 15)
  out.history = s.history.map((t) => readExam(t, true))
  return out
}
