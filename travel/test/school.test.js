import test from 'node:test'
import assert from 'node:assert/strict'
import { levels, plain, kana } from '../src/content.js'
import { fresh, readProgress, xp, streak, plus, start, updateRun } from '../src/game.js'
import { index } from '../src/content.js'
import { units, cards, schoolAudio, words, grammar } from '../src/school/course.js'
import {
  task,
  question,
  validStep,
  modeList,
  typedCorrect,
  randomExam,
  form,
  series,
} from '../src/school/questions.js'
import {
  begin,
  respond,
  advance,
  dueList,
  earnOutfit,
  bossOpen,
  finishBoard,
  planDay,
  record,
  claim,
  dailyGoals,
  weakItems,
} from '../src/school/engine.js'
import { addNote, removeNote } from '../src/school/notebook.js'
import { startExam, examChange, submitExam, examStats, timedOut } from '../src/school/exams.js'
const day = '2026-12-31'
const stamp = Date.parse(day + 'T08:00:00Z')
const roundtrip = (p) => readProgress(JSON.parse(JSON.stringify(p)))
const w = words[0].key,
  g = grammar[0].key
test('five complete courses, four-choice questions, unique audio and unambiguous tile models', () => {
  assert.equal(new Set(schoolAudio.map((x) => x.key)).size, 1582)
  assert.equal(new Set(words.map((w) => w.text)).size, 500)
  assert.equal(Object.keys(cards).length, 905)
  for (const l of levels) {
    const grade = units.filter((u) => u.level === l)
    assert.equal(grade.length, 10)
    for (const u of grade) {
      assert.equal(u.words.length, 10)
      assert.equal(u.grammar.length, 2)
      for (const x of [...u.grammar, u.reading, u.listening]) {
        assert.ok(x.ask && x.note && x.jp && x.options.every(Boolean), x.key)
        assert.equal(new Set(x.options.map(plain)).size, 4)
        if (x.chunks) {
          assert.ok(x.chunks.length >= 3 && x.chunks.every(Boolean))
          assert.equal(x.ask.replace('＿＿', x.options[0]), x.jp)
        }
      }
      for (const c of u.words) assert.ok(c.example.jp && c.example.zh && c.zh && c.text && c.reading)
    }
  }
  for (const x of schoolAudio) assert.doesNotMatch(kana(x.jp), /[一-龥々()~|0-9［］]/u, x.key)
})
test('every mode has stable questions and distractors through a save, no correct-order tile giveaways', () => {
  for (const c of Object.values(cards))
    for (const m of modeList(c.key)) {
      const t = task(m, c.key)
      assert.equal(validStep(t), true)
      const q = question(t)
      assert.deepEqual(question(structuredClone(t)), q)
      if (q.choices) {
        assert.equal(q.choices.length, m === 'clue' ? 2 : 4)
        assert.equal(new Set(q.choices.map(plain)).size, m === 'clue' ? 2 : 4, t.id + ':' + m)
        assert.equal(q.choices[q.correct], q.answer)
      }
      if (m === 'tiles')
        assert.notDeepEqual(
          q.order,
          c.chunks.map((_, i) => i),
        )
    }
  assert.equal(typedCorrect(words[0], '　センセイ '), true)
  assert.equal(typedCorrect(words[0], '先生'), false)
  assert.equal(typedCorrect(words[0], 'せんせ'), false)
})
test('v1 backup, unfinished Tokyo mission, custom cards and v2 sessions round trip without personal fields', () => {
  const p = updateRun(fresh(), start(index.t01))
  const old = structuredClone(p)
  old.version = 1
  old.level = 'N2'
  delete old.school
  const restored = roundtrip(old)
  assert.equal(restored.school.grade, 'N2')
  assert.deepEqual(restored.runs, p.runs)
  let next = addNote(restored, { jp: ' 海岸 ', kana: 'かいがん', zh: '海岸', email: 'unknown' }, stamp)
  assert.equal(next.school.notes[0].jp, '海岸')
  const id = next.school.notes[0].id
  assert.ok(!JSON.stringify(next).includes('unknown'))
  next = begin(next, 'notes', 'N2', day)
  next = respond(next, true, day)
  assert.deepEqual(roundtrip(next), next)
  const clean = removeNote(next, id)
  assert.deepEqual(roundtrip(clean), clean)
  assert.ok(!JSON.stringify(clean).includes('かいがん'))
  assert.equal(clean.school.work, null)
  assert.throws(() => addNote(clean, { jp: '', kana: '', zh: 'no' }, stamp))
  assert.throws(() => roundtrip({ ...p, version: 2, school: null }))
  assert.deepEqual(roundtrip({ ...p, school: { ...p.school, uid: 'bad', token: 'bad' } }), p)
})
test('recognition, writing, listening and speaking have separate due dates, no repeated farming', () => {
  let p = fresh()
  for (const a of [task('hear', w), task('talk', g)]) p = record(p, a, false, day)
  assert.equal(dueList(p, day).length, 2)
  for (const m of ['word', 'spell', 'yomi']) p = record(p, task(m, w), true, day)
  assert.equal(dueList(p, day).length, 2)
  const before = xp(p)
  p = record(p, task('word', w), true, day)
  assert.equal(xp(p), before)
  p = record(p, task('hear', w), true, day)
  assert.equal(dueList(p, day).length, 1)
  assert.equal(dueList(p, day)[0].mode, 'talk')
  const paid = xp(p)
  const fail = record(p, task('hear', w), false, day)
  assert.equal(xp(record(fail, task('hear', w), true, day)), paid)
  let date = day
  for (const n of [1, 3, 7, 14]) {
    date = plus(date, n)
    assert.ok(dueList(p, date).some((t) => t.mode === 'hear'))
    p = roundtrip(record(p, task('hear', w), true, date))
    assert.equal(
      dueList(p, date).some((t) => t.mode === 'hear'),
      false,
    )
  }
  assert.ok(weakItems(p).some((t) => t.mode === 'talk'))
})
function finish(p, correct = true) {
  let cap = 70
  while (!p.school.work.result && cap-- > 0) {
    const a = respond(p, correct, day)
    assert.equal(respond(a, !correct, day), a)
    assert.deepEqual(roundtrip(a), a)
    p = advance(a, day)
    assert.deepEqual(roundtrip(p), p)
  }
  assert.ok(cap > 0)
  return p
}
test('daily comes back on the exact missed skill, uses all grades and can be finished once for a bonus', () => {
  for (const grade of levels) {
    let p = fresh()
    p.school.grade = grade
    const wrong = task('hear', words.find((x) => x.level === grade).key)
    p = record(p, wrong, false, day)
    const plan = planDay(p, day)
    assert.equal(plan.length, 8)
    assert.ok(plan.some((x) => x.id === wrong.id && x.mode === wrong.mode))
    assert.ok(plan.some((x) => x.mode === 'talk'))
    p = finish(begin(p, 'today', grade, day))
    assert.ok(p.school.work.result)
    assert.equal(streak(p.days, day), 1)
    assert.equal(dueList(p, day).length, 0)
    assert.equal(advance(p, day), p)
    assert.equal(p.school.log[day].adventure, true)
  }
})
test('town bosses require two lesson sets, have three lives, grant a seal and coins, and stay replayable', () => {
  let p = fresh()
  assert.equal(bossOpen(p, 's502'), false)
  assert.throws(() => begin(p, 'boss', 's502', day))
  for (const unit of ['s501', 's502'])
    for (const part of series) {
      p = finish(begin(p, part, unit, day))
      assert.equal(p.school.work.result.stars, 3)
    }
  assert.ok(bossOpen(p, 's502'))
  const fail = finish(begin(p, 'boss', 's502', day), false)
  assert.equal(fail.school.work.scores.length, 3)
  assert.equal(fail.school.work.result.stars, 0)
  p = finish(begin(p, 'boss', 's502', day))
  assert.equal(p.school.work.result.stars, 3)
  assert.ok(p.school.coins >= 10)
  const bought = earnOutfit(p, 1)
  assert.equal(bought.school.wear, 1)
  assert.ok(bought.school.coins < p.school.coins)
  assert.equal(earnOutfit(bought, 1).school.coins, bought.school.coins)
  assert.deepEqual(roundtrip(bought), bought)
  assert.throws(() => earnOutfit(fresh(), 11))
})
test('matching records personal bests, correct pairs, mistakes, and one daily chest', () => {
  let p = finish(begin(fresh(), 'today', 'N5', day))
  const writes = units[0].words.slice(0, 4).map((word, i) => [word.key, i !== 2])
  for (const [id, ok] of writes) p = record(p, task('word', id), ok, day)
  p = finishBoard(p, 'N5', 'match', 230, day, true)
  assert.equal(p.school.scores['N5.match'], 230)
  assert.ok(dueList(p, day).some((x) => x.id === writes[2][0]))
  p = finishBoard(p, 'N5', 'match', 120, day, true)
  assert.equal(p.school.scores['N5.match'], 230)
  assert.ok(dailyGoals(p, day).every((g) => g.done))
  const next = claim(p, day)
  assert.ok(next.school.coins > p.school.coins)
  assert.equal(claim(next, day), next)
  assert.deepEqual(roundtrip(next), next)
})
test('mock, quick tests and subjects: balanced without duplicate questions, saved flags and timeout, skip stays unscored', () => {
  for (const level of levels)
    for (const type of Object.keys(form)) {
      const list = randomExam(level, type)
      assert.equal(
        list.length,
        form[type].reduce((x, y) => x + y, 0),
      )
      assert.ok(
        list.every((a) => validStep(a) && cards[a.id].level === level && question(a).choices.length === 4),
      )
      assert.equal(new Set(list.map((a) => a.id)).size, list.length)
    }
  let p = startExam(fresh(), 'N4', 'mock', stamp, true)
  const q = p.school.test
  assert.ok(!timedOut(q, stamp))
  const changed = examChange(p, 'choose', question(q.steps[0]).correct, stamp)
  p = examChange(changed, 'flag', null, stamp)
  p = examChange(p, 'go', 1, stamp)
  p = roundtrip(p)
  assert.equal(p.school.test.at, 1)
  assert.equal(p.school.test.flags[0], true)
  assert.equal(xp(p), 0)
  assert.equal(timedOut(p.school.test, q.end), true)
  assert.equal(examChange(p, 'choose', 2, q.end), p)
  p = submitExam(p, q.end)
  assert.equal(p.school.test, null)
  const report = p.school.history[0],
    stats = examStats(report)
  assert.equal(stats.ok, 1)
  assert.equal(stats.blank, q.steps.length - 1)
  assert.equal(Object.keys(p.school.memory).length, 1)
  assert.equal(submitExam(p, q.end), p)
  assert.deepEqual(roundtrip(p), p)
})
test('Japanese context and ★ questions align with 200 word items and 50 voiced dialogue models', async () => {
  const { usages, syntax } = await import('../src/school/course.js')
  assert.equal(Object.keys(usages).length, 200)
  assert.equal(Object.keys(syntax).length, 50)
  for (const u of units) {
    assert.equal(u.words.filter((w) => usages[w.key]).length, 4)
    assert.equal(u.grammar.filter((g) => syntax[g.key]).length, 1)
    for (const w of u.words) {
      const ctx = usages[w.key]
      if (!ctx) continue
      assert.equal(ctx.options[0], w.text)
      assert.equal(new Set(ctx.options).size, 4)
      assert.ok(ctx.ask.split('＿＿').length === 2 && ctx.note)
    }
    for (const g of u.grammar) {
      const split = syntax[g.key]
      if (!split) continue
      assert.equal(split.before + split.chunks.join('') + split.after, plain(g.jp))
      assert.equal(new Set(split.chunks).size, 4)
      const q = question(task('star', g.key))
      assert.equal(q.choices[q.correct], q.chunks[q.pos])
      assert.ok([1, 2].includes(q.pos))
    }
  }
  for (const grade of levels) {
    const sample = randomExam(grade, 'mock')
    assert.deepEqual(
      sample.map((t) => t.mode),
      [
        ...Array(5).fill('yomi'),
        ...Array(5).fill('context'),
        ...Array(5).fill('gap'),
        'star',
        'star',
        ...Array(4).fill('read'),
        ...Array(4).fill('listen'),
      ],
    )
    assert.equal(
      sample.some((t) => question(t).choices.some((opt) => /[嘅喺唔嘢咁]/.test(opt))),
      false,
    )
  }
})
test('longest/shortest choices stay below 35% per grade on all fixed four-choice skills', async () => {
  const { usages } = await import('../src/school/course.js')
  for (const grade of levels) {
    const group = units.filter((u) => u.level === grade)
    for (const [name, source] of Object.entries({
      reading: group.map((u) => u.reading),
      listening: group.map((u) => u.listening),
      grammar: group.flatMap((u) => u.grammar),
      usage: group.flatMap((u) => u.words.map((w) => usages[w.key]).filter(Boolean)),
    })) {
      for (const f of [Math.max, Math.min]) {
        const hits = source.reduce((all, x) => {
          const n = x.options.map((t) => Array.from(plain(t)).length)
          return all + (f(...n) === n[0] ? 1 / n.filter((i) => i === n[0]).length : 0)
        }, 0)
        assert.ok(hits / source.length <= 0.35, [grade, name, f.name, hits, source.length].join(' '))
      }
    }
  }
})
test('every random 5×5 trail is solvable and all twelve pairs have distinct meanings', async () => {
  const { newHunt, newMatch, newBoard, trace, tracedText, boardHit } =
    await import('../src/school/boards.js')
  let seed = 3902
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  assert.deepEqual(trace([0], 6), [0])
  assert.deepEqual(trace([4], 5), [4])
  assert.deepEqual(trace([0, 5], 0), [0])
  assert.deepEqual(trace([0, 5, 6, 1], 0), [0, 5, 6, 1])
  for (const grade of levels)
    for (let game = 0; game < 100; game++) {
      const { targets, tiles } = newHunt(grade, rng)
      assert.equal(tiles.length, 25)
      assert.equal(targets.length, 4)
      const cells = targets.flatMap((t) => t.cells)
      assert.equal(new Set(cells).size, cells.length)
      for (const t of targets) {
        assert.equal(cards[t.id].level, grade)
        assert.equal(tracedText(tiles, t.cells.reduce(trace, [])), t.text)
        assert.equal(validStep(task('yomi', t.id)), true)
      }
      const games = newMatch(grade, rng)
      assert.equal(new Set(games.flatMap(([side]) => side.map((k) => cards[k].zh))).size, 12)
      for (const [left, right] of games) {
        assert.deepEqual(new Set(left), new Set(right))
        assert.notDeepEqual(left, right)
      }
    }
  const failed = boardHit(newBoard(), 'a', false)
  const retry = boardHit(failed, 'a', true)
  assert.equal(retry.tries.a, false)
  assert.equal(retry.chain, 0)
  const good = boardHit(boardHit(retry, 'b', true), 'c', true)
  assert.equal(good.best, 2)
  assert.equal(good.points, 230)
})
test('daily invitations carry a reproducible test, not private notes, and keep the original result', async () => {
  const { challenge, challengeDay, served } = await import('../src/school/questions.js')
  const { orders, sweets } = await import('../src/school/cafe.js')
  for (const date of [
    '2026-02-29',
    '2026-12-32',
    '2026-1-9',
    '2001-07-02?uid=1',
    '__proto__',
    '2026-06-00',
  ]) {
    assert.equal(challengeDay(date), false)
    assert.throws(() => challenge('N1', date))
  }
  assert.equal(challengeDay('2028-02-29'), true)
  assert.throws(() => challenge('N9', day))
  assert.equal(orders.length, 40)
  assert.equal(sweets.length, 16)
  for (const c of orders) {
    for (let i = 0; i < 10; i++) {
      const { menu } = question(task('order', c.key))
      assert.ok([...c.tray, ...c.extras].every((s) => menu.includes(s)))
      assert.equal(new Set(menu).size, ['N4', 'N5'].includes(c.level) ? 4 : 6)
      assert.ok(menu.every((n) => sweets[n]))
      assert.equal(served(c, [...c.tray].reverse()), true)
      assert.equal(served(c, c.tray.slice(1)), false)
      assert.equal(served(c, [...c.tray, 0]), false)
    }
  }
  for (const grade of levels) {
    const steps = challenge(grade, day)
    assert.equal(steps.length, 10)
    assert.equal(new Set(steps.map((s) => s.id)).size, 10)
    assert.deepEqual(
      challenge(grade, day).map((s) => question(s)),
      steps.map((s) => question(s)),
    )
    assert.notDeepEqual(challenge(grade, plus(day, 1)), steps)
    const first = begin(fresh(), 'duel', grade, plus(day, 1), day)
    assert.deepEqual(first.school.work.steps, steps)
    const bad = structuredClone(first)
    bad.school.work.steps[0].seed++
    assert.throws(() => roundtrip(bad))
    let p = finish(first, false)
    assert.equal(p.school.treats.length, 0)
    p = finish(begin(p, 'duel', grade, day))
    assert.deepEqual(p.school.challenges[day + '.' + grade], { first: 0, best: 1250 })
    assert.deepEqual(p.school.treats, [day])
    const repeat = finish(begin(p, 'cafe', grade, day))
    assert.equal(repeat.school.work.result.sweet, undefined)
    assert.deepEqual(repeat.school.treats, [day])
  }
  let p = fresh()
  for (let n = 0; n < 17; n++) {
    const date = plus(day, n * 2)
    p = begin(p, 'cafe', 'N3', date)
    for (let i = 0; i < 5; i++) p = advance(respond(p, i < 3, date), date)
    assert.equal(p.school.work.result.sweet, n === 16 ? undefined : n)
    assert.equal(p.school.treats.length, Math.min(n + 1, 16))
    assert.deepEqual(roundtrip(p), p)
  }
})
test('hinting survives reload and locks one skill for review without leaking into another question', async () => {
  const { revealHint } = await import('../src/school/engine.js')
  for (const a of [
    task('hear', w),
    task('listen', units[0].listening.key),
    task('spell', w),
    task('order', 'c501l'),
  ]) {
    const next = task('word', w)
    let p = begin(fresh(), 'review', 'N5', day, [a, next])
    p = roundtrip(revealHint(p))
    assert.equal(p.school.work.hint, true)
    p = roundtrip(respond(p, true, day))
    assert.equal(p.school.work.checked, false)
    assert.equal(xp(p), 0)
    assert.equal(dueList(p, day)[0].mode, a.mode)
    p = roundtrip(advance(p, day))
    assert.ok(!p.school.work.hint)
    assert.equal(revealHint(p), p)
    p = roundtrip(respond(p, true, day, 2))
    assert.equal(p.school.work.picked, 2)
    assert.equal(p.school.work.checked, true)
    assert.equal(xp(p), 3)
    assert.equal(roundtrip(advance(p, day)).school.work.picked, undefined)
  }
})
test('classroom paste is atomic, edit preserves unrelated history, written and oral reviews are separate', async () => {
  const { parseList, saveList, editNote, noteReading } = await import('../src/school/notebook.js')
  const src = '  海岸 ｜ かいがん ｜ 海邊 \r\n音楽\tオンガク\t音樂\n\nかばん|袋\n挨拶｜打招呼'
  const { items, errors } = parseList(src, '一組', [])
  assert.equal(items.length, 4)
  assert.deepEqual(errors, [])
  assert.deepEqual(items.map(noteReading), ['かいがん', 'おんがく', 'かばん', ''])
  const p = roundtrip(saveList(fresh(), src, '一組', stamp))
  const [a, b] = p.school.notes
  assert.equal(a.deck, '一組')
  assert.equal(b.id, 'n' + (stamp + 1))
  assert.throws(() => saveList(p, 'A｜a\nA｜a', '一組', stamp))
  assert.throws(() => saveList(p, 'B｜b\n海岸｜海邊', '一組', stamp))
  assert.throws(() => saveList(p, 'B｜b\nC', '一組', stamp))
  assert.throws(() => saveList(p, 'B｜b\nC｜｜c｜余分', '一組', stamp))
  assert.equal(p.school.notes.length, 4)
  assert.ok(validStep(task('mineWrite', a.id), p.school.notes))
  assert.equal(validStep(task('mineWrite', p.school.notes[3].id), p.school.notes), false)
  let n = record(p, task('mineWrite', a.id), false, day)
  n = record(n, task('mine', a.id), true, day)
  n = record(n, task('mine', b.id), true, day)
  assert.deepEqual(
    dueList(n, day, 'N4').map((t) => t.mode),
    ['mineWrite'],
  )
  n = roundtrip(begin(n, 'notes', 'N4', day, [task('mineWrite', a.id)]))
  const renamed = roundtrip(editNote(n, a.id, { ...a, deck: '新組' }))
  assert.deepEqual(renamed.school.memory, n.school.memory)
  assert.deepEqual(renamed.school.work, n.school.work)
  const fixed = roundtrip(editNote(n, a.id, { ...a, kana: 'かいがんせん', jp: '海岸線' }))
  assert.equal(fixed.school.work, null)
  assert.deepEqual(Object.keys(fixed.school.memory), [b.id + '.mine'])
  assert.equal(roundtrip(removeNote(n, a.id)).school.memory[a.id + '.mineWrite'], undefined)
  const list = Array.from({ length: 300 }, (_, i) => '第' + i + '課｜課堂' + i).join('\n')
  const full = roundtrip(saveList(fresh(), list, '', stamp))
  assert.equal(full.school.notes.length, 300)
  assert.throws(() => saveList(full, '一｜1', '', stamp))
  assert.throws(() => editNote(n, a.id, b))
})
test('75 verb transformations include honorifics, causatives and mixed kanji, belts need 4/5 and pay once', async () => {
  const { verbs, verbSolved, belts, beltEarned } = await import('../src/school/dojo.js')
  assert.equal(verbs.length, 75)
  for (const v of verbs) {
    assert.ok(v.form && v.word && v.zh && v.note && v.reading && v.jp)
    assert.equal(verbSolved(v, kana(v.answer)), true, v.key)
    assert.equal(verbSolved(v, plain(v.answer)), true, v.key)
    assert.equal(verbSolved(v, plain(v.word)), false, v.key)
    assert.equal(verbSolved(v, kana(v.answer) + 'あ'), false)
    assert.ok(validStep(task('verb', v.key)))
  }
  assert.equal(verbSolved(cards.v211a, '認めざるをえない'), true)
  assert.equal(verbSolved(cards.v311a, 'いわされた'), true)
  assert.equal(verbSolved(cards.v311a, 'いわせられた'), false)
  assert.equal(verbSolved(cards.v508a, 'いって'), true)
  assert.throws(() => begin(fresh(), 'dojo', 'N1', day, '3'))
  for (const grade of levels)
    for (const { index } of belts[grade]) {
      let p = fresh()
      const start = () => begin(p, 'dojo', grade, day, String(index))
      p = start()
      for (let i = 0; i < 5; i++) p = roundtrip(advance(respond(p, i > 1, day), day))
      assert.equal(beltEarned(p, grade, index), false)
      assert.equal(p.school.work.result.stars, 0)
      p = start()
      for (let i = 0; i < 5; i++) p = roundtrip(advance(respond(p, i !== 1, day), day))
      assert.equal(p.school.work.result.stars, 2)
      assert.equal(beltEarned(p, grade, index), true)
      assert.ok(p.school.work.earned >= 15)
      p = finish(start())
      assert.equal(p.school.work.result.stars, 3)
      assert.ok(p.school.work.earned < 15)
      p = finish(start())
      assert.equal(p.school.work.earned, 0)
    }
})
test('the learner must reach half of a stage and failed replays never take away stars', () => {
  let p = begin(fresh(), 'first', 's501', day)
  for (let i = 0; i < 5; i++) p = advance(respond(p, i < 2, day), day)
  assert.equal(p.school.work.result.stars, 0)
  assert.deepEqual(p.school.stars, {})
  p = begin(p, 'first', 's501', day)
  for (let i = 0; i < 5; i++) p = advance(respond(p, i < 3, day), day)
  assert.equal(p.school.stars['s501.first'], 1)
  p = finish(begin(p, 'first', 's501', day))
  assert.equal(p.school.stars['s501.first'], 3)
  assert.equal(finish(begin(p, 'first', 's501', day), false).school.stars['s501.first'], 3)
})
test('each mystery has a single solution, three separate listening grades, durable filters and one letter', async () => {
  const { investigate, deduce } = await import('../src/school/engine.js')
  const { rooms, possible, letters, testimonies } = await import('../src/school/inn.js')
  assert.equal(testimonies.length, 60)
  for (const c of testimonies) {
    assert.ok(c.zh && c.note && c.jp)
    const q = question(task('clue', c.key))
    assert.equal(q.choices[q.correct], q.answer)
  }
  let p = fresh()
  for (const grade of levels)
    for (let j = 0; j < 10; j++) {
      p = roundtrip(begin(p, 'detective', grade, day))
      const { steps, inn } = p.school.work
      const invalid = structuredClone(p)
      invalid.school.work.inn.layout[0] = invalid.school.work.inn.layout[1]
      assert.throws(() => roundtrip(invalid))
      assert.equal(rooms(inn).length, 8)
      assert.deepEqual(new Set(rooms(inn).map((r) => r.bits.join(''))).size, 8)
      assert.equal(deduce(p, day), p)
      for (let i = 0; i < 3; i++) {
        assert.equal(investigate(p, i, 'filter', 0), p)
        p = investigate(p, i, i === 1 && j === 1 ? 'hint' : 'hear')
        p = investigate(p, i, 'hear')
        assert.equal(p.school.work.inn.heard[i], i === 1 && j === 1 ? 2 : 1)
        const v = cards[steps[i].id].bit
        p = roundtrip(investigate(p, i, 'filter', j === 2 && i === 0 ? 1 - v : v))
        assert.equal(possible(p.school.work.inn).length, 4 >> i)
      }
      const n = p.school.thanks
      p = roundtrip(deduce(p, day))
      assert.equal(p.school.thanks, Math.min(letters.length, n + (j === 2 ? 0 : 1)))
      assert.equal(deduce(p, day), p)
      assert.equal(investigate(p, 0, 'filter', 0), p)
      assert.deepEqual(p.school.work.scores, [j !== 2, j !== 1, true])
      assert.ok(p.school.work.result)
      if (j === 1) assert.ok(dueList(p, day).some((t) => t.id === steps[1].id && t.mode === 'clue'))
      if (j === 2) assert.ok(dueList(p, day).some((t) => t.id === steps[0].id && t.mode === 'clue'))
    }
  assert.equal(p.school.thanks, letters.length)
})
test('personal drills cover all four skills, weight the weakest on this level and preserve optional exam dates', async () => {
  const { daysLeft, studyPlan, recentScores } = await import('../src/school/plan.js')
  const { groupOf } = await import('../src/school/questions.js')
  assert.equal(daysLeft('2027-01-04', day), 4)
  assert.equal(daysLeft('2028-03-01', '2028-02-28'), 2)
  const base = fresh()
  base.school.target = { grade: 'N2', date: '2027-01-04' }
  assert.deepEqual(roundtrip(base), base)
  for (const bad of ['2027-02-29', '2026-12-41', null]) {
    assert.throws(() =>
      roundtrip({ ...base, school: { ...base.school, target: { date: bad, grade: 'N2' } } }),
    )
  }
  for (const grade of levels) {
    const p = startExam(base, grade, 'quick', stamp, false)
    const t = p.school.test
    const beforePlan = studyPlan(p.school, grade, day)
    assert.equal(beforePlan.length, 6)
    assert.equal(new Set(beforePlan.map((t) => groupOf(t.mode))).size, 4)
    t.answers = t.steps.map((t) => (t.mode === 'listen' ? null : question(t).correct))
    const graded = submitExam(p, stamp + 1000)
    const stats = recentScores(graded.school, grade)
    assert.equal(stats.weak, 'listen')
    assert.equal(stats.papers, 1)
    assert.equal(stats.incorrect.size, 2)
    const focus = roundtrip(begin(graded, 'focus', grade, day))
    const steps = focus.school.work.steps
    assert.equal(steps.length, 6)
    assert.equal(new Set(steps.map((t) => t.id)).size, 6)
    assert.equal(steps.filter((t) => t.mode === 'listen').length, 3)
    assert.ok(steps.every((t) => cards[t.id].level === grade))
    assert.equal(
      t.steps.slice(-2).every((t) => steps.some((q) => q.id === t.id)),
      true,
    )
    assert.equal(
      recentScores(
        graded.school,
        levels.find((l) => l !== grade),
      ).papers,
      0,
    )
    assert.deepEqual(finish(focus).school.target, base.school.target)
  }
})
test('reading alternatives reject malformed kana sequences and avoid familiar alternate readings', () => {
  const other = {
    今日: ['こんにち'],
    明日: ['あす', 'みょうにち'],
    昨日: ['さくじつ'],
    上手: ['うわて', 'かみて'],
    執着: ['しゅうじゃく'],
    行く: ['ゆく'],
    魚: ['うお'],
    空: ['から', 'あき'],
  }
  for (const w of words.filter((c) => c.text !== c.reading)) {
    for (let i = 0; i < 12; i++) {
      const q = question({ id: w.key, mode: 'yomi', seed: (i * 1048591) >>> 0 })
      assert.equal(q.choices.length, 4)
      for (const s of q.choices) {
        if (s === w.reading) continue
        assert.doesNotMatch(
          s,
          /^[ぁぃぅぇぉゃゅょっんー]|[^きぎしじちぢにひびぴみり][ゃゅょ]|っ[やゆよわんっあいうえおー]|っ$/,
        )
        assert.ok(!other[w.text]?.includes(s), s)
      }
    }
  }
})
test('culture festival rehearses two branches per act, independent reply and speaking progress, exclusive endings', async () => {
  const { plays, stages, stageAudio, lines } = await import('../src/school/stories.js')
  assert.equal(stageAudio.length, 65)
  assert.equal(lines.length, 30)
  assert.equal(Object.keys(plays).length, 10)
  assert.deepEqual(
    stages.map((t) => t.level),
    levels,
  )
  let p = fresh()
  for (const stage of stages) {
    const { level, paths } = stage
    assert.equal(paths.length, 2)
    assert.equal(paths[0].turns[0].prompt, paths[1].turns[0].prompt)
    assert.notEqual(paths[0].turns[1].prompt.jp, paths[1].turns[1].prompt.jp)
    assert.notEqual(paths[0].finale.jp, paths[1].finale.jp)
    const rows = paths.flatMap((x) => x.turns.map((c) => c.options.map((o) => plain(o).length)))
    for (const select of [Math.max, Math.min]) {
      const rate =
        rows.reduce(
          (n, row) => n + (row[0] === select(...row) ? 1 / row.filter((i) => i === row[0]).length : 0),
          0,
        ) / rows.length
      assert.ok(rate <= 0.35, level + ' ' + rate)
    }
    for (const path of paths) {
      assert.ok(path.choice && path.name && path.finale.zh)
      assert.equal(path.turns.length, 3)
      for (const c of path.turns) {
        assert.ok(c.hint && c.goal && c.note && c.zh && c.role && c.prompt.zh)
        assert.equal(c.options[0], c.jp)
        assert.deepEqual(modeList(c.key), ['line', 'talk'])
        for (const v of [...c.options, c.goal]) assert.doesNotMatch(kana(v), /[一-龥々()~|0-9［］]/u, c.key)
      }
      p = roundtrip(begin(p, 'theater', level, day, path.arc))
      const s = structuredClone(p)
      s.school.work.steps[0].id = paths.find((b) => b !== path).turns[0].key
      assert.throws(() => readProgress(s))
      for (const [i, c] of path.turns.entries()) {
        const t = p.school.work.steps[i]
        assert.equal(t.id, c.key)
        const correct = question(t).correct
        p = roundtrip(respond(p, i !== 1, day, i === 1 ? (correct + 1) % 4 : correct))
        assert.equal(advance(p, day), p)
        assert.equal(p.school.memory[c.key + '.line'].rank, i === 1 ? 0 : 1)
        assert.ok(!p.school.memory[c.key + '.talk'])
        p = roundtrip(advance(p, day, i !== 0))
        assert.equal(p.school.memory[c.key + '.talk'].rank, i === 0 ? 0 : 1)
        assert.equal(p.school.memory[c.key + '.line'].rank, i === 1 ? 0 : 1)
      }
      assert.equal(p.school.work.result.stars, 1)
      assert.deepEqual(p.school.work.spoken, [false, true, true])
      assert.ok(p.school.endings.includes(path.arc))
      assert.equal(advance(p, day, true), p)
      const before = p.school.coins
      p = begin(p, 'theater', level, day, path.arc)
      for (let i = 0; i < 3; i++) p = advance(respond(p, i !== 1, day), day, i !== 0)
      assert.equal(p.school.coins, before)
    }
  }
  assert.equal(roundtrip(p).school.endings.length, 10)
  let q = begin(fresh(), 'theater', 'N5', day, 'b5a')
  for (let i = 0; i < 3; i++) q = advance(respond(q, false, day), day, true)
  assert.deepEqual(roundtrip(q).school.endings, [])
  assert.throws(() => begin(p, 'theater', 'N4', day, 'b5a'))
  assert.throws(() => begin(p, 'theater', 'N4', day, 'other'))
  const old = fresh()
  delete old.school.endings
  assert.deepEqual(roundtrip(old), fresh())
})
test('a 50-day run across all 200 stages, 25 guardians, daily limits and a full classroom notebook survives restore', async () => {
  const { claimWeek, cleared, unitScore, nextQuest, weekDays } = await import('../src/school/engine.js')
  const { saveList } = await import('../src/school/notebook.js')
  const { prices } = await import('../src/school/questions.js')
  let p = fresh()
  const zero = '2026-12-28'
  for (const [i, u] of units.entries()) {
    p = { ...p, school: { ...p.school, grade: u.level } }
    const date = plus(zero, i)
    function clear(kind, id) {
      p = begin(p, kind, id, date)
      for (let j = 0; j < 30 && !p.school.work.result; j++) {
        p = advance(respond(p, true, date), date)
      }
      assert.equal(p.school.work.result.stars, 3)
    }
    assert.equal(nextQuest(p).u.id, u.id)
    for (const k of series) clear(k, u.id)
    assert.ok(cleared(p, u.id))
    assert.equal(unitScore(p, u.id), 12)
    if (u.number % 2 === 0) {
      assert.equal(nextQuest(p).kind, 'boss')
      clear('boss', u.id)
    }
    clear('cafe', u.level)
    if (i === 0) clear('duel', u.level)
    assert.equal(p.school.treats.length, Math.min(i + 1, 16))
    assert.ok(dailyGoals(p, date).every((g) => g.done))
    p = claim(p, date)
    assert.equal(claim(p, date), p)
    const before = p.school.coins
    p = claimWeek(p, date)
    assert.equal(p.school.coins - before, weekDays(date)[3] === date ? 30 : 0)
    assert.equal(claimWeek(p, date), p)
    assert.equal(streak(p.days, date), i + 1)
    assert.deepEqual(roundtrip(p), p)
  }
  assert.equal(p.school.weeks.length, 7)
  assert.equal(Object.keys(p.school.stars).length, 225)
  for (let i = 1; i < prices.length; i++) p = earnOutfit(p, i)
  assert.equal(p.school.owned.length, 12)
  const notes = Array.from({ length: 300 }, (_, i) => '第' + (i + 1) + '課｜第' + (i + 1) + '堂').join('\n')
  p = saveList(p, notes, '教室')
  assert.throws(() => addNote(p, { jp: '本', zh: '書' }))
  assert.ok(JSON.stringify(p).length < 500000)
  assert.deepEqual(roundtrip(p), p)
})

test('sentence assembly fixes the direction of hours and the noun qualified by ならではの', async () => {
  const { syntax } = await import('../src/school/course.js')
  assert.equal(syntax.s504g1.before, '九時')
  assert.equal(syntax.s109g0.before, 'この監督')
  assert.equal(syntax.s505g0.before, 'わたし')
})
