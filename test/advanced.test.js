import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { advanced, advancedArc } from '../src/advanced.js'
import { people } from '../src/cases.js'
import { stages, stageLabels, lessons, mainPath, turns } from '../src/course.js'
import {
  advance,
  advancedBadges,
  allEpisodes,
  allProgress,
  caseAction,
  caseBadges,
  caseLink,
  caseNumber,
  caseReward,
  dailyFile,
  episodes,
  fileProgress,
  readingDeck,
  series,
  track,
  usageDeck,
} from '../src/field.js'
import {
  addDays,
  badges,
  emptyProfile,
  finish,
  readingRound,
  recommended,
  reviewDeck,
  startRound,
  usageRound,
} from '../src/study.js'
const day = '2026-12-20'
const ruby = /[一-龥々]+\([ぁ-んー]+\)/g
const all = advanced.flatMap((l) => l.turns)
const jpOnly = (parts) => assert.doesNotMatch(parts.join(''), /[嘅佢喺唔啱咗嗰睇哋]/)
function finished(round, misses = []) {
  return { ...round, at: round.steps.length, answers: round.steps.map((_, i) => !misses.includes(i)) }
}
function complete(l, hard = false, misses = []) {
  return finished(startRound('lesson', l.turns, l.number, hard), misses)
}

test('N1 follows N2, works from a fresh profile, and leaves old episode keys and order intact', () => {
  assert.deepEqual(stages, ['N5', 'N4', 'N3', 'N2', 'N1'])
  assert.equal(stages.length, stageLabels.length)
  assert.equal(advanced.length, 12)
  assert.deepEqual(mainPath.slice(-12), advanced)
  assert.deepEqual(track('n1'), advanced)
  assert.equal(allEpisodes.length, 24)
  assert.equal(episodes.length, 12)
  assert.equal(mainPath.at(-13).level, 'N2')
  assert.equal(series.n1, advancedArc)
  assert.equal(all.length, 36)
  assert.deepEqual(
    lessons.filter((l) => l.level === 'N1'),
    advanced,
  )
  assert.deepEqual(
    turns.filter((t) => t.level === 'N1'),
    all,
  )
  const p = emptyProfile()
  assert.equal(recommended({ ...p, level: 'N1' }, day), advanced[0])
  const previous = { ...p, level: 'N2', done: mainPath.slice(0, -12).map((l) => l.number) }
  assert.equal(recommended(previous, day), advanced[0])
  assert.equal(recommended({ ...previous, done: [...previous.done, 67] }, day).number, 68)
  const profile = { ...p, level: 'N1', memory: { '55-1': { due: day, rank: 0 } } }
  for (const kind of ['listen', 'speak', 'flash']) {
    const deck = reviewDeck(profile, day, kind)
    assert.ok(deck.every((t) => t.level === 'N1') && deck.length >= 3)
  }
  for (const [i, l] of advanced.entries()) {
    assert.equal(l.number, 67 + i)
    assert.equal(caseNumber(l), i + 1)
    assert.equal(caseLink(l), 'cases/n1/' + l.number)
    assert.equal(lessons[l.number - 1], l)
    assert.ok(advancedArc.actors.every((a) => people[a]))
    assert.ok(existsSync('public/art/' + l.location + '.webp'))
    assert.equal(l.document.length, 4)
    assert.equal(l.stamp.length, 2)
    assert.ok(l.documentZh && l.sceneZh)
    assert.equal(l.turns.length, 3)
    jpOnly([l.scene, l.title, ...l.document, ...l.stamp])
    const { header, body, question, choices, why, zh } = l.reading
    assert.ok(header && body.length > 60 && question && zh)
    assert.equal(new Set(choices).size, 3)
    assert.equal(new Set(why).size, 3)
    jpOnly([header, body, question, ...choices, ...why])
  }
})

