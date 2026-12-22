import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { balanceProblems, lessonProblems, plain } from '../scripts/core-check.js'
import { sceneProblems } from '../scripts/scene-check.js'
import { secrets } from '../scripts/scene-secrets.js'
import { core, stepSize, units } from '../src/core/index.js'
import { lessons, mainPath, turns } from '../src/course.js'
import { advance, caseAction } from '../src/field.js'
import { kanaAudio, kanaIds, kanaRound, kanaSets, kanaSounds, kanaStars, lookalikes } from '../src/kana.js'
import { forOlderService, profileData, recordFormat } from '../src/progress.js'
import { readings } from '../src/readings.js'
import { romaji } from '../src/romaji.js'
import { scenes } from '../src/scenes.js'
import { questions, themes, topics, writing } from '../src/aiTasks.js'
import {
  completeKana,
  completeStudio,
  dueSkills,
  emptyProfile,
  finish,
  recommended,
  reviewDeck,
  startRound,
  studioKinds,
} from '../src/study.js'

const today = '2026-12-22'
const voice = new Set(readdirSync('public/voice'))

test('64 step-by-step lessons cover N5 to N2 and follow every authoring rule', () => {
  assert.deepEqual(core.flatMap(lessonProblems), [])
  assert.deepEqual(
    core.map((l) => l.number),
    Array.from({ length: 64 }, (_, i) => 79 + i),
  )
  const count = (level) => core.filter((l) => l.level === level).length
  assert.deepEqual(['N5', 'N4', 'N3', 'N2'].map(count), [24, 20, 12, 8])
  for (const level of ['N5', 'N4', 'N3', 'N2'])
    assert.deepEqual(balanceProblems(core.filter((l) => l.level === level)), [])
  assert.equal(new Set(core.map((l) => l.title)).size, 64)
  assert.deepEqual(
    units.flatMap((u) => u.lessons),
    core,
  )
  assert.ok(units.every((u) => u.lessons.every((l) => l.level === u.level)))
  assert.ok(core.every((l) => mainPath.includes(l)))
})

