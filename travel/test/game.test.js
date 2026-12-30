import test from 'node:test'
import assert from 'node:assert/strict'
import { index, scenes, levels, routeList } from '../src/content.js'
import {
  xp,
  streak,
  fresh,
  answer,
  skill,
  schedule,
  start,
  daily,
  plus,
  due,
  updateRun,
  finish,
  complete,
  completed,
  nextStop,
  nextRoute,
  unlocked,
  readProgress,
  today,
  bonusPhrase,
} from '../src/game.js'
const day = '2026-12-30',
  tomorrow = '2026-12-31'
const clone = (raw) => readProgress(JSON.parse(JSON.stringify(raw)))
const first = index.t01
const wrong = (r) => {
  switch (skill(r)) {
    case 'talk':
      return answer(r, 'talk', false)
    case 'build':
      return answer(
        [2, 1, 0].reduce((a, b) => answer(a, 'add', b), r),
        'check',
      )
    case 'listen':
      return answer(answer(r, 'heard'), 'choose', 2)
    default:
      return answer(r, 'choose', 1)
  }
}
function step(r, miss = false) {
  const k = skill(r)
  if (k === 'reply' && r.hard) r = answer(r, 'show')
  if (miss) r = wrong(r)
  if (k === 'talk') {
    if (!miss) r = answer(r, 'talk', true)
  } else if (k === 'build') {
    for (let i = 0; i < 3; i++) r = answer(r, 'add', i)
    r = answer(r, 'check')
  } else {
    if (k === 'listen') r = answer(r, 'heard')
    r = answer(r, 'choose', 0)
  }
  assert.equal(r.done, true)
  const next = answer(r, 'next')
  assert.equal(next.scores.at(-1), !miss)
  return next
}
function play(s = first, miss = [], hard = false, only = null) {
  let run = start(s, hard, only)
  while (!complete(run)) run = step(run, miss.includes(skill(run)))
  return run
}
test('ten first stations available to anyone, all further stops require stamps in their own route', () => {
  const p = fresh()
  assert.equal(scenes.filter((s) => unlocked(p, s)).length, 10)
  assert.equal(unlocked(p, null), false)
  assert.equal(nextStop(p), first)
  assert.throws(() => finish(p, play(index.t02), day))
  assert.throws(() => finish(p, start(first), day))
  assert.throws(() => finish(p, play(first, [], false, 'reply'), day))
  const won = finish(p, play(), day)
  assert.equal(nextStop(won), index.t02)
  assert.equal(nextRoute(won, first), index.t02)
  assert.equal(unlocked(won, index.o02), false)
  assert.equal(unlocked(won, index.t07), false)
  assert.equal(unlocked(won, index.t02), true)
})
test('complete all fifty unique scenes, stars and medals in either city, without inflating XP', () => {
  let p = fresh()
  for (const s of scenes) {
    assert.equal(unlocked(p, s), true)
    p = clone(finish(p, play(s, [], true), day))
    assert.deepEqual(p.stamps[s.id], { day, bonus: true, hard: true, stars: 3 })
    assert.equal(completed(p, s.city, s.level), s.station)
  }
  assert.equal(xp(p), 50 * 50 + 10)
  assert.equal(nextRoute(p, index.o25), null)
  assert.equal(due(p, day).length, 0)
  assert.equal(due(p, tomorrow).length, 250)
  for (const city of ['osaka', 'tokyo'])
    for (const level of levels) assert.equal(completed(p, city, level), 5)
  for (const s of scenes.slice().reverse()) p = finish(p, play(s), day)
  assert.equal(xp(p), 2510)
  assert.equal(p.reviews['o25.listen'].rank, 1)
})
test('practice and field mode keep ordering, wrong answer, hints and save point after reload', () => {
  for (const s of [first, index.t21, index.o01, index.o21])
    for (const hard of [true, false]) {
      let p = fresh(),
        r = start(s, hard)
      if (hard) {
        assert.equal(answer(r, 'choose', 0), r)
        r = answer(r, 'show')
      }
      r = wrong(r)
      p = clone(updateRun(p, r))
      assert.deepEqual(p.runs[s.id], r)
      r = answer(p.runs[s.id], 'choose', 0)
      assert.equal(answer(r, 'choose', 2), r)
      p = clone(updateRun(p, r))
      assert.deepEqual(p.runs[s.id], r)
      r = answer(p.runs[s.id], 'next')
      assert.deepEqual(r.scores, [false])
      assert.equal(answer(r, 'choose', 0), r)
      r = answer(r, 'hint')
      r = answer(answer(r, 'choose', 0), 'next')
      assert.deepEqual(r.scores, [false, false])
      r = wrong(r)
      assert.deepEqual(r.input, [])
      r = answer(r, 'add', 0)
      const resume = clone(updateRun(p, r)).runs[s.id]
      assert.deepEqual(resume, r)
      assert.equal(answer(resume, 'add', 0), resume)
      r = step(answer(resume, 'remove', 0), true)
      r = step(r, true)
      r = step(r)
      assert.deepEqual(r.scores, [false, false, false, false, true])
      p = clone(finish(p, r, day))
      assert.equal(p.stamps[s.id].stars, 1)
      assert.equal(p.runs[s.id], undefined)
      assert.equal(xp(p), 50)
    }
})
test('shuffling never hands out the assembled sentence and layer ID survives reorder', () => {
  const seen = new Set()
  for (const a of [0.01, 0.45, 0.95])
    for (const b of [0.1, 0.9]) {
      let turn = 0
      const run = start(first, false, null, () => (turn++ % 2 ? b : a))
      const { order } = run
      assert.notDeepEqual(order.build, [0, 1, 2])
      seen.add(order.reply.join(''))
      assert.equal(answer(run, 'choose', order.reply[order.reply.indexOf(0)]).done, true)
    }
  assert.equal(seen.size, 6)
})
test('alternate placement of independent modifiers is allowed, split clauses rejected', () => {
  function reversed(scene) {
    let r = start(scene, false, 'build')
    for (const v of [1, 0, 2]) r = answer(r, 'add', v)
    return answer(r, 'check').done
  }
  assert.ok(reversed(index.t05))
  assert.ok(reversed(index.o08))
  assert.equal(reversed(index.t06), false)
  assert.equal(reversed(index.t21), false)
  assert.equal(reversed(index.o04), false)
})
test('skill reviews never cancel other skills, preserve a separate mission in progress and cap daily points', () => {
  let p = finish(fresh(), play(first, ['listen', 'talk', 'bonus']), day)
  assert.equal(xp(p), 45)
  assert.equal(p.stamps.t01.stars, 2)
  assert.equal(p.stamps.t01.bonus, false)
  assert.deepEqual(due(p, day), [
    ['t01', 'listen'],
    ['t01', 'talk'],
    ['t01', 'bonus'],
  ])
  p = updateRun(p, start(first, true))
  const failed = wrong(start(first, false, 'listen'))
  p = clone(updateRun(p, failed))
  assert.deepEqual(p.drills['t01.listen'], failed)
  const Again = p.runs.t01
  p = clone(finish(p, step(failed, true), day))
  assert.equal(p.drills['t01.listen'], undefined)
  assert.equal(p.reviews['t01.listen'].due, day)
  assert.equal(xp(p), 45)
  p = clone(finish(p, play(first, [], false, 'listen'), day))
  assert.equal(p.reviews['t01.listen'].due, tomorrow)
  assert.equal(xp(p), 50)
  assert.deepEqual(p.runs.t01, Again)
  assert.deepEqual(due(p, day), [
    ['t01', 'talk'],
    ['t01', 'bonus'],
  ])
  p = finish(p, play(first, [], false, 'bonus'), day)
  assert.equal(xp(p), 65)
  assert.ok(p.stamps.t01.bonus)
  p = finish(p, play(first, [], false, 'talk'), day)
  assert.equal(xp(p), 70)
  assert.deepEqual(due(p, day), [])
  p = finish(p, play(first, ['talk']), day)
  p = finish(p, play(first, [], false, 'talk'), day)
  assert.equal(xp(p), 70)
  p = finish(p, play(), day)
  assert.equal(xp(p), 75)
  assert.equal(p.stamps.t01.stars, 3)
  assert.equal(p.reviews['t01.listen'].rank, 1)
})
test('active route is independently resumable and may be practised again', () => {
  let p = finish(fresh(), play(first), day)
  p = updateRun(p, start(first))
  assert.equal(nextStop(p), first)
  for (const level of levels.slice(1)) {
    const s = routeList('osaka', level)[0]
    p = updateRun({ ...p, city: 'osaka', level }, start(s))
    assert.equal(nextStop(p), s)
  }
  assert.equal(Object.keys(clone(p).runs).length, 5)
})
test('review schedule and consecutive dates work across December, leap day and off days', () => {
  let now = day,
    m
  for (const [rank, interval] of [
    [1, 1],
    [2, 3],
    [3, 7],
    [4, 14],
    [4, 14],
  ]) {
    m = schedule(m, now, true)
    assert.equal(m.rank, rank)
    assert.equal(m.due, plus(now, interval))
    assert.equal(schedule(m, now, true), m)
    now = m.due
  }
  assert.deepEqual(schedule(m, now, false), { rank: 0, due: now, last: now })
  assert.equal(plus(tomorrow, 1), '2027-01-01')
  assert.equal(plus('2028-02-28', 1), '2028-02-29')
  assert.equal(today(new Date(2026, 11, 30, 3, 0)), day)
  const p = daily(daily(fresh(), day, 'kana', 5), tomorrow, 'kana', 8)
  assert.equal(xp(p), 13)
  assert.equal(streak(p.days, tomorrow), 2)
  assert.equal(streak(p.days, '2027-01-01'), 2)
  assert.equal(streak(p.days, '2027-01-02'), 0)
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => bonusPhrase(plus(day, i)).key)).size, 60)
})
test('backup format round-trips, rejects invalid and out-of-order state and strips unknown personal data', () => {
  const p = finish(fresh(), play(), day)
  const q = updateRun({ ...p, saved: ['t01k', 'p059v'] }, wrong(start(index.t02)))
  assert.deepEqual(clone(q), q)
  const f = (fn) => {
    const copy = structuredClone(q)
    fn(copy)
    return copy
  }
  for (const invalid of [
    (x) => {
      x.saved = ['constructor']
    },
    (x) => {
      x.saved = ['t01k', 't01k']
    },
    (x) => {
      x.version = 0
    },
    (x) => {
      x.city = 'work'
    },
    (x) => {
      x.level = 'N6'
    },
    (x) => {
      x.stamps.t01.stars = 5
    },
    (x) => {
      x.stamps.t03 = x.stamps.t01
    },
    (x) => {
      x.runs.t02.misses = [0]
    },
    (x) => {
      x.runs.t02.order.reply = [0, 2, 2]
    },
    (x) => {
      x.runs.t02.at = 3
    },
    (x) => {
      x.runs.t02.only = 'bonus'
    },
    (x) => {
      x.runs.t02.input = [2]
    },
    (x) => {
      x.reviews['t01.reply'].due = '2027-02-29'
    },
    (x) => {
      x.kana['k-xx'] = 12
    },
    (x) => {
      x.kana['h-zz'] = 2
    },
    (x) => {
      x.prefs.speed = 99
    },
    (x) => {
      x.days[day].xp = -1
    },
    (x) => {
      x.reviews['t03.talk'] = x.reviews['t01.talk']
    },
    (x) => {
      x.reviews['t01.work'] = x.reviews['t01.reply']
    },
    (x) => {
      x.drills['t01.talk'] = start(first, false, 'reply')
    },
  ])
    assert.throws(() => clone(f(invalid)))
  const cleaned = clone(
    f((x) => {
      x.prefs.name = 'not needed'
      x.stamps.t01.name = 'not needed'
      x.email = 'not needed'
      x.runs.t02.order.uid = 'not needed'
    }),
  )
  assert.deepEqual(cleaned, q)
  assert.deepEqual(
    clone(
      f((x) => {
        delete x.drills
      }),
    ),
    q,
  )
})
