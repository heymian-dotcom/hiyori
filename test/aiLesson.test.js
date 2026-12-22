import test from 'node:test'
import assert from 'node:assert/strict'
import { japaneseOptions, lessonFromAi, listeningOptions } from '../src/aiLesson.js'
import { coreRound } from '../src/study.js'

const kana = /[ぁ-ゖァ-ヺ]/
const pair = (ja, zh) => ({ ja, zh })
const turn = (changes = {}) => ({
  prompt: pair('今日は、どの辺(へん)がいちばんつらいですか。', '今日邊度最唔舒服？'),
  choices: [
    pair('つらい場所(ばしょ)を聞(き)いています。', '問邊度辛苦。'),
    pair('つらい時間(じかん)を聞(き)いています。', '問幾時辛苦。'),
    pair('今日(きょう)の予定(よてい)を聞(き)いています。', '問今日嘅安排。'),
  ],
  reply: pair('頭(あたま)の右(みぎ)のほうが痛(いた)みます。', '個頭右邊痛。'),
  others: [
    { ...pair('昨日(きのう)は早(はや)く寝(ね)ました。', '尋日早瞓。'), why: '冇答到邊度。' },
    { ...pair('薬局(やっきょく)は右(みぎ)です。', '藥房喺右邊。'), why: '講咗第二樣嘢。' },
  ],
  intent: '講邊度唔舒服。',
  note: '示範',
  chunks: ['頭(あたま)の', '右(みぎ)のほうが', '痛(いた)みます。'],
  blank: { text: '頭(あたま)＿痛(いた)みます。', options: ['が', 'を', 'へ'], zh: '頭痛。', why: '用「が」。' },
  ...changes,
})
const lesson = (first) => ({
  title: '診察室で不調を伝える',
  title_zh: '喺診症室講唔舒服',
  scene: pair('診察室(しんさつしつ)です。', '診症室。'),
  goal: '講清楚邊度痛。',
  role: '医師',
  voice: 'm3',
  words: Array.from({ length: 6 }, (_, i) => ({ ja: '頭(あたま)' + i, zh: '頭' + i, emoji: '🧠' })),
  point: { form: '～が', zh: '解說', trap: '留意', examples: [pair('あ', '一'), pair('い', '二'), pair('う', '三')] },
  turns: [first, turn(), turn()],
})
const make = (first) => lessonFromAi(lesson(first), 'N1', async () => '', null)
const modes = (l) =>
  coreRound(l)
    .steps.filter((s) => s.id === 'ai-0')
    .map((s) => s.mode)

test('the reported question: one Chinese option among Japanese ones is never shown', () => {
  // What the service returned for 診察室で不調を伝える, before it was fixed.
  const reported = turn({ choices: undefined, wrong: ['喉(のど)が痛(いた)いです。', '右手(みぎて)をけがしました。'] })
  const l = make(reported)
  const [t] = l.turns
  assert.equal(t.choices.length, 3)
  assert.ok(t.choices.every((s) => kana.test(s)), t.choices.join())
  assert.equal(t.choices[0], reported.prompt.ja)
  assert.ok(modes(l).includes('listen'))
})

test('listening options share one language, or the question is left out', () => {
  assert.deepEqual(listeningOptions(turn()).choicesZh, ['問邊度辛苦。', '問幾時辛苦。', '問今日嘅安排。'])
  // An older reply entirely in Chinese was fair and stays.
  const chinese = turn({ choices: undefined, wrong: ['你去咗邊？', '你叫咩名？'] })
  assert.deepEqual(listeningOptions(chinese).choices, ['今日邊度最唔舒服？', '你去咗邊？', '你叫咩名？'])
  for (const wrong of [['喉(のど)が痛(いた)いです。', '你叫咩名？'], ['同じ', '同じ'], [''], undefined])
    assert.equal(listeningOptions(turn({ choices: undefined, wrong })), null)
  const slipped = turn()
  slipped.choices[0] = pair('問邊度辛苦', '問邊度辛苦')
  assert.equal(listeningOptions(slipped), null)
  assert.ok(!modes(make(slipped)).includes('listen'))
  assert.ok(modes(make(slipped)).includes('reply'))
})

test('the same rule protects replies, gaps, story questions and drills', () => {
  assert.ok(japaneseOptions(['会議(かいぎ)', '電話(でんわ)', 'メール']))
  assert.ok(japaneseOptions(['が', 'を', 'へ']))
  for (const list of [
    ['会議です。', '我去開會', '電話です。'],
    ['会議です。', '下星期再開會', '電話です。'],
    ['会議(かいぎ)です。', '会議です。', '電話です。'],
    ['会議です。', '電話です。'],
    ['会議です。', '', '電話です。'],
    null,
  ])
    assert.ok(!japaneseOptions(list), JSON.stringify(list))
  const reply = turn()
  reply.others[0].ja = '我尋日早瞓。'
  assert.ok(!modes(make(reply)).includes('reply'))
  const gap = turn()
  gap.blank.options = ['が', 'を', '你喺邊']
  assert.ok(!modes(make(gap)).includes('blank'))
  assert.ok(modes(make(gap)).length >= 4)
})
