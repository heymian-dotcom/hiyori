import { testimonies, letters } from './inn.js'
import { stageAudio, lines } from './stories.js'
import { verbs } from './dojo.js'
import { foodAudio, orders } from './cafe.js'
import { lexicon, wordAudio, words } from './lexicon.js'
import dialogues from './dialogues.js'
import passages from './passages.js'
import contexts from './context.js'
import { fragments } from './syntax.js'
import { plain, kana } from '../data/parse.js'
export { words }
const rows = (data, u) =>
  data[u.level]
    .trim()
    .split('\n')
    .slice((u.number - 1) * 2, u.number * 2)
    .map((row) => row.split('|'))
export const units = lexicon.map((u) => {
  const { id, level } = u
  const grammar = rows(dialogues, u).map(([pattern, note, prompt, meaning, source, zh, ...choices], i) => {
    const [, target] = source.match(/\[([^\]]+)\]/)
    const jp = source.replace(/[[\]]/g, '')
    return {
      key: id + 'g' + i,
      unit: id,
      level,
      pattern,
      note,
      jp,
      zh,
      ask: source.replace(/\[.+?\]/, '＿＿'),
      options: [target, ...choices],
      chunks: jp.split('／'),
      prompt: { key: id + 'q' + i, jp: prompt, zh: meaning, level },
    }
  })
  const [reading, listening] = rows(passages, u).map(([jp, ask, a, b, c, d, note], i) => ({
    key: id + (i ? 'l' : 'r'),
    unit: id,
    level,
    jp,
    ask,
    note,
    options: [a, b, c, d],
  }))
  return { ...u, grammar, reading, listening }
})
export const usages = Object.fromEntries(
  units.flatMap((u) =>
    contexts[u.level]
      .trim()
      .split(/\n\s*\n/)
      .at(u.number - 1)
      .split('\n')
      .map((s) => {
        const [i, ask, ...parts] = s.split('|')
        const w = u.words[Number(i)],
          note = parts.pop()
        return [w.key, { ask, options: [w.text, ...parts], note }]
      }),
  ),
)
export const syntax = Object.fromEntries(
  units.flatMap((u) =>
    u.grammar
      .filter((g) => fragments[g.key])
      .map((g) => {
        const chunks = fragments[g.key].split('|')
        const [before, after] = plain(g.jp).split(chunks.join(''))
        if (after === undefined) throw Error('Sentence parts mismatch ' + g.key)
        return [g.key, { before, after, chunks }]
      }),
  ),
)
export const grammar = units.flatMap((u) => u.grammar)
export const passagesByMode = { read: units.map((u) => u.reading), listen: units.map((u) => u.listening) }
export const schoolAudio = [
  ...wordAudio,
  ...grammar.flatMap((g) => [g, g.prompt]),
  ...passagesByMode.read,
  ...passagesByMode.listen,
  ...foodAudio,
  ...verbs,
  ...testimonies,
  ...letters,
  ...stageAudio,
]
export const byUnit = Object.fromEntries(units.map((u) => [u.id, u]))
export const cards = Object.fromEntries(
  [
    ...words,
    ...grammar,
    ...passagesByMode.read,
    ...passagesByMode.listen,
    ...orders,
    ...verbs,
    ...testimonies,
    ...lines,
  ].map((c) => [c.key, c]),
)
export const unitOf = (c) => byUnit[c.unit]
export const norm = (s) =>
  s
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
    .replace(/[\s・。、！？'’]/g, '')
export const spellings = (w) => [norm(kana(w.jp)), norm(plain(w.jp))]