test('the 36 N1 encounters include furigana, two distinct voiced responses, a term and a new four-choice context', () => {
  assert.equal(new Set(all.map((t) => t.word[0])).size, 36)
  assert.equal(new Set(all.map((t) => t.usage.body)).size, 36)
  for (const t of all) {
    assert.equal(t.role, people[t.speaker].name)
    assert.equal(t.chunks.join(''), t.reply)
    assert.equal(new Set(t.chunks).size, t.chunks.length)
    assert.ok(t.chunks.length >= 3)
    assert.equal(new Set(t.feedback).size, 2)
    assert.ok(t.feedbackZh.length === 2 && t.feedbackZh.every(Boolean) && t.reactionZh && t.word[2])
    for (const s of [t.prompt, t.reply, t.word[0], t.reaction, t.usage.sentence]) {
      assert.doesNotMatch(s.replace(ruby, ''), /[()一-龥々]/, t.id + ' ' + s)
    }
    jpOnly([t.word[0], t.word[1], ...t.feedback, t.reaction, t.intent, t.tip])
    for (const part of 'qarvwxg') {
      const key = t.id + part
      assert.ok(statSync('public/voice/' + key + '.mp3').size > 4000, key)
    }
    const { id, body, header, choices, why, zh, sentence } = t.usage
    assert.equal(id, t.id)
    assert.equal(new Set(choices).size, 4)
    assert.equal(new Set(why).size, 4)
    assert.ok(why.every(Boolean) && zh)
    assert.equal(body.replace('（　　　）', choices[0]), sentence.replace(/\([ぁ-んー]+\)/g, ''))
    jpOnly([header, body, sentence, ...choices, ...why])
  }
})

test('N1 practice and challenge include a scored email before reconstruction', () => {
  for (const l of advanced)
    for (const hard of [false, true]) {
      const r = complete(l, hard)
      assert.equal(r.steps.length, 11)
      const order = hard ? ['listen', 'speak', 'reply'] : ['listen', 'reply', 'speak']
      assert.deepEqual(
        r.steps.map((s) => s.mode),
        [...order, ...order, ...order, 'read', 'order'],
      )
      assert.deepEqual([...r.steps[9].order].sort(), [0, 1, 2])
      const reward = caseReward(emptyProfile(), r, day)
      assert.equal(reward.total, 8)
      assert.equal(reward.choices, 8)
      assert.equal(reward.spoken, 3)
      assert.equal(reward.stars, 3)
      assert.equal(reward.gold, hard)
      assert.equal(caseReward(emptyProfile(), complete(l, hard, [9]), day).stars, 2)
      assert.equal(caseReward(emptyProfile(), complete(l, hard, [0, 9]), day).stars, 2)
      assert.equal(caseReward(emptyProfile(), complete(l, hard, [0, 3, 9]), day).stars, 1)
    }
  const r = complete(episodes[0])
  assert.equal(caseReward(emptyProfile(), r, day).total, 7)
  assert.equal(caseReward(emptyProfile(), r, day).stars, 3)
})

test('a read miss, reload and retry affect only the memo, while a spoken miss affects only the phrase', () => {
  const l = advanced[0]
  const p = emptyProfile()
  const r = complete(l)
  const q = { ...r, at: 9, answers: r.answers.slice(0, 9) }
  const first = caseAction(q, 'choose', 2)
  const again = caseAction(JSON.parse(JSON.stringify(first)), 'retry')
  assert.deepEqual(caseAction(again, 'choose', 2), again)
  const last = advance(caseAction(again, 'choose', 0), true)
  const miss = advance(last, true)
  assert.equal(miss.answers[9], false)
  const p1 = finish(p, miss, day)
  assert.equal(p1.readings[l.number].rank, 0)
  assert.equal(p1.readings[l.number].due, day)
  assert.equal(p1.readings[l.number].solved, false)
  assert.ok(l.turns.every((t) => p1.memory[t.id].rank === 1))
  assert.equal(readingDeck(p1, day)[0], l)
  const p2 = finish(p1, finished(readingRound([l])), day)
  assert.equal(p2.readings[l.number].rank, 1)
  assert.equal(p2.readings[l.number].solved, true)
  assert.deepEqual(p1.memory, p2.memory)
  assert.deepEqual(p1.files, p2.files)
  const p3 = finish(p, complete(l, false, [8]), day)
  assert.equal(p3.readings[l.number].rank, 1)
  assert.equal(p3.memory[l.turns[2].id].rank, 0)
  const hard = { ...q, hard: true }
  assert.equal(caseAction(hard, 'assist'), hard)
  assert.equal(advance(caseAction(caseAction(q, 'assist'), 'choose', 0), true).answers[9], false)
})

