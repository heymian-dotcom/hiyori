import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { lessons, turns, mainPath, electives } from '../src/course.js'
import { advance, caseAction } from '../src/field.js'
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
  assert.equal(lessons.length, 142)
  assert.equal(new Set(turns.map((t) => t.id)).size, 186 + 64 * 3)
  for (const t of turns) {
    assert.equal(new Set(t.choices).size, 3)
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
  const lesson = lessons[0]
  const r = startRound('lesson', lesson.turns, lesson.number)
  assert.equal(r.steps.length, 6)
  p = finish(p, { ...r, answers: [false, true, true, true, true, true] }, today)
  assert.deepEqual(p.done, [1])
  assert.equal(p.days[today], 30)
  assert.notEqual(recommended(p, today).number, 1)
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
  assert.equal(recommended({ ...p, level: 'N5' }, today).number, 79)
  assert.equal(recommended(p, today).number, 103)
  for (const level of ['N5', 'N4', 'N3', 'N2', 'N1'])
    assert.equal(recommended({ ...p, level }, today).level, level)
  // Never step back to an easier level while walking the path.
  const order = mainPath.map((l) => ['N5', 'N4', 'N3', 'N2', 'N1'].indexOf(l.level))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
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
  assert.equal(new Set([...mainPath, ...electives]).size, 142)
  assert.equal(mainPath.length, 72 + 64)
  lessons.forEach((l, i) => assert.equal(l.number, i + 1))
  assert.equal(lessons[29].title, '経営陣への進捗報告')
  const p = { ...emptyProfile(), done: [1, 2, 3, 4], memory: { '3-1': { rank: 0, due: today } } }
  assert.ok(!p.done.includes(recommended(p, today).number))
  for (const kind of ['listen', 'flash', 'speak'])
    assert.ok(reviewDeck(p, today, kind).every((t) => t.core || t.topic !== 'travel'))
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

import { dailyCase, meetings, meetingReward, badges } from '../src/study.js'
import { cast, followUps } from '../src/holding.js'

test('all lessons support Japanese prompts and Cantonese help', () => {
  for (const l of lessons) {
    assert.ok(l.title && l.scene && l.sceneZh, l.number)
    for (const t of l.turns) {
      assert.ok(t.meaning && t.zh && t.note && t.intent && t.tip, t.id)
      const jp = [l.title, l.scene, t.role, t.intent, t.tip, ...t.choices, t.reply, ...t.alternatives].join(
        '',
      )
      assert.doesNotMatch(jp, /[啱嘅呢咩佢喺邊哋唔緊嗰咗]/, t.id)
      assert.ok(t.choices.every((x) => x && x !== t.meaning))
    }
  }
})
test('holding episodes feature all three viewpoints, feedback and voice messages', () => {
  assert.equal(meetings.length, 6)
  for (const id of Object.keys(cast)) {
    assert.ok(existsSync('public/art/' + id + '.webp'))
    assert.equal(lessons.filter((l) => l.holding && !l.meeting && l.turns[0].speaker === id).length, 2)
  }
  for (const l of meetings) {
    assert.equal(l.turns.length, 3)
    assert.deepEqual(new Set(l.turns.map((t) => t.speaker)), new Set(Object.keys(cast)))
    for (const t of l.turns) {
      assert.ok(t.listenTip)
      assert.equal(t.feedback.length, 2)
    }
    assert.ok(followUps[l.number] && existsSync('public/voice/thanks' + l.number + '.mp3'))
  }
})
test('legacy profiles can earn stars, stamps, daily XP and medals only once per milestone', () => {
  const l = dailyCase(today)
  const standard = startRound('lesson', l.turns, l.number)
  const hard = startRound('lesson', l.turns, l.number, true)
  assert.equal(new Set(Array.from({ length: 6 }, (_, i) => dailyCase(addDays(today, i)))).size, 6)
  assert.equal(dailyCase(addDays(today, 6)), l)
  assert.deepEqual(
    standard.steps.slice(0, 3).map((s) => s.mode),
    ['listen', 'reply', 'speak'],
  )
  assert.deepEqual(
    hard.steps.slice(0, 3).map((s) => s.mode),
    ['listen', 'speak', 'reply'],
  )
  assert.equal(hard.steps.length, 9)
  const { gold, marks, dailyCases, ...legacy } = emptyProfile()
  assert.ok(badges(legacy, today))
  const pass = { ...standard, answers: Array(9).fill(true) }
  const miss = { ...pass, answers: [false, false, true, true, true, true, true, true, true] }
  const ok = { ...pass, answers: [false, true, true, true, true, true, true, true, true] }
  const excellent = { ...hard, answers: pass.answers }
  let p = finish(legacy, miss, today)
  assert.equal(p.xp, 35)
  assert.equal(p.marks[l.number], 1)
  assert.equal(p.dailyCases.length, 0)
  assert.equal(meetingReward(p, ok, today).stamp, true)
  p = finish(p, ok, today)
  assert.equal(p.marks[l.number], 2)
  assert.equal(p.xp, 85)
  assert.deepEqual(p.dailyCases, [today])
  assert.equal(meetingReward(p, ok, today).stamp, false)
  assert.equal(
    meetingReward(p, { ...pass, answers: [true, true, false, true, true, true, true, true, true] }, today)
      .stars,
    2,
  )
  p = finish(p, excellent, today)
  assert.equal(p.xp, 130)
  assert.deepEqual(p.gold, [l.number])
  assert.equal(meetingReward(p, excellent, today).bonus, 0)
  p = finish(p, miss, today)
  assert.equal(p.marks[l.number], 3)
  assert.equal(meetingReward(p, excellent, addDays(today, 1)).bonus, 0)
  assert.equal(meetingReward(p, excellent, addDays(today, 6)).bonus, 15)
})

import { proposals } from '../src/holding.js'
import { completeProposal } from '../src/study.js'
test('two-speaker mediation drills preserve lesson progress and cap daily rewards', () => {
  const active = startRound('lesson', lessons[0].turns, 1)
  const p = { ...emptyProfile(), record: active }
  for (const l of meetings) {
    const script = proposals[l.number]
    assert.deepEqual(new Set(l.turns.slice(0, 2).map((t) => t.speaker)), new Set(['two', 'president']))
    assert.ok(script.note && script.culture && script.phrase && script.zh)
    assert.doesNotMatch(script.line.replace(/[一-龥々]+\([ぁ-んー]+\)/g, ''), /[一-龥々()]/)
    assert.equal(script.goals.length, 2)
    assert.ok(existsSync('public/voice/bridge' + l.number + '.mp3'))
  }
  const a = completeProposal(p, today, 49)
  assert.equal(a.xp, 10)
  assert.equal(a.days[today], 10)
  assert.deepEqual(a.record, active)
  assert.deepEqual(a.memory, {})
  assert.deepEqual(a.done, [])
  assert.equal(completeProposal(a, today, 49), a)
  assert.equal(completeProposal(a, today, 1), a)
  assert.equal(completeProposal(a, today, 50).xp, 20)
  assert.equal(completeProposal(a, addDays(today, 1), 49).xp, 20)
})

import * as study from '../src/study.js'

const fixed = '2026-12-20'
const turn = lessons[54].turns[0]
function drill(p, mode, ok, date = fixed, t = turn) {
  const round = startRound(mode, [t])
  return finish(p, { ...round, at: 1, answers: [ok] }, date)
}

test('55-0: flipping a card cannot clear a missed listening or speaking task', () => {
  const r = startRound('lesson', lessons[54].turns, 55)
  const before = finish(emptyProfile(), { ...r, answers: r.steps.map((_, i) => i !== 0 && i !== 2) }, fixed)
  const saved = structuredClone(before)
  const flashed = drill(before, 'flash', true)
  const due = { rank: 0, due: fixed }
  const tomorrow = { rank: 1, due: '2026-12-21' }
  assert.deepEqual(flashed.memory[turn.id], due)
  assert.deepEqual(flashed.skillMemory[turn.id], {
    ...before.skillMemory[turn.id],
    listen: due,
    speak: due,
    reply: tomorrow,
    flash: tomorrow,
  })
  assert.deepEqual(before, saved)
  assert.equal(reviewDeck(flashed, fixed, 'listen')[0], turn)
  assert.deepEqual(study.dueSkills(flashed, turn, fixed), ['listen', 'speak'])
  const heard = drill(flashed, 'listen', true)
  assert.deepEqual(heard.skillMemory[turn.id], { ...flashed.skillMemory[turn.id], listen: tomorrow })
  assert.deepEqual(study.dueSkills(heard, turn, fixed), ['speak'])
  const spoken = drill(heard, 'speak', true)
  assert.deepEqual(study.dueSkills(spoken, turn, fixed), [])
  assert.deepEqual(spoken.memory[turn.id], tomorrow)
  assert.deepEqual(spoken.files, before.files)
  assert.equal(spoken.xp, before.xp + 30)
})

test('only the attempted skill changes, including the independently scored puzzle and ending', () => {
  const failed = drill(drill(emptyProfile(), 'listen', false), 'reply', false)
  const spoken = drill(failed, 'speak', true)
  const solved = drill(spoken, 'order', true)
  assert.deepEqual(study.dueSkills(solved, turn, fixed), ['listen', 'reply'])
  assert.equal(solved.skillMemory[turn.id].order.rank, 1)
  assert.deepEqual(solved.skillMemory[turn.id].listen, { rank: 0, due: fixed })
  assert.equal(solved.skillMemory[turn.id].flash, undefined)
  const grammar = turns.find((t) => endings[t.id])
  const mixed = drill(drill(solved, 'ending', false, fixed, grammar), 'listen', true, fixed, grammar)
  assert.deepEqual(study.dueSkills(mixed, grammar, fixed), ['ending'])
  const order = startRound('order', [turn])
  assert.equal(order.steps[0].order.length, turn.chunks.length)
  const missed = finish(solved, { ...order, answers: [false] }, fixed)
  assert.deepEqual(study.dueSkills(missed, turn, fixed), ['listen', 'reply', 'order'])
  assert.deepEqual(missed.files, {})
  assert.deepEqual(missed.done, [])
})

test('each skill keeps its own 1/3/7/14-day schedule, with no early postponement or double-counted badge', () => {
  let p = emptyProfile(),
    date = fixed
  for (const [index, gap] of [1, 3, 7, 14, 14].entries()) {
    for (const mode of ['listen', 'reply', 'speak', 'flash', 'order']) {
      p = drill(p, mode, true, date)
      const expected = { rank: Math.min(index + 1, 4), due: addDays(date, gap) }
      assert.deepEqual(p.skillMemory[turn.id][mode], expected)
      assert.deepEqual(drill(p, mode, true, date).skillMemory, p.skillMemory)
      if (gap > 1) assert.deepEqual(drill(p, mode, true, addDays(date, 1)).skillMemory, p.skillMemory)
    }
    assert.equal(badges(p, date).find((b) => b[0] === 'flash')[3], index === 0 ? 0 : 1)
    date = addDays(date, gap)
  }
  const reset = drill(p, 'reply', false, date)
  assert.deepEqual(reset.skillMemory[turn.id].reply, { rank: 0, due: date })
  assert.deepEqual(reset.skillMemory[turn.id].listen, p.skillMemory[turn.id].listen)
  assert.equal(reviewDeck(reset, date, 'reply')[0], turn)
})

test('legacy aggregate can schedule a review, but is not proof of mastery of an untested skill', () => {
  const old = { ...emptyProfile(), memory: { [turn.id]: { rank: 3, due: fixed } } }
  delete old.skillMemory
  const next = drill(old, 'flash', true)
  assert.equal(next.skillMemory[turn.id].flash.rank, 1)
  assert.ok(!next.skillMemory[turn.id].listen?.rank)
  assert.ok(study.dueSkills(next, turn, fixed).includes('listen'))
  assert.equal(badges(next, fixed).find((b) => b[0] === 'flash')[3], 1)
  assert.deepEqual(old.memory[turn.id], { rank: 3, due: fixed })
})

test('a voluntary clue persists through a save and cannot become an unassisted correct answer', () => {
  for (const mode of ['listen', 'speak', 'order']) {
    const initial = startRound(mode, [turn])
    const hinted = caseAction(initial, 'assist')
    const completed = advance(structuredClone(hinted), true)
    assert.deepEqual(completed.answers, [false], mode)
    assert.deepEqual(finish(emptyProfile(), completed, fixed).skillMemory[turn.id], {
      [mode]: { rank: 0, due: fixed },
    })
  }
  const hard = startRound('lesson', lessons[54].turns, 55, true)
  assert.equal(caseAction(hard, 'assist'), hard)
})

test('targeted mini sets put the due skill first without mixing in other skill priorities', () => {
  const a = lessons[54].turns[0],
    b = lessons[54].turns[1],
    c = lessons[54].turns[2]
  let p = drill(emptyProfile(), 'listen', false)
  p = drill(p, 'speak', false, fixed, b)
  p = drill(p, 'flash', false, fixed, c)
  for (const [mode, t] of [
    ['listen', a],
    ['speak', b],
    ['flash', c],
  ]) {
    assert.equal(reviewDeck(p, fixed, mode)[0], t)
    assert.deepEqual(study.dueSkills(p, t, fixed), [mode])
  }
  const grammar = turns.find((t) => endings[t.id])
  const g = drill(p, 'ending', false, fixed, grammar)
  assert.ok(reviewDeck(g, fixed, 'grammar').slice(3).includes(grammar))
  const both = startRound('listen', [a, a])
  const missed = finish(emptyProfile(), { ...both, answers: [false, true] }, fixed)
  assert.deepEqual(missed.skillMemory[a.id].listen, { rank: 0, due: fixed })
})
