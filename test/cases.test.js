import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { arcs, company, people } from '../src/cases.js'
import { lessons, stages, turns } from '../src/course.js'
import {
  caseSteps,
  caseAction,
  advance,
  caseReward,
  caseBadges,
  caseNumber,
  episodes,
  track,
  caseLink,
  routeNext,
  dailyFile,
  fileProgress,
} from '../src/field.js'
import { startRound, finish, emptyProfile, addDays, reviewDeck } from '../src/study.js'
const day = '2026-12-20'
const furigana = /[一-龥々]+\([ぁ-んー]+\)/g
function completed(l, hard = false, failed = []) {
  const r = startRound('lesson', l.turns, l.number, hard)
  return { ...r, at: r.steps.length, answers: r.steps.map((_, i) => !failed.includes(i)) }
}

test('the group, subsidiaries, characters and previously shared lesson IDs stay consistent', () => {
  assert.deepEqual(
    company.functions.map(([x]) => x),
    ['内部監査', '経営企画', 'IT支援'],
  )
  assert.match(company.ja, /日本本社と各地の完全子会社/)
  assert.match(people.wasureta.role, /印刷ベトナム · 社長/)
  assert.match(people.wasureta.profile, /50代/)
  assert.ok(
    lessons.filter((l) => l.focus).every((l) => l.turns.every((t) => t.role === people.wasureta.name)),
  )
  assert.equal(Object.keys(people).length, 7)
  assert.equal(episodes.length, 12)
  assert.deepEqual(
    Object.keys(arcs).map((id) => track(id).length),
    [7, 2, 3],
  )
  assert.deepEqual(
    track('port')[0].turns.map((t) => t.speaker),
    ['president', 'two', 'one'],
  )
  assert.deepEqual(
    track('visit')[0].turns.map((t) => t.speaker),
    ['kurosawa', 'two', 'kurosawa'],
  )
  assert.ok(track('press').every((l) => l.turns.every((t) => t.speaker === 'wasureta')))
  for (let i = 0; i < episodes.length; i++) {
    const l = episodes[i]
    assert.equal(l.number, i + 55)
    assert.equal(lessons[l.number - 1], l)
    assert.equal(track(l.arc)[caseNumber(l) - 1], l)
    assert.equal(caseLink(l), 'cases/' + l.arc + '/' + l.number)
    assert.equal(l.document.length, 4)
    assert.equal(l.stamp.length, 2)
    assert.ok(l.documentZh && l.sceneZh && stages.includes(l.level))
    assert.doesNotMatch([l.scene, l.title, ...l.document, ...l.stamp].join(''), /[喺嘅啱唔佢哋]/)
    assert.ok(existsSync('public/art/' + l.location + '.webp'))
    for (const t of l.turns) {
      assert.ok(existsSync('public/art/' + t.speaker + '.webp'))
      assert.equal(t.role, people[t.speaker].name)
      assert.equal(t.chunks.join(''), t.reply)
      assert.ok(t.chunks.length >= 3)
      assert.equal(new Set(t.chunks).size, t.chunks.length)
      assert.equal(new Set(t.feedback).size, 2)
      assert.ok(t.reactionZh && t.feedbackZh.length === 2 && t.feedbackZh.every(Boolean))
      assert.doesNotMatch(t.reaction.replace(furigana, ''), /[()一-龥々]/)
      assert.doesNotMatch(
        [t.prompt, t.reply, t.intent, ...t.choices, ...t.alternatives, t.reaction, ...t.feedback, t.tip].join(
          '',
        ),
        /[嘅佢喺唔咗哋]/,
      )
      for (const side of ['q', 'a', 'w', 'x', 'r'])
        assert.ok(statSync('public/voice/' + t.id + side + '.mp3').size > 4000)
    }
  }
  for (const [id] of caseBadges(emptyProfile())) assert.ok(existsSync('public/art/' + id + '.webp'))
})