test('every new word, example, line, gap sentence and kana has its recording', () => {
  for (const l of core) {
    const ids = [
      ...l.words.map((_, i) => 'w' + i),
      ...l.point.examples.map((_, i) => 'e' + i),
      ...l.turns.flatMap((_, i) => [i + 'q', i + 'a', i + 'b']),
    ]
    for (const id of ids) assert.ok(voice.has(l.number + '-' + id + '.mp3'), l.number + '-' + id)
  }
  assert.equal(kanaSounds.length, 101)
  for (const sound of kanaSounds) assert.ok(voice.has(kanaAudio(sound) + '.mp3'), sound)
  // Romaji is an extra for beginners. It must be plain letters only.
  assert.ok(romaji['79-0q'].startsWith('hajimemashite'))
  for (const [id, text] of Object.entries(romaji)) assert.match(text, /^[a-z' ,-]+$/, id)
})

test('a step lesson mixes six kinds of exercise without repeating one twice in a row', () => {
  for (const l of core) {
    const r = startRound('lesson', l.turns, l.number)
    assert.equal(r.steps.length, 13)
    assert.equal(new Set(r.steps.map((s) => s.mode)).size, 6)
    r.steps.slice(1).forEach((s, i) => assert.notEqual(s.mode, r.steps[i].mode))
    for (const s of r.steps) {
      const t = turns.find((x) => x.id === s.id)
      assert.deepEqual(
        [...s.order].sort((a, b) => a - b),
        Array.from({ length: stepSize(t, s.mode) }, (_, i) => i),
      )
    }
  }
})

test('word matching allows one slip, survives a reload and reschedules only what was practised', () => {
  const l = core[0]
  const play = (slips) => {
    let r = startRound('lesson', l.turns, l.number)
    for (const n of slips) r = caseAction(r, 'pair', [n, (n + 1) % 6])
    for (let i = 0; i < 6; i++) {
      r = caseAction(r, 'pair', [i, i])
      const saved = profileData({ ...emptyProfile(), level: 'N5', record: r })
      assert.deepEqual(saved.record, r)
    }
    assert.equal(r.selected, 0)
    assert.equal(caseAction(r, 'pair', [0, 0]), r)
    return advance(r, true).answers[0]
  }
  assert.equal(play([]), true)
  assert.equal(play([2]), true)
  assert.equal(play([2, 3]), false)
  let r = startRound('lesson', l.turns, l.number)
  while (r.at < r.steps.length) r = advance(r, r.steps[r.at].mode !== 'blank')
  const p = finish({ ...emptyProfile(), level: 'N5' }, r, today)
  assert.deepEqual(p.done, [79])
  assert.equal(p.xp, 30)
  assert.deepEqual(dueSkills(p, l.turns[0], today), ['blank'])
  assert.ok(p.skillMemory['79-0'].match && !p.skillMemory['79-1'].match)
  assert.deepEqual(profileData(JSON.parse(JSON.stringify(p))), p)
  assert.equal(recommended(p, today).number, 80)
  for (const kind of ['blank', 'match']) {
    const deck = reviewDeck(p, today, kind)
    assert.ok(deck.length && deck.every((t) => t.core && stepSize(t, kind)))
    const round = startRound(kind, deck)
    assert.deepEqual(profileData({ ...p, record: round }).record, round)
  }
})

test('a different word order is a second chance in step lessons, and a miss in the stories', () => {
  const play = (id, tries) => {
    const t = turns.find((x) => x.id === id)
    let r = startRound('order', [t])
    const wrong = [...t.chunks.keys()].reverse()
    for (let n = 0; n < tries; n++) {
      for (const i of wrong) r = caseAction(r, 'add', i)
      r = caseAction(r, 'check')
      assert.equal(r.selected, 1)
      assert.deepEqual(profileData({ ...emptyProfile(), record: r }).record, r)
      r = caseAction(r, 'retry')
    }
    for (const i of t.chunks.keys()) r = caseAction(r, 'add', i)
    return advance(caseAction(r, 'check'), true).answers[0]
  }
  assert.deepEqual([0, 1, 2].map((n) => play('80-1', n)), [true, true, false])
  assert.deepEqual([0, 1].map((n) => play('55-0', n)), [true, false])
  let hint = startRound('order', [turns.find((x) => x.id === '80-1')])
  hint = caseAction(hint, 'assist')
  assert.equal(advance(hint, true).answers[0], false)
})

test('a chosen subject never reorders the step course', () => {
  for (const studyTopic of ['auto', 'audit', 'finance', 'office'])
    assert.equal(recommended({ ...emptyProfile(), level: 'N5', studyTopic }, today).number, 79)
})

test('kana sets keep the best result and every question has four different sounds', () => {
  assert.equal(kanaIds.length, 34)
  assert.equal(new Set(kanaIds).size, 34)
  assert.equal(kanaSets.k[0].letters[0].kana, 'ア')
  for (const set of [...kanaSets.h, ...kanaSets.k]) {
    const round = kanaRound(set)
    assert.equal(round.length, 10)
    for (const q of round) {
      assert.equal(new Set(q.options.map((o) => o.sound)).size, 4, set.id)
      assert.ok(q.options.includes(q.right))
    }
  }
  const letters = [...kanaSets.h, ...kanaSets.k].flatMap((s) => s.letters.map((l) => l.kana))
  assert.ok(lookalikes.every(([a, b, tip]) => letters.includes(a) && letters.includes(b) && tip))
  assert.deepEqual([4, 8, 10].map(kanaStars), [1, 2, 3])
  let p = completeKana(emptyProfile(), today, 'h-a', 8)
  assert.deepEqual([p.kana['h-a'], p.xp, p.days[today]], [2, 20, 20])
  p = completeKana(p, today, 'h-a', 5)
  assert.deepEqual([p.kana['h-a'], p.xp], [2, 30])
  assert.equal(completeKana(p, today, 'x-a', 10), p)
  assert.deepEqual(profileData(p), p)
})

test('AI practice earns XP once a day per kind and stores no text', () => {
  let p = completeStudio(emptyProfile(), today, 'talk')
  assert.equal(p.xp, 10)
  p = completeStudio(p, today, 'talk')
  assert.deepEqual([p.xp, p.ai.talk], [10, { day: today, count: 2 }])
  assert.equal(completeStudio(p, '2026-12-23', 'talk').xp, 20)
  assert.equal(completeStudio(p, today, 'write').xp, 20)
  assert.equal(completeStudio(p, today, 'chat'), p)
  assert.deepEqual(profileData(p), p)
  for (const bad of [{ talk: { day: today, count: 0 } }, { talk: { day: today, count: 1, text: 'x' } }, { chat: {} }])
    assert.throws(() => profileData({ ...p, ai: bad }))
})

test('a service from before this update still stores the older part of a record', () => {
  let p = finish({ ...emptyProfile(), level: 'N5' }, { ...startRound('lesson', core[0].turns, 79), answers: Array(13).fill(true) }, today)
  p = { ...completeStudio(completeKana(p, today, 'h-a', 10), today, 'ask'), done: [1, 55, 79], saved: ['1-0', '80-1'] }
  const { profile, trimmed } = forOlderService(p)
  assert.ok(trimmed)
  assert.deepEqual([profile.level, profile.done, profile.saved], ['N4', [1, 55], ['1-0']])
  assert.ok(!('kana' in profile) && !('ai' in profile) && !Object.keys(profile.memory).length)
  assert.equal(profile.xp, p.xp)
  const old = { ...emptyProfile(), done: [1], saved: ['55-0'] }
  assert.deepEqual(forOlderService(old), { profile: old, trimmed: false })
  // The first account services also had no review dates for separate skills.
  const card = { rank: 0, due: today }
  const skills = { ...old, memory: { '55-0': card }, skillMemory: { '55-0': { listen: card } } }
  assert.deepEqual([old, skills, p].map(recordFormat), [1, 2, 3])
  assert.deepEqual(forOlderService(skills, 1).profile, { ...old, memory: { '55-0': card } })
  const drill = { ...old, record: startRound('reply', [turns.find((t) => t.id === '55-0')]) }
  assert.equal(recordFormat(drill), 2)
  assert.equal(forOlderService(drill, 1).profile.record, null)
  assert.deepEqual(forOlderService(drill, 2).profile, drill)
})

test('Chinese support covers every choice, and added readings change nothing but readings', () => {
  for (const t of turns) {
    assert.equal(t.choicesZh?.length, 3, t.id)
    assert.equal(t.alternativesZh?.length, 2, t.id)
    assert.ok(t.intentZh, t.id)
    for (const s of [...t.choicesZh, ...t.alternativesZh]) assert.ok(s.trim(), t.id)
  }
  for (const [text, marked] of Object.entries(readings)) assert.equal(plain(marked), text)
  for (const l of lessons.slice(0, 66).filter((l) => ['N4', 'N3'].includes(l.level)))
    for (const t of l.turns)
      for (const s of [...t.choices, ...t.alternatives, t.intent])
        if (/[一-龥々]/.test(s)) assert.ok(readings[s], t.id + ' ' + s)
})

test('conversation scenes and writing tasks are complete and never contain a mystery answer', () => {
  assert.deepEqual(sceneProblems(scenes, secrets), [])
  assert.ok(scenes.length >= 30)
  for (const level of ['N5', 'N4', 'N3', 'N2', 'N1']) {
    assert.ok(scenes.some((s) => s.level === level))
    assert.ok(writing.filter((w) => w.level === level).length >= 2)
  }
  const files = ['scenes', 'aiTasks', 'studio', 'studioTalk', 'studioRooms'].map((n) =>
    readFileSync('src/' + n + (existsSync('src/' + n + '.js') ? '.js' : '.jsx'), 'utf8'),
  )
  for (const secret of Object.values(secrets)) assert.ok(files.every((f) => !f.includes(secret.slice(0, 20))))
  assert.ok(files.every((f) => !f.includes('scene-secrets')))
  assert.ok(themes.length >= 12 && topics.length >= 16 && questions.length >= 8)
  assert.equal(studioKinds.length, 9)
})
