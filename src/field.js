import { lessons } from './course.js'
import { arcs } from './cases.js'
import { advancedArc } from './advanced.js'
import { natural } from './orders.js'

// Keep the original rotation and achievements intact for returning players.
export const series = { ...arcs, n1: advancedArc }
export const allEpisodes = lessons.filter((l) => l.arc)
export const episodes = allEpisodes.filter((l) => l.arc !== 'n1')
export const track = (arc) => allEpisodes.filter((l) => l.arc === arc)
export const caseNumber = (l) => track(l.arc).indexOf(l) + 1
export const fileProgress = (p, arc) =>
  (arc ? track(arc) : episodes).filter((l) => p.done.includes(l.number)).length
export const caseLink = (l) => 'cases/' + l.arc + '/' + l.number
export const dailyFile = (day, arc) => {
  const pool = arc === 'n1' ? track('n1') : episodes
  return pool[Math.floor(Date.parse(day) / 86400000) % pool.length]
}
export const allProgress = (p) => allEpisodes.filter((l) => p.done.includes(l.number)).length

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
  if (l.reading) steps.push(readingStep(l))
  const puzzle = l.turns[Math.floor(Math.random() * l.turns.length)]
  steps.push({ id: puzzle.id, mode: 'order', order: shuffle(puzzle.chunks.length, true) })
  return steps
}

export function readingStep(l) {
  return { id: l.turns.at(-1).id, mode: 'read', order: shuffle(l.reading.choices.length) }
}

// Revisit missed letters first, then unused ones. Reading and speaking have independent recall.
function dueFirst(items, lookup, today, avoid, size) {
  const byPriority = (item) => {
    const m = lookup(item)
    if (!m) return 2
    if (m.due <= today) return m.rank ? 1 : 0
    return avoid.includes(item) ? 4 : 3
  }
  return items.sort((a, b) => byPriority(a) - byPriority(b)).slice(0, size)
}
function rotatedLessons(today) {
  const daily = dailyFile(today, 'n1')
  const items = track('n1')
  return [...items.slice(items.indexOf(daily)), ...items.slice(0, items.indexOf(daily))]
}
export function readingDeck(p, today, avoid = []) {
  return dueFirst(rotatedLessons(today), (l) => p.readings?.[l.number], today, avoid, 3)
}
export function usageDeck(p, today, avoid = []) {
  const items = rotatedLessons(today).flatMap((l) => l.turns)
  return dueFirst(items, (t) => p.usage?.[t.id], today, avoid, 5)
}
export const written = (mode) => mode === 'read' || mode === 'usage'

const isStep = (id) => id.startsWith('ai-') || Number(id.split('-')[0]) > 78
// Retries and assembled chunks are persisted so a reload never grants a second first attempt.
export function caseAction(r, action, value) {
  const step = r.steps[r.at]
  const input = r.input || []
  const misses = r.misses || []
  if (action === 'retry' && r.selected != null && r.selected !== 0) {
    return { ...r, selected: null, input: step.mode === 'order' ? [] : input }
  }
  if (r.selected != null) return r
  if (action === 'assist' && !r.hard && (written(step.mode) || ['listen', 'speak'].includes(step.mode)))
    return { ...r, assist: true }
  if (step.mode === 'match') {
    // The value is [word, meaning]. One slip in six pairs still counts as known.
    if (action !== 'pair' || input.includes(value[0]) || !step.order.includes(value[0])) return r
    if (value[0] !== value[1]) return { ...r, misses: [...new Set([...misses, value[0]])] }
    const matched = [...input, value[0]]
    if (matched.length < step.order.length) return { ...r, input: matched }
    return { ...r, input: matched, selected: 0, misses: misses.length > 1 ? misses : [] }
  }
  if (step.mode === 'order') {
    if (action === 'add' && !input.includes(value) && step.order.includes(value))
      return { ...r, input: [...input, value] }
    if (action === 'remove') return { ...r, input: input.filter((x) => x !== value) }
    if (action === 'clear') return { ...r, input: [] }
    if (action === 'check' && input.length === step.order.length) {
      const correct = natural(step.id, input)
      if (isStep(step.id)) {
        // Japanese word order is flexible. In the step course a first, different
        // order is a chance to listen again and not yet a mistake.
        if (correct) return { ...r, selected: 0, misses: misses.length > 1 ? misses : [] }
        return { ...r, selected: 1, misses: misses.length ? [1, 2] : [1] }
      }
      return { ...r, selected: correct ? 0 : 1, misses: correct ? misses : [1] }
    }
    if (action === 'assist') return { ...r, assist: true, misses: isStep(step.id) ? [1, 2] : [1] }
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
  return {
    ...previous,
    at: r.at + 1,
    answers: [...r.answers, !!ok && !misses?.length && !assist],
    selected: null,
  }
}

export function caseReward(p, r, today) {
  const l = lessons[r.lesson - 1]
  if (!l?.arc) return null
  const choices = r.steps.filter((s, i) => s.mode !== 'speak' && r.answers[i]).length
  const spoken = r.steps.filter((s, i) => s.mode === 'speak' && r.answers[i]).length
  const total = r.steps.filter((s) => s.mode !== 'speak').length
  const stars = choices === total && spoken === 3 ? 3 : choices >= total - 2 ? 2 : 1
  const old = p.files?.[r.lesson]
  const best = Math.max(stars, old?.stars || 0)
  const starXP = (best - (old?.stars || 0)) * 5
  const gold = r.hard && stars === 3 && !old?.gold
  const advanced = l.arc === 'n1'
  const days = (advanced ? p.advancedDays : p.fileDays) || []
  const daily = l === dailyFile(today, l.arc) && stars >= 2 && !days.includes(today)
  const first = !p.done.includes(r.lesson)
  const completed = first && fileProgress(p, l.arc) + 1 === track(l.arc).length
  const bonus = starXP + (daily ? 15 : 0) + (gold ? 10 : 0) + (completed ? 20 : 0)
  const files = { ...p.files, [r.lesson]: { stars: best, gold: !!(old?.gold || gold), last: today } }
  return {
    choices,
    total,
    spoken,
    stars,
    starXP,
    gold,
    daily,
    first,
    completed,
    bonus,
    files,
    fileDays: daily && !advanced ? [...days, today] : p.fileDays || [],
    advancedDays: daily && advanced ? [...days, today] : p.advancedDays || [],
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
      episodes.filter((l) => p.files?.[l.number]?.gold).length,
      episodes.length,
    ],
  ]
}

export function advancedBadges(p) {
  const items = track('n1')
  return [
    ['pin-n1', advancedArc.prize, 'N1編を全話クリア', fileProgress(p, 'n1'), items.length],
    [
      'pin-reading',
      '行間を読む人',
      'N1の文書12通にヒントなしで一度ずつ初回正解',
      items.filter((l) => p.readings?.[l.number]?.solved).length,
      items.length,
    ],
    ['pin-tokyo', '東京への架け橋', 'N1の日替わりボーナスを7日分獲得', p.advancedDays?.length || 0, 7],
    [
      'pin-crown',
      '交渉の名手',
      'N1編の実戦で金メダルを12個獲得',
      items.filter((l) => p.files?.[l.number]?.gold).length,
      items.length,
    ],
  ]
}