test('challenge mode requires a spoken reply before choices and each assembly starts out of order', () => {
  for (const l of episodes)
    for (const hard of [true, false]) {
      const steps = caseSteps(l, hard)
      assert.equal(steps.length, 10)
      assert.deepEqual(
        steps.slice(0, 9).map((s) => s.mode),
        Array(3)
          .fill(hard ? ['listen', 'speak', 'reply'] : ['listen', 'reply', 'speak'])
          .flat(),
      )
      assert.equal(steps[9].mode, 'order')
      for (const step of steps) {
        const count = step.mode === 'order' ? turns.find((t) => t.id === step.id).chunks.length : 3
        const sorted = Array.from({ length: count }, (_, i) => i)
        assert.deepEqual(step.order.slice().sort(), sorted)
        if (step.mode === 'order') assert.notDeepEqual(step.order, sorted)
      }
    }
})

test('misses, retries and an unfinished puzzle survive serialization without regaining first-attempt credit', () => {
  const l = episodes[0]
  let r = startRound('lesson', l.turns, l.number)
  assert.equal(caseAction(r, 'choose', 4), r)
  r = caseAction(r, 'choose', 1)
  assert.equal(caseAction(r, 'choose', 0), r)
  r = JSON.parse(JSON.stringify(r))
  r = caseAction(r, 'retry')
  assert.equal(caseAction(r, 'choose', 1), r)
  r = caseAction(r, 'choose', 2)
  r = caseAction(r, 'retry')
  r = caseAction(r, 'choose', 0)
  assert.equal(r.selected, 0)
  r = advance(r, true)
  assert.deepEqual(r.answers, [false])
  assert.equal(r.misses, undefined)
  while (r.at < 9) r = advance(r, true)
  const puzzle = r.steps[r.at]
  r = caseAction(r, 'add', puzzle.order[0])
  assert.equal(caseAction(r, 'add', puzzle.order[0]), r)
  assert.equal(caseAction(r, 'check'), r)
  assert.equal(caseAction(r, 'add', 78), r)
  r = JSON.parse(JSON.stringify(r))
  r = caseAction(r, 'remove', puzzle.order[0])
  assert.deepEqual(r.input, [])
  // Some shuffled orders are natural Japanese too, so the wrong one is not left to chance.
  for (const i of puzzle.order.slice().sort().reverse()) r = caseAction(r, 'add', i)
  r = caseAction(r, 'check')
  assert.equal(r.selected, 1)
  r = caseAction(r, 'retry')
  assert.deepEqual(r.input, [])
  for (const i of puzzle.order.slice().sort()) r = caseAction(r, 'add', i)
  r = caseAction(r, 'check')
  assert.equal(r.selected, 0)
  r = advance(r, true)
  assert.equal(r.answers.at(-1), false)
  assert.equal(caseReward(emptyProfile(), r, day).choices, 5)
  const p = finish(emptyProfile(), r, day)
  assert.equal(p.files[l.number].stars, 2)
  assert.equal(p.memory['55-0'].due, day)
  assert.equal(p.memory[puzzle.id].rank, 0)
  assert.equal(p.record, null)
  assert.ok(reviewDeck(p, day, 'listen').some((t) => t.id === '55-0'))
})

test('puzzle hint and spoken self-assessment affect different totals', () => {
  const l = episodes[0]
  const r = completed(l)
  const before = { ...r, at: 9, answers: r.answers.slice(0, -1) }
  const assisted = advance(caseAction(before, 'assist'), true)
  const review = caseReward(emptyProfile(), assisted, day)
  assert.deepEqual([review.choices, review.spoken, review.stars], [6, 3, 2])
  const unspoken = caseReward(emptyProfile(), completed(l, false, [2, 5, 8]), day)
  assert.deepEqual([unspoken.choices, unspoken.spoken, unspoken.stars], [7, 0, 2])
  assert.equal(caseReward(emptyProfile(), completed(l, false, [0, 1, 3]), day).stars, 1)
})

