import { levels } from '../data/parse.js'
import { words, grammar, passagesByMode, syntax, usages } from './course.js'
import { examModes, groupOf, keyOf, question, sample, task } from './questions.js'

export const daysLeft = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 86400000)
export function recentScores(s, grade) {
  const recent = s.history.filter((t) => t.grade === grade).slice(0, 5)
  const counts = Object.fromEntries(examModes.map((k) => [k, { ok: 0, total: 0 }]))
  const incorrect = new Set()
  // Process oldest first, so that a later correct attempt replaces an earlier miss.
  for (const paper of recent.slice().reverse()) {
    paper.steps.forEach((t, i) => {
      const k = groupOf(t.mode),
        memo = keyOf(t)
      counts[k].total++
      if (paper.answers[i] === question(t).correct) {
        counts[k].ok++
        incorrect.delete(memo)
      } else incorrect.add(memo)
    })
  }
  const measured = examModes.filter((m) => counts[m].total)
  const ratio = (k) => counts[k].ok / counts[k].total
  const weak = measured
    .filter((m) => ratio(m) < 1)
    .sort((a, b) => ratio(a) - ratio(b) || counts[b].total - counts[a].total)[0]
  return { papers: recent.length, counts, incorrect, weak }
}
function scope(grade) {
  const byGrade = (c) => c.level === grade
  const vocab = words.filter(byGrade),
    g = grammar.filter(byGrade)
  const rows = (bank, mode) => bank.map((c) => ({ mode, id: c.key }))
  return {
    moji: [
      ...rows(
        vocab.filter((w) => w.reading !== w.text),
        'yomi',
      ),
      ...rows(
        vocab.filter((w) => usages[w.key]),
        'context',
      ),
    ],
    bun: [
      ...rows(g, 'gap'),
      ...rows(
        g.filter((c) => syntax[c.key]),
        'star',
      ),
    ],
    read: rows(passagesByMode.read.filter(byGrade), 'read'),
    listen: rows(passagesByMode.listen.filter(byGrade), 'listen'),
  }
}
// A personal drill always covers all four skills. Prefer due mistakes, then
// unanswered questions, other due items and unseen items before mastered ones.
export function studyPlan(s, grade, today) {
  if (!levels.includes(grade)) throw Error('grade')
  const { weak, incorrect } = recentScores(s, grade)
  const priority = (t) => {
    const k = keyOf(t),
      m = s.memory[k]
    if (m?.due <= today && m.rank === 0) return 0
    if (incorrect.has(k) && (!m || m.due <= today)) return 1
    if (m?.due <= today) return 2
    return m ? 4 + m.rank : 3
  }
  const pool = scope(grade)
  for (const k of examModes) pool[k] = sample(pool[k]).sort((a, b) => priority(a) - priority(b))
  const order = weak ? [weak, ...examModes, weak] : ['moji', 'bun', ...examModes]
  const seen = new Set()
  return order.map((k) => {
    const t = pool[k].find((t) => !seen.has(t.id))
    seen.add(t.id)
    return task(t.mode, t.id)
  })
}
