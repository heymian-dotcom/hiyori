import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { lessons, turns, mainPath, electives } from '../src/course.js'
import {
  addDays,
  week,
  streak,
  emptyProfile,
  recommended,
  startRound,
  finish,
  reviewDeck,
  claim,
} from '../src/study.js'
const today = '2026-01-01'
test('course and audio references', () => {
  assert.equal(lessons.length, 42)
  assert.equal(new Set(turns.map((t) => t.id)).size, 84)
  for (const t of turns) {
    assert.equal(new Set([t.meaning, ...t.wrong]).size, 3)
    assert.equal(new Set([t.reply, ...t.alternatives]).size, 3)
    const response = t.reply.includes('{name}') ? ['aAmanda', 'aIris'] : ['a']
    for (const s of ['q', ...response]) assert.ok(existsSync('public/voice/' + t.id + s + '.mp3'), t.id + s)
    for (const txt of [t.reply, t.prompt]) {
      assert.doesNotMatch(txt.replace(/[一-龥々]+\([ぁ-んー]+\)/g, ''), /[一-龥々()]/)
    }
  }
})
test('calendar resets correctly across month and year boundaries', () => {
  const days = { '2025-12-30': 10, '2025-12-31': 20 }
  assert.equal(streak(days, today), 2)
  assert.equal(streak(days, '2026-01-02'), 0)
  assert.equal(week(today)[0].date, '2025-12-29')
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
})
test('an entire round counts once and all errors are due immediately', () => {
  let p = emptyProfile()
  const lesson = recommended(p, today)
  const r = startRound('lesson', lesson.turns, lesson.number)
  assert.equal(r.steps.length, 6)
  p = finish(p, { ...r, answers: [false, true, true, true, true, true] }, today)
  assert.deepEqual(p.done, [1])
  assert.equal(p.days[today], 30)
  assert.equal(recommended(p, today).number, 2)
  assert.equal(claim(claim(p, today), today).xp, 40)
  assert.equal(claim(p, addDays(today, 1)).xp, 30)
  assert.equal(reviewDeck(p, today, 'listen')[0].id, '1-0')
  assert.equal(p.memory['1-0'].rank, 0)
  assert.equal(p.memory['1-1'].due, '2026-01-02')
})
test('memory advances on spaced reviews and resets on a miss', () => {
  const r = startRound('flash', [turns[0]])
  let p = emptyProfile(),
    date = today
  for (const gap of [1, 3, 7, 14, 14]) {
    p = finish(p, { ...r, answers: [true] }, date)
    const due = addDays(date, gap)
    assert.equal(p.memory['1-0'].due, due)
    assert.equal(finish(p, { ...r, answers: [true] }, date).memory['1-0'].due, due)
    date = due
  }
  assert.equal(finish(p, { ...r, answers: [false] }, date).memory['1-0'].rank, 0)
})
test('learning level and progress drive recommendations', () => {
  const p = emptyProfile()
  assert.equal(recommended(p, today).number, 1)
  assert.equal(recommended({ ...p, level: 'N3' }, today).number, 9)
  p.done = mainPath.filter((l) => l.level !== 'N2').map((l) => l.number)
  assert.equal(recommended(p, today).level, 'N2')
  p.done = lessons.map((l) => l.number)
  assert.ok(recommended(p, today))
})
import { endings, groups } from '../src/senpai.js'
test('travel is elective and legacy IDs remain stable', () => {
  assert.deepEqual(
    electives.map((l) => l.number),
    [3, 7, 12, 16, 19, 26],
  )
  assert.equal(new Set([...mainPath, ...electives]).size, 42)
  assert.equal(mainPath.length, 36)
  assert.equal(mainPath[2].number, 31)
  assert.equal(lessons[29].title, '向管理層匯報進度')
  const p = { ...emptyProfile(), done: [1, 2, 3, 4], memory: { '3-1': { rank: 0, due: today } } }
  assert.equal(recommended(p, today).number, 31)
  for (const kind of ['listen', 'flash', 'speak'])
    assert.ok(reviewDeck(p, today, kind).every((t) => t.topic !== 'travel'))
})
test('every voice quiz matches the recording script and covers all three forms', () => {
  assert.equal(Object.keys(endings).length, 18)
  for (const [id, versions] of Object.entries(endings)) {
    const line = turns.find((t) => t.id === id).prompt.replace(/\([^)]+\)/g, '')
    assert.ok(line.includes(versions[0]), id)
    assert.equal(new Set(versions).size, 3)
  }
  for (let n = 0; n < 4; n++) assert.ok(existsSync('public/voice/yomu' + n + '.mp3'))
  const p = emptyProfile()
  p.memory['42-0'] = { rank: 0, due: today }
  const deck = reviewDeck(p, today, 'grammar')
  assert.equal(new Set(deck).size, 6)
  assert.ok(deck.some((t) => t.id === '42-0'))
  for (const g of groups.slice(0, 3)) assert.equal(deck.filter((t) => t.focus === g).length, 2)
  const r = startRound('grammar', deck)
  assert.deepEqual(
    r.steps.map((s) => s.mode),
    ['listen', 'listen', 'listen', 'ending', 'ending', 'ending'],
  )
  const after = finish(p, { ...r, answers: [true, true, true, false, true, true] }, today)
  assert.equal(after.xp, 10)
  assert.equal(after.memory[deck[3].id].rank, 0)
})