test('mini sets use 3 texts or 5 expressions, can retry, and do not unlock story clears or overwrite conversation memory', () => {
  const p = emptyProfile()
  const docs = readingDeck(p, day)
  const items = usageDeck(p, day)
  assert.equal(docs.length, 3)
  assert.equal(items.length, 5)
  let r = usageRound(items)
  assert.deepEqual([...r.steps[0].order].sort(), [0, 1, 2, 3])
  for (const i of [3, 2, 1]) {
    r = caseAction(r, 'choose', i)
    assert.equal(r.selected, i)
    r = caseAction(r, 'retry')
  }
  r = advance(caseAction(r, 'choose', 0), true)
  assert.equal(r.answers[0], false)
  while (r.at < r.steps.length) r = advance(caseAction(r, 'choose', 0), true)
  const one = finish(p, r, day)
  assert.equal(one.usage[items[0].id].rank, 0)
  assert.equal(usageDeck(one, day)[0], items[0])
  assert.equal(one.xp, 10)
  assert.equal(Object.keys(one.usage).length, 5)
  const two = finish(one, finished(readingRound(docs)), day)
  assert.equal(two.xp, 20)
  assert.deepEqual(two.done, [])
  assert.deepEqual(two.files, {})
  assert.deepEqual(two.memory, {})
  assert.deepEqual(two.usage, one.usage)
  assert.equal(Object.keys(two.readings).length, 3)
  const done = finish(finish(two, finished(usageRound(all)), day), finished(readingRound(advanced)), day)
  assert.ok(readingDeck(done, day, docs).every((l) => !docs.includes(l)))
  assert.ok(usageDeck(done, day, items).every((t) => !items.includes(t)))
  assert.equal(advancedBadges(done)[1][3], 12)
})

test('old and new daily XP can each be earned once and N1 badges never spend prior achievements', () => {
  const legacy = emptyProfile()
  for (const key of ['readings', 'usage', 'advancedDays']) delete legacy[key]
  legacy.saved = ['54-0']
  const oldDaily = dailyFile(day)
  const n1Daily = dailyFile(day, 'n1')
  assert.equal(new Set(advanced.map((_, i) => dailyFile(addDays(day, i), 'n1'))).size, 12)
  const p1 = finish(legacy, complete(oldDaily, true), day)
  const p2 = finish(p1, complete(n1Daily, true), day)
  assert.deepEqual(p2.fileDays, [day])
  assert.deepEqual(p2.advancedDays, [day])
  assert.equal(p2.xp, 140)
  assert.deepEqual(caseBadges(p2), caseBadges(p1))
  assert.equal(p2.saved[0], '54-0')
  const replay = finish(p2, complete(n1Daily, true), day)
  assert.equal(replay.xp, p2.xp + 30)
  let current = legacy
  for (let i = 0; i < 12; i++) {
    const date = addDays(day, i)
    const r = complete(dailyFile(date, 'n1'), true)
    assert.equal(caseReward(current, r, date).completed, i === 11)
    current = finish(current, r, date)
  }
  assert.equal(fileProgress(current), 0)
  assert.equal(allProgress(current), 12)
  assert.equal(fileProgress(current, 'n1'), 12)
  assert.equal(current.xp, 12 * 70 + 20)
  assert.ok(caseBadges(current).every((b) => b[3] === 0))
  assert.equal(advancedBadges(current).length, 4)
  assert.ok(advancedBadges(current).every((b) => b[3] >= b[4] && existsSync('public/art/' + b[0] + '.webp')))
  assert.ok(badges(current, day).every((b) => b[4] > 0))
  for (const l of episodes) current = finish(current, complete(l, true), day)
  assert.equal(allProgress(current), 24)
  assert.ok(caseBadges(current).every((b) => b[3] === b[4]))
})

import { assertReplyBalance } from './story-replies.js'

test('N1 story reply lengths are balanced independently of listening, memos and usage', () => {
  assertReplyBalance(advanced)
})

test('a flashcard, a memo and a usage exercise never reschedule each other or the spoken task', () => {
  const l = advanced[0]
  const t = l.turns[2]
  const initial = finish(emptyProfile(), complete(l, false, [8, 9]), day)
  const usage = finish(initial, finished(usageRound([t]), [0]), day)
  const card = finish(usage, finished(startRound('flash', [t])), day)
  assert.equal(card.skillMemory[t.id].speak.due, day)
  assert.equal(card.skillMemory[t.id].flash.due, addDays(day, 1))
  assert.deepEqual(card.readings[67], { rank: 0, due: day, solved: false })
  assert.deepEqual(card.usage[t.id], { rank: 0, due: day, solved: false })
  const read = finish(card, finished(readingRound([l])), day)
  assert.deepEqual(read.skillMemory, card.skillMemory)
  assert.deepEqual(read.usage, card.usage)
  assert.deepEqual(read.readings[67], { rank: 1, due: addDays(day, 1), solved: true })
})
