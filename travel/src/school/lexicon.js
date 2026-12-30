import vocabulary from './vocabulary.js'
import { levels, kana, plain } from '../data/parse.js'

export const lexicon = levels.flatMap((level) =>
  vocabulary[level]
    .trim()
    .split(/\n\s*\n/)
    .map((block, i) => {
      const [[name, zh], ...list] = block.split('\n').map((row) => row.split('|'))
      const number = i + 1
      const id = 's' + level[1] + String(number).padStart(2, '0')
      const words = list.map(([jp, meaning, expr, translation], j) => ({
        key: id + 'w' + j,
        unit: id,
        level,
        jp,
        zh: meaning,
        text: plain(jp),
        reading: kana(jp),
        example: { key: id + 'e' + j, level, jp: expr.replace('~', jp), zh: translation },
      }))
      return { id, level, number, name, zh, words }
    }),
)
export const words = lexicon.flatMap((u) => u.words)
export const wordAudio = words.flatMap((w) => [w, w.example])
