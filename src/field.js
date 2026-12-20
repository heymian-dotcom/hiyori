import { lessons } from './course.js'
import { arcs } from './cases.js'

export const episodes = lessons.filter((l) => l.arc)
export const track = (arc) => episodes.filter((l) => l.arc === arc)
export const caseNumber = (l) => track(l.arc).indexOf(l) + 1
export const fileProgress = (p, arc) =>
  (arc ? track(arc) : episodes).filter((l) => p.done.includes(l.number)).length
export const caseLink = (l) => 'cases/' + l.arc + '/' + l.number
export const dailyFile = (day) => episodes[Math.floor(Date.parse(day) / 86400000) % episodes.length]

export function routeNext(p, arc) {
  const route = track(arc)
  return (
    route.find((l) => !p.done.includes(l.number)) ||
    route.find((l) => p.files?.[l.number]?.stars !== 3) ||
    route[0]
  )
}
export function shuffle(size, avoidIdentity = false) {
  const order = Array.from({ length: size }, (_, i) => i)
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  if (avoidIdentity && order.every((v, i) => v === i)) order.push(order.shift())
  return order
}
// In guided mode the learner tries the reply after choosing it. In challenge mode they speak first.
export function caseSteps(l, hard) {
  const modes = hard ? ['listen', 'speak', 'reply'] : ['listen', 'reply', 'speak']
  const steps = l.turns.flatMap((t) => modes.map((mode) => ({ id: t.id, mode, order: shuffle(3) })))
  const puzzle = l.turns[Math.floor(Math.random() * l.turns.length)]
  steps.push({ id: puzzle.id, mode: 'order', order: shuffle(puzzle.chunks.length, true) })
  return steps
}

// Retries and assembled chunks are persisted so a reload never grants a second first attempt.
export function caseAction(r, action, value) {
  const step = r.steps[r.at]
  const input = r.input || []
  const misses = r.misses || []
  if (action === 'retry' && r.selected != null && r.selected !== 0) {
    return { ...r, selected: null, input: step.mode === 'order' ? [] : input }
  }
  if (r.selected != null) return r
  if (step.mode === 'order') {
    if (action === 'add' && !input.includes(value) && step.order.includes(value))
      return { ...r, input: [...input, value] }
    if (action === 'remove') return { ...r, input: input.filter((x) => x !== value) }
    if (action === 'clear') return { ...r, input: [] }
    if (action === 'check' && input.length === step.order.length) {
      const correct = input.every((x, i) => x === i)
      return { ...r, selected: correct ? 0 : 1, misses: correct ? misses : [1] }
    }
    if (action === 'assist') return { ...r, assist: true, misses: [1] }
  } else if (
    action === 'choose' &&
    step.mode !== 'speak' &&
    step.order.includes(value) &&
    !misses.includes(value)
  ) {
    return { ...r, selected: value, misses: value === 0 ? misses : [...misses, value] }
  }
  return r
}
export function advance(r, ok) {
  const { misses, input, assist, ...previous } = r
  return { ...previous, at: r.at + 1, answers: [...r.answers, !!ok && !misses?.length], selected: null }
}

export function caseReward(p, r, today) {
  const l = lessons[r.lesson - 1]
  if (!l?.arc) return null
  const choices = r.steps.filter((s, i) => s.mode !== 'speak' && r.answers[i]).length
  const spoken = r.steps.filter((s, i) => s.mode === 'speak' && r.answers[i]).length
  const stars = choices === 7 && spoken === 3 ? 3 : choices >= 5 ? 2 : 1
  const old = p.files?.[r.lesson]
  const best = Math.max(stars, old?.stars || 0)
  const starXP = (best - (old?.stars || 0)) * 5
  const gold = r.hard && stars === 3 && !old?.gold
  const daily = l === dailyFile(today) && stars >= 2 && !p.fileDays?.includes(today)
  const first = !p.done.includes(r.lesson)
  const completed = first && fileProgress(p, l.arc) + 1 === track(l.arc).length
  const bonus = starXP + (daily ? 15 : 0) + (gold ? 10 : 0) + (completed ? 20 : 0)
  const files = { ...p.files, [r.lesson]: { stars: best, gold: !!(old?.gold || gold), last: today } }
  return {
    choices,
    spoken,
    stars,
    starXP,
    gold,
    daily,
    first,
    completed,
    bonus,
    files,
    fileDays: daily ? [...(p.fileDays || []), today] : p.fileDays || [],
  }
}
export function caseBadges(p) {
  return [
    ...Object.entries(arcs).map(([id, arc]) => [
      'pin-' + id,
      arc.prize,
      arc.badge + 'を全話クリア',
      fileProgress(p, id),
      track(id).length,
    ]),
    [
      'pin-shiba',
      '海外監査マスター',
      '海外監査編の実戦で金メダルを12個獲得',
      Object.values(p.files || {}).filter((f) => f.gold).length,
      episodes.length,
    ],
  ]
}
