import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { lessons, turns } from '../src/course.js'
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
  assert.equal(lessons.length, 30)
  assert.equal(new Set(turns.map((t) => t.id)).size, 60)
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
  p.done = lessons.slice(0, 20).map((l) => l.number)
  assert.equal(recommended(p, today).level, 'N2')
  p.done = lessons.map((l) => l.number)
  assert.ok(recommended(p, today))
})
