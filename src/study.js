import { advancedBadges, caseBadges, caseReward, caseSteps, readingStep, written, shuffle } from './field.js'
import { groups, endings } from './senpai.js'
import { lessons, turns, stages, mainPath } from './course.js'
export const drills = [
  { id: 'listen', icon: 'headphones', title: '聞き取り', desc: '要点をつかむ' },
  { id: 'speak', icon: 'talk', title: '話す練習', desc: '声で答える' },
  { id: 'flash', icon: 'flash', title: '復習カード', desc: '会話を復習' },
]
export const goal = 30
export const dailyTargets = [10, 30, 50]
export const studyTopics = {
  auto: 'おまかせ',
  audit: '内部監査',
  finance: '経理・財務',
  office: '職場の会話',
}
export const dailyTarget = (profile) =>
  dailyTargets.includes(profile.dailyTarget) ? profile.dailyTarget : goal
export const pad = (v) => String(v).padStart(2, '0')
export function dayKey(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export function addDays(key, n) {
  const d = new Date(key + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return dayKey(d)
}
export function streak(days, today) {
  let d = days[today] ? today : addDays(today, -1),
    n = 0
  while (days[d]) {
    n++
    d = addDays(d, -1)
  }
  return n
}
export function week(today) {
  const offset = (new Date(today + 'T12:00:00').getDay() + 6) % 7
  return [...'月火水木金土日'].map((label, i) => ({ label, date: addDays(today, i - offset) }))
}
export function emptyProfile() {
  return {
    days: {},
    xp: 0,
    level: 'N4',
    done: [],
    saved: [],
    memory: {},
    rewards: [],
    rounds: 0,
    files: {},
    calls: {},
    callProgress: {},
    fileDays: [],
    advancedDays: [],
    readings: {},
    usage: {},
    marks: {},
    gold: [],
    dailyCases: [],
    record: null,
  }
}
export function recommended(p, today) {
  const course = mainPath.filter((l) => stages.indexOf(l.level) >= stages.indexOf(p.level))
  const open = course.find((l) => !p.done.includes(l.number))
  if (open) {
    // Keep the level progression and all of the original lesson IDs. Favour the
    // learner's chosen subject only within the next unfinished level.
    return (
      course.find((l) => l.level === open.level && l.topic === p.studyTopic && !p.done.includes(l.number)) ||
      open
    )
  }
  const due = course.flatMap((l) => l.turns).find((t) => p.memory[t.id]?.due <= today)
  return due ? lessons[due.number - 1] : course[Math.floor(Date.parse(today) / 86400000) % course.length]
}
export function reviewDeck(p, today, kind) {
  const next = recommended(p, today)
  const byPriority = (t) => {
    const card = p.memory[t.id]
    if (card?.due <= today) return card.rank === 0 ? 0 : 1
    if (card) return 5
    if (t.number === next.number) return 2
    if (t.level === next.level) return 3
    return 4
  }
  const pool = turns.filter((t) =>
    kind === 'grammar'
      ? endings[t.id]
      : t.topic !== 'travel' && (t.level === next.level || (p.level !== 'N1' && p.memory[t.id])),
  )
  const ordered = pool
    .map((t) => ({ t, score: byPriority(t) + Math.random() }))
    .sort((a, b) => a.score - b.score)
  if (kind === 'grammar') {
    const pairs = groups.slice(0, 3).map((focus) => ordered.filter((x) => x.t.focus === focus).slice(0, 2))
    return [0, 1].flatMap((i) =>
      pairs
        .map((pair) => ({ t: pair[i].t, sort: Math.random() }))
        .sort((a, b) => a.sort - b.sort)
        .map((x) => x.t),
    )
  }
  if (kind === 'speak') return lessons[ordered[0].t.number - 1].turns
  return ordered.slice(0, kind === 'listen' ? 3 : 5).map((x) => x.t)
}
export const meetings = lessons.filter((l) => l.meeting)
export function dailyCase(today) {
  return meetings[Math.floor(Date.parse(today) / 86400000) % meetings.length]
}
export function readingRound(items) {
  return {
    kind: 'read',
    lesson: null,
    hard: false,
    steps: items.map(readingStep),
    at: 0,
    answers: [],
    selected: null,
  }
}
export function usageRound(items) {
  const steps = items.map((t) => ({ id: t.id, mode: 'usage', order: shuffle(t.usage.choices.length) }))
  return { kind: 'usage', lesson: null, hard: false, steps, at: 0, answers: [], selected: null }
}
export function startRound(kind, deck, lesson = null, challenge = false) {
  const scene = kind === 'lesson' && lessons[lesson - 1]
  if (scene?.arc)
    return {
      kind,
      lesson,
      hard: !!challenge,
      steps: caseSteps(scene, challenge),
      at: 0,
      answers: [],
      selected: null,
    }
  const hard = !!(scene?.meeting && challenge)
  const modes = hard
    ? ['listen', 'speak', 'reply']
    : kind === 'lesson'
      ? ['listen', 'reply', 'speak']
      : [kind]
  const steps = deck.flatMap((t, index) =>
    modes.map((m) => {
      const mode = kind === 'grammar' ? (index < 3 ? 'listen' : 'ending') : m
      const order = shuffle(3)
      return { id: t.id, mode, order }
    }),
  )
  return { kind, lesson, hard, steps, at: 0, answers: [], selected: null }
}
// The six comprehension/response questions are scored separately from spoken self-assessment.
export function meetingReward(p, r, today) {
  if (!lessons[r.lesson - 1]?.meeting) return null
  const hit = r.steps.filter((s, i) => s.mode !== 'speak' && r.answers[i]).length
  const stars = hit < 5 ? 1 : r.steps.every((_, i) => r.answers[i]) ? 3 : 2
  const best = p.marks?.[r.lesson] || 0
  const starXP = 5 * Math.max(0, stars - best)
  const daily = r.lesson === dailyCase(today).number && stars >= 2 && !p.dailyCases?.includes(today)
  const gold = r.hard && stars === 3 && !p.gold?.includes(r.lesson)
  const bonus = starXP + (daily ? 15 : 0) + (gold ? 10 : 0)
  return { stars, starXP, daily, gold, bonus, stamp: best < 2 && stars >= 2 }
}
function recall(old, correct, today) {
  const rank = !correct ? 0 : Math.min(4, (old?.rank || 0) + (old?.due > today ? 0 : 1))
  return { rank, due: addDays(today, [0, 1, 3, 7, 14][rank]) }
}

export function finish(p, r, today) {
  const field = caseReward(p, r, today)
  const reward = meetingReward(p, r, today)
  const xp = (r.kind === 'lesson' ? 30 : 10) + (reward?.bonus || field?.bonus || 0)
  const done = r.lesson ? [...new Set([...p.done, r.lesson])] : p.done
  const memory = { ...p.memory }
  const readings = { ...p.readings }
  const usage = { ...p.usage }
  const ids = new Set(r.steps.filter((s) => !written(s.mode)).map((s) => s.id))
  for (const id of ids) {
    const correct = r.steps.every((s, i) => written(s.mode) || s.id !== id || r.answers[i])
    memory[id] = recall(memory[id], correct, today)
  }
  r.steps.forEach((step, i) => {
    if (!written(step.mode)) return
    const bank = step.mode === 'read' ? readings : usage
    const key = step.mode === 'read' ? turns.find((t) => t.id === step.id).number : step.id
    const old = bank[key]
    bank[key] = { ...recall(old, r.answers[i], today), solved: !!(old?.solved || r.answers[i]) }
  })
  return {
    ...p,
    ...(field && { files: field.files, fileDays: field.fileDays, advancedDays: field.advancedDays }),
    ...(reward && {
      marks: { ...p.marks, [r.lesson]: Math.max(p.marks?.[r.lesson] || 0, reward.stars) },
      dailyCases: reward.daily ? [...(p.dailyCases || []), today] : p.dailyCases || [],
      gold: reward.gold ? [...(p.gold || []), r.lesson] : p.gold || [],
    }),
    memory,
    readings,
    usage,
    done,
    rounds: p.rounds + 1,
    xp: p.xp + xp,
    days: { ...p.days, [today]: (p.days[today] || 0) + xp },
    record: null,
  }
}
export function claim(p, today) {
  if (p.rewards.includes(today) || !(p.days[today] >= dailyTarget(p))) return p
  return { ...p, rewards: [...p.rewards, today], xp: p.xp + 10 }
}
export function badges(p, today) {
  const best = Math.max(0, ...Object.keys(p.days).map((d) => streak(p.days, d)))
  return [
    ['shiba', 'はじめの一歩', '第1課をクリア', +p.done.includes(1), 1],
    ['headphones', '練習の星', '5回練習する', p.rounds, 5],
    ['treasure', '一週間の習慣', '7日連続で学習する', best, 7],
    [
      'flash',
      '記憶の達人',
      '10の会話で別の日に2回正解する',
      Object.values(p.memory).filter((m) => m.rank >= 2).length,
      10,
    ],
    [
      'talk',
      '仕事のプロ',
      '監査・経理のレッスンを6つクリア',
      p.done.filter((n) => ['audit', 'finance'].includes(lessons[n - 1].topic)).length,
      6,
    ],
    [
      'wasureta',
      '先輩の相棒',
      '使役・受身・使役受身を各1課クリア',
      groups.slice(0, 3).filter((f) => p.done.some((n) => lessons[n - 1].focus === f)).length,
      3,
    ],
    [
      'president',
      '役員の顔なじみ',
      '役員との雑談を6つクリア',
      p.done.filter((n) => lessons[n - 1].holding && !lessons[n - 1].meeting).length,
      6,
    ],
    [
      'one',
      '会議のまとめ役',
      '会議でスタンプを6つ集める',
      Object.values(p.marks || {}).filter((m) => m >= 2).length,
      6,
    ],
    ['two', '頼れる調整役', '日替わり会議のボーナスを7日分獲得', p.dailyCases?.length || 0, 7],
    ['talk', '二人の橋渡し', '6つの場面で二人の要望に応える', Object.keys(p.proposals || {}).length, 6],
    ['medal', '交渉の達人', '実戦で金メダルを6つ集める', p.gold?.length || 0, 6],
    ...caseBadges(p),
    ...advancedBadges(p),
    [
      'headphones',
      '電話の達人',
      '5人との電話で一度ずつ、3回とも「言えた」を達成',
      Object.values(p.calls || {}).filter((c) => c.best === 3).length,
      5,
    ],
    ['star', '日本語の達人', '30レッスンをクリア', p.done.length, 30],
  ]
}

// Free responses use self-assessment. Keep their rewards separate from quiz accuracy and saved rounds.
export function completeProposal(p, today, number) {
  if (!lessons[number - 1]?.meeting || p.proposals?.[number] === today) return p
  return {
    ...p,
    proposals: { ...p.proposals, [number]: today },
    rounds: p.rounds + 1,
    xp: p.xp + 10,
    days: { ...p.days, [today]: (p.days[today] || 0) + 10 },
  }
}
