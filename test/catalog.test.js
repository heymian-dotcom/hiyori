import test from 'node:test'
import assert from 'node:assert/strict'
import { syncCatalog } from '../scripts/catalog.js'
import { catalogVersion } from '../src/catalogVersion.js'
import { calls, callEnd, callTurn, completeCall } from '../src/calls.js'
import { people } from '../src/cases.js'
import { proposals } from '../src/holding.js'
import { meetings, completeProposal, emptyProfile, startRound } from '../src/study.js'

const { version, exercises } = syncCatalog()
const text = (s) => s.replace(/\([ぁ-んー]+\)/gu, '')

test('both generated files match the lesson sources and include only the current question', () => {
  assert.equal(version, catalogVersion)
  assert.equal(Object.keys(exercises).length, 31)
  assert.doesNotMatch(JSON.stringify(exercises), /\([ぁ-んー]+\)|Amanda|Iris|\{name\}/)
  assert.match(exercises['phone-aoki-1'].example, /日本時間の午後五時/)
  assert.match(exercises['phone-aoki-1'].brief, /香港時間の午後4時/)
  assert.match(exercises['phone-two-0'].brief, /11件.*1件は口頭/)
  assert.match(exercises['phone-wasureta-2'].brief, /50枚.*承認履歴だけが未確認/)
})

for (const [who, call] of Object.entries(calls)) {
  test(who + ' maps all eight saved call paths to their own goals and both endings', () => {
    const ids = new Set()
    const endings = new Set()
    let profile = { ...emptyProfile(), record: startRound('lesson', meetings[0].turns, 49) }
    const record = profile.record
    for (let path = 0; path < 8; path++) {
      const answers = [0, 1, 2].map((i) => Boolean(path & (1 << i)))
      const expected = [0, answers[0] ? 1 : 2, answers[1] ? 3 : 4]
      for (let i = 0; i < 3; i++) {
        profile.callProgress[who] = answers.slice(0, i)
        const restored = JSON.parse(JSON.stringify(profile))
        const t = callTurn(who, restored.callProgress[who])
        assert.equal(t.id, 'phone-' + who + '-' + expected[i])
        ids.add(t.id)
        assert.deepEqual(exercises[t.id], {
          kind: 'phone',
          brief: call.brief,
          speakers: [{ role: people[who].name, prompt: text(t.prompt) }],
          goals: { g1: t.check },
          example: text(t.reply),
        })
      }
      assert.equal(callTurn(who, answers), null)
      endings.add(callEnd(answers))
      profile = completeCall(profile, who, answers, '2026-01-31')
      assert.equal(profile.xp, 10)
      assert.deepEqual(profile.record, record)
    }
    assert.equal(ids.size, 5)
    assert.deepEqual(endings, new Set([0, 1]))
    assert.equal(completeCall(profile, who, [true, true, true], '2026-02-01').xp, 20)
  })
}

test('all six proposals retain both demands in speaker order and independently cap the daily award', () => {
  assert.deepEqual(
    meetings.map((l) => l.number),
    [49, 50, 51, 52, 53, 54],
  )
  const original = { ...emptyProfile(), callProgress: { aoki: [true] } }
  let p = original
  for (const l of meetings) {
    const { goals, line, phrase, note } = proposals[l.number]
    assert.deepEqual(exercises['bridge-' + l.number], {
      kind: 'bridge',
      brief: l.scene,
      speakers: l.turns.slice(0, 2).map((t) => ({ role: t.role, prompt: text(t.prompt) })),
      goals: { g1: goals[0], g2: goals[1] },
      example: text(line),
      phrase,
      note,
    })
    p = completeProposal(p, '2026-01-31', l.number)
    assert.equal(completeProposal(p, '2026-01-31', l.number), p)
    assert.equal(completeProposal(p, '2026-02-01', l.number).xp, p.xp + 10)
  }
  assert.equal(p.xp, 60)
  assert.equal(original.xp, 0)
  assert.deepEqual(p.callProgress, original.callProgress)
})