test('an old profile can earn daily, practice, hard mode and route awards once without changing prior records', () => {
  const daily = dailyFile(day)
  const old = { ...emptyProfile(), xp: 155, marks: { 49: 2 }, done: [1, 49], saved: ['1-1'], gold: [49] }
  delete old.files
  delete old.fileDays
  const good = completed(daily, false, [0])
  const normal = finish(old, good, day)
  assert.equal(normal.xp, 155 + 30 + 10 + 15)
  assert.equal(normal.files[daily.number].stars, 2)
  assert.deepEqual(normal.fileDays, [day])
  const perfect = completed(daily, true)
  const hard = finish(normal, perfect, day)
  assert.equal(hard.xp, normal.xp + 30 + 5 + 10)
  assert.equal(hard.files[daily.number].gold, true)
  assert.deepEqual(hard.gold, [49])
  assert.deepEqual(hard.saved, ['1-1'])
  assert.deepEqual(hard.marks, { 49: 2 })
  const retry = finish(hard, good, day)
  assert.equal(retry.xp, hard.xp + 30)
  assert.equal(retry.files[daily.number].stars, 3)
  assert.equal(retry.files[daily.number].gold, true)
  assert.equal(retry.done.length, 3)
  assert.equal(caseReward(retry, perfect, day).bonus, 0)
  const nextDate = addDays(day, 1)
  assert.notEqual(dailyFile(nextDate), daily)
  assert.equal(caseReward(retry, completed(dailyFile(nextDate)), nextDate).daily, true)
  assert.equal(new Set(episodes.map((_, i) => dailyFile(addDays(day, i)).number)).size, episodes.length)
})

test('all 12 episodes award three route badges and one final medal, once and independently of order', () => {
  let p = emptyProfile()
  for (const arc of Object.keys(arcs)) {
    const ls = track(arc)
    assert.equal(routeNext(p, arc), ls[0])
    for (const [i, l] of [...ls].reverse().entries()) {
      const r = completed(l, true)
      const reward = caseReward(p, r, day)
      assert.equal(reward.completed, i === ls.length - 1)
      p = finish(p, r, day)
      assert.equal(fileProgress(p, arc), i + 1)
      assert.equal(caseReward(p, r, day).bonus, 0)
    }
    assert.equal(routeNext(p, arc), ls[0])
  }
  assert.equal(fileProgress(p), 12)
  assert.equal(p.xp, 12 * (30 + 15 + 10) + 15 + 3 * 20)
  assert.ok(caseBadges(p).every(([, , , x, y]) => x === y))
  const flash = startRound('flash', [episodes[0].turns[0]])
  const q = finish(p, { ...flash, answers: [true] }, day)
  assert.deepEqual(q.files, p.files)
  assert.equal(q.xp, p.xp + 10)
})

import { calls, callEnd, callTurn, completeCall } from '../src/calls.js'
test('all five calls cover a confident path, a follow-up, two endings and local bilingual audio', () => {
  assert.equal(Object.keys(calls).length, 5)
  for (const [id, c] of Object.entries(calls)) {
    assert.ok(people[id] && arcs[c.arc] && c.brief && c.zh)
    assert.equal(c.lines.length, 5)
    assert.equal(c.ends.length, 2)
    const paths = new Set()
    for (let mask = 0; mask < 8; mask++) {
      const a = []
      for (let i = 0; i < 3; i++) {
        paths.add(callTurn(id, a).id)
        a.push(Boolean(mask & (1 << i)))
      }
      assert.equal(callTurn(id, a), null)
      assert.equal(callEnd(a), a[2] && (a[0] || a[1]) ? 0 : 1)
    }
    assert.equal(paths.size, 5)
    for (const t of c.lines) {
      assert.ok(t.prompt && t.reply && t.meaning && t.zh && t.check)
      for (const side of ['q', 'a']) assert.ok(existsSync('public/voice/' + t.id + side + '.mp3'))
      assert.doesNotMatch((t.prompt + t.reply).replace(furigana, ''), /[一-龥々()]/)
    }
    for (const [i, [line, zh]] of c.ends.entries()) {
      assert.ok(line && zh)
      assert.doesNotMatch(line.replace(furigana, ''), /[一-龥々()]/)
      assert.ok(existsSync('public/voice/phone-' + id + '-end' + i + '.mp3'))
    }
  }
})
test('phone XP is once per person and date without changing a lesson in progress or its score', () => {
  let p = { ...emptyProfile(), record: startRound('lesson', episodes[0].turns, 55) }
  const original = p.record
  const low = [false, false, false]
  const perfect = [true, true, true]
  assert.equal(completeCall(p, 'two', [true, true], day), p)
  assert.equal(completeCall(p, 'toString', perfect, day), p)
  for (const k of Object.keys(calls)) {
    p = completeCall(p, k, low, day)
    assert.equal(p.calls[k].best, 0)
    p = completeCall(p, k, perfect, day)
    p = completeCall(p, k, low, day)
    assert.equal(p.calls[k].best, 3)
  }
  assert.equal(p.xp, 50)
  assert.equal(p.days[day], 50)
  assert.deepEqual(p.done, [])
  assert.equal(p.record, original)
  const tomorrow = addDays(day, 1)
  const later = completeCall(p, 'lin', perfect, tomorrow)
  assert.equal(later.xp, 60)
  assert.equal(later.days[tomorrow], 10)
})
test('the 36 field terms all have pronunciation, local audio and optional Cantonese help', () => {
  const terms = episodes.flatMap((l) => l.turns)
  assert.equal(terms.length, 36)
  assert.equal(new Set(terms.map((t) => t.word[0])).size, terms.length)
  for (const t of terms) {
    const [jp, ja, zh] = t.word
    assert.ok(ja && zh && ja !== zh)
    assert.doesNotMatch(jp.replace(furigana, ''), /[()一-龥々]/)
    assert.ok(statSync('public/voice/' + t.id + 'v.mp3').size > 3000)
  }
})

