import { keepsake } from './keepsakes.js'
export const levels = ['N5', 'N4', 'N3', 'N2', 'N1']
export const cities = { tokyo: '東京', osaka: '大阪' }
export const parts = /([一-龥々]+)\(([ぁ-ゖー]+)\)/gu
export const plain = (text) => text.replace(parts, '$1').replaceAll('／', '')
export const kana = (text) => text.replace(parts, '$2').replaceAll('／', '')
export function parse(text) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((block, i) => {
      const fields = block
        .trim()
        .split('\n')
        .map((row) => row.split('|').map((x) => x.trim()))
      if (
        fields.length !== 8 ||
        fields.some((row, j) => row.length !== [6, 2, 4, 2, 5, 2, 5, 5][j] || row.includes(''))
      )
        throw Error('Bad travel block ' + fields[0][0])
      const [
        [id, location, title, goal, icon, host],
        a,
        b,
        c,
        [ask, question, ...answers],
        d,
        [w1, m1, w2, m2, note],
        [quiz, ...bonus],
      ] = fields
      const city = id.startsWith('t') ? 'tokyo' : 'osaka'
      const level = levels[Math.floor(i / 5)]
      const words = [
        [w1, m1],
        [w2, m2],
      ]
      const line = ([jp, zh], key) => ({ jp, zh, key: id + key })
      return {
        id,
        keepsake: keepsake(id),
        city,
        level,
        station: (i % 5) + 1,
        location,
        title,
        goal,
        icon: Number(icon),
        host,
        ask,
        question,
        answers,
        choices: [b[0], ...b.slice(2)],
        chunks: d[0].split('／'),
        note,
        quiz,
        fact: bonus.pop(),
        bonus,
        lines: [a, b, c, d].map((x, j) => line(x, j)),
        words: words.map((x, j) => line(x, 'w' + j)),
      }
    })
}
export const voiceList = (scenes) =>
  scenes.flatMap((s) =>
    [
      { key: s.id + 'p', jp: s.location },
      ...s.lines,
      ...s.words,
      s.keepsake,
      { key: s.id + 'q', jp: s.ask },
    ].map(({ key, jp }) => ({ key, jp: jp.replaceAll('／', ''), level: s.level, host: s.host })),
  )
