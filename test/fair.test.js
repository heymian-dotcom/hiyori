import test from 'node:test'
import assert from 'node:assert/strict'
import { lessons, turns } from '../src/course.js'
import { orders } from '../src/orders.js'
import { readings } from '../src/readings.js'
import { caseAction } from '../src/field.js'

// A learner once picked an answer because it was the only Chinese option among
// Japanese ones. Nothing about how options look may point to the right one.
const kanji = /[一-龥々]/
const plain = (s) => s.replace(/([一-龥々]+)\([ぁ-んー]+\)/g, '$1')
const sets = turns.flatMap((t) => [
  ['listen', t, t.choices, t.choicesZh],
  ['reply', t, [t.reply, ...t.alternatives], [t.zh, ...t.alternativesZh]],
  ...(t.blank ? [['blank', t, t.blank.options, null]] : []),
])

test('all options of a question are Japanese, different, and explained in Chinese or not at all', () => {
  assert.equal(sets.length, 186 * 2 + 192 * 3)
  for (const [mode, t, list, zh] of sets) {
    const name = `${t.id} ${mode}`
    assert.equal(list.length, 3, name)
    assert.equal(new Set(list.map(plain)).size, 3, name)
    for (const s of list) assert.doesNotMatch(s, /[嘅咗唔喺啲冇佢哋嚟咩嗰畀俾嘢乜睇]/, name)
    if (!zh) continue
    assert.equal(zh.length, 3, name)
    assert.equal(new Set(zh).size, 3, name)
    for (const s of zh) assert.doesNotMatch(s.replace(/「[^」]*」/g, ''), /[ぁ-ゖァ-ヺ]/, name)
  }
})

test('readings appear on every option or on none, with Chinese support on and off', () => {
  for (const [mode, t, list] of sets)
    for (const support of [true, false]) {
      // The same rule as JP: the generated reading when support is on, inline ones where shown.
      const shown = support || (t.core && (mode === 'blank' || t.level !== 'N2'))
      const state = list
        .map((s) => (support && readings[s]) || s)
        .filter((s) => kanji.test(s))
        .map((s) => shown && /[一-龥々]\([ぁ-んー]+\)/.test(s))
      assert.ok(new Set(state).size < 2, `${t.id} ${mode} support ${support}: ${list.join(' | ')}`)
    }
})

test('the right option is not given away by its length', () => {
  const far = []
  for (const [mode, t, list] of sets) {
    if (mode === 'blank') continue
    const [right, ...others] = list.map((s) => plain(s).length)
    const next = Math.max(...others)
    if (right >= 1.5 * next && right - next >= 5) far.push(`${t.id} ${mode} ${right}:${others}`)
  }
  assert.deepEqual(far, [])
})

test('the Chinese under a statement translates the statement and never the line that was heard', () => {
  for (const t of turns.filter((x) => x.core)) assert.ok(!t.choicesZh.includes(t.meaning), t.id)
})

test('every natural order of a sentence puzzle counts, and nothing else does', () => {
  for (const [id, list] of Object.entries(orders)) {
    const t = turns.find((x) => x.id === id)
    const size = t.chunks.length
    const step = { id, mode: 'order', order: [...Array(size).keys()].reverse() }
    const put = (order) =>
      caseAction({ steps: [step], at: 0, selected: null, answers: [], input: order }, 'check')
    assert.equal(new Set(list).size, list.length, id)
    for (const text of list) {
      const order = [...text].map(Number)
      assert.deepEqual([...order].sort(), [...Array(size).keys()], id)
      assert.notDeepEqual(order, [...Array(size).keys()], id)
      const r = put(order)
      assert.equal(r.selected, 0, id)
      assert.ok(!r.misses?.length, id)
    }
    assert.equal(put([...Array(size).keys()]).selected, 0)
    const wrong = [...Array(size).keys()].reverse()
    if (!list.includes(wrong.join(''))) assert.equal(put(wrong).selected, 1, id)
  }
  assert.ok(Object.keys(orders).length >= 80)
  // The example that showed the problem: 京都へ友だちと行きます is ordinary Japanese.
  const t = turns.find((x) => x.id === '90-0')
  assert.equal(orders['90-0'].map((o) => [...o].map((i) => plain(t.chunks[i])).join(''))[0], '京都へ友だちと行きます。')
  assert.equal(lessons.length, 142)
})