import { assertReplyBalance } from './story-replies.js'
import { profileData } from '../src/progress.js'

test('N4–N2 story replies cannot be picked by choosing the longest or shortest sentence', () => {
  assertReplyBalance(episodes)
})

test('saving at speech, selection and wrong feedback preserves both paths and the first miss', () => {
  const reopen = (r) => {
    const saved = profileData(JSON.parse(JSON.stringify({ ...emptyProfile(), record: r })))
    assert.equal(saved.record.answers.length, saved.record.at)
    assert.deepEqual(saved.record, r)
    return saved.record
  }
  for (const lesson of [55, 67]) {
    for (const said of [false, true]) {
      const r = startRound('lesson', lessons[lesson - 1].turns, lesson, true)
      const speak = reopen(advance(caseAction(r, 'choose', 0), true))
      assert.equal(speak.steps[speak.at].mode, 'speak')
      const reply = reopen(advance(speak, said))
      assert.equal(reply.steps[reply.at].mode, 'reply')
      const wrong = reopen(caseAction(reply, 'choose', 2))
      const retry = reopen(caseAction(wrong, 'retry'))
      assert.equal(caseAction(retry, 'choose', 2), retry)
      assert.deepEqual(retry.steps[2].order, r.steps[2].order)
      const next = reopen(advance(caseAction(retry, 'choose', 0), true))
      assert.deepEqual(next.answers, [true, said, false])
      assert.equal(next.misses, undefined)
    }
  }
})

test('first guided episode: two retries and an unspoken answer score 5/7 and 2/3', () => {
  let round = startRound('lesson', episodes[0].turns, 55)
  for (let i = 0; i < 2; i++) {
    round = caseAction(round, 'choose', 1)
    round = advance(caseAction(caseAction(round, 'retry'), 'choose', 0), true)
  }
  round = advance(round, false)
  while (round.at < round.steps.length) round = advance(round, true)
  const result = caseReward(emptyProfile(), round, day)
  assert.deepEqual([result.choices, result.total, result.spoken, result.stars], [5, 7, 2, 2])
})

test('every N4–N2 story can preview three original bilingual vocabulary tracks', () => {
  // An audit of these stories found no true N4 episode. Beginners start with the step course.
  assert.ok(episodes.every((l) => ['N3', 'N2'].includes(l.level)))
  assert.equal(episodes.length, 12)
  for (const l of episodes) {
    assert.equal(l.turns.length, 3)
    for (const t of l.turns) {
      assert.equal(t.word.length, 3)
      assert.doesNotMatch(t.word[0].replace(/[一-龥々]+\([ぁ-んー]+\)/g, ''), /[一-龥々]/)
      assert.ok(t.word.every(Boolean) && !t.word.join('').includes(t.zh))
      assert.ok(statSync('public/voice/' + t.id + 'v.mp3').size > 3000)
    }
  }
})
