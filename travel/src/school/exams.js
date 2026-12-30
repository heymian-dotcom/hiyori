import { today } from '../game.js'
import { question, randomExam, examMinutes, groupOf, examModes } from './questions.js'
import { record, examBonus } from './engine.js'

export function startExam(p, grade, type, now, timed) {
  if (p.school.test) throw Error('exam already in progress')
  const steps = randomExam(grade, type)
  const test = {
    grade,
    type,
    start: now,
    end: timed ? now + examMinutes[type] * 60000 : 0,
    at: 0,
    steps,
    answers: steps.map(() => null),
    flags: steps.map(() => false),
  }
  return { ...p, school: { ...p.school, test } }
}
export const timedOut = (t, now) => !!t.end && now >= t.end
export function examChange(p, action, value, now) {
  const t = p.school.test
  if (!t || timedOut(t, now)) return p
  const test = { ...t }
  if (action === 'choose' && Number.isInteger(value) && value >= 0 && value <= 3) {
    test.answers = t.answers.map((v, i) => (t.at === i ? value : v))
  } else if (action === 'flag') {
    test.flags = t.flags.map((v, i) => (t.at === i ? !v : v))
  } else if (action === 'go' && Number.isInteger(value) && value >= 0 && value < t.steps.length)
    test.at = value
  else return p
  return { ...p, school: { ...p.school, test } }
}
export function examStats(t) {
  const categories = Object.fromEntries(examModes.map((m) => [m, { total: 0, ok: 0 }]))
  let ok = 0,
    blank = 0
  const correct = t.steps.map((step, i) => {
    const cat = categories[groupOf(step.mode)]
    cat.total++
    if (t.answers[i] === null) blank++
    else if (t.answers[i] === question(step).correct) {
      cat.ok++
      ok++
      return true
    }
    return false
  })
  return { ok, correct, blank, total: t.steps.length, categories }
}
export function submitExam(p, now) {
  const t = p.school.test
  if (!t) return p
  const finish = Math.max(t.start, t.end ? Math.min(now, t.end) : now)
  const date = today(new Date(finish))
  const { correct, blank, ok } = examStats(t)
  let next = p
  // Unanswered questions count against the mock score, not against spaced memory.
  t.steps.forEach((step, i) => {
    if (t.answers[i] !== null) next = record(next, step, correct[i], date)
  })
  if (ok && blank === 0) next = examBonus(next, date)
  const report = {
    ...t,
    finish,
    earned: (next.days[date]?.xp || 0) - (p.days[date]?.xp || 0),
    coins: next.school.coins - p.school.coins,
  }
  const history = [report, ...p.school.history].slice(0, 15)
  return { ...next, school: { ...next.school, test: null, history } }
}
