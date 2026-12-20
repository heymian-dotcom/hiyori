import assert from 'node:assert/strict'

// Score the text actually shown by JP(kana=false), not the ruby or assembly markers.
// Each tied candidate has an equal chance of being selected by a length-only guesser.
export function assertReplyBalance(stories) {
  const rows = stories
    .flatMap((l) => l.turns)
    .map((t) => {
      const choices = [t.reply, ...t.alternatives].map((s) =>
        s.replace(/\([ぁ-んー]+\)/g, '').replaceAll('／', ''),
      )
      assert.equal(choices.length, 3, t.id)
      assert.equal(new Set(choices).size, 3, t.id)
      assert.ok(
        choices.every((s) => s.trim() === s && s.length && !/[()／]/.test(s)),
        t.id,
      )
      assert.equal(t.feedback.length, 2)
      assert.equal(t.feedbackZh.length, 2)
      return choices.map((s) => Array.from(s).length)
    })
  assert.equal(rows.length, 36)
  const score = (extreme) =>
    rows.reduce((sum, lengths) => {
      const v = extreme(...lengths)
      return sum + (v === lengths[0] ? 1 / lengths.filter((x) => x === v).length : 0)
    }, 0) / rows.length
  for (const pick of [Math.max, Math.min]) {
    const rate = score(pick)
    assert.ok(rate <= 0.45, pick.name + ': ' + (rate * 100).toFixed(1) + '%')
  }
}
