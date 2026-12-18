import { groups, endings } from './senpai.js'
import { lessons, turns, stages, mainPath } from './course.js'
export const drills = [
  { id: 'listen', icon: 'headphones', title: '聽力特訓', desc: '聽懂日文對話' },
  { id: 'speak', icon: 'talk', title: '開口練習', desc: '跟讀與角色扮演' },
  { id: 'flash', icon: 'flash', title: '句型速記', desc: '翻卡重溫實用句' },
]
export const goal = 30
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
  return [...'一二三四五六日'].map((label, i) => ({ label, date: addDays(today, i - offset) }))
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
    record: null,
  }
}
export function recommended(p, today) {
  const course = mainPath.filter((l) => stages.indexOf(l.level) >= stages.indexOf(p.level))
  const open = course.find((l) => !p.done.includes(l.number))
  if (open) return open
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
    kind === 'grammar' ? endings[t.id] : t.topic !== 'travel' && (t.level === next.level || p.memory[t.id]),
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
export function startRound(kind, deck, lesson = null) {
  const modes = kind === 'lesson' ? ['listen', 'reply', 'speak'] : [kind]
  const steps = deck.flatMap((t, index) =>
    modes.map((m) => {
      const mode = kind === 'grammar' ? (index < 3 ? 'listen' : 'ending') : m
      const order = [0, 1, 2]
      for (let i = 2; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      return { id: t.id, mode, order }
    }),
  )
  return { kind, lesson, steps, at: 0, answers: [], selected: null }
}
export function finish(p, r, today) {
  const xp = r.kind === 'lesson' ? 30 : 10
  const done = r.lesson ? [...new Set([...p.done, r.lesson])] : p.done
  const memory = { ...p.memory }
  const ids = new Set(r.steps.map((s) => s.id))
  for (const id of ids) {
    const correct = r.steps.every((s, i) => s.id !== id || r.answers[i])
    const old = memory[id]
    const rank = !correct ? 0 : Math.min(4, (old?.rank || 0) + (old?.due > today ? 0 : 1))
    memory[id] = { rank, due: addDays(today, [0, 1, 3, 7, 14][rank]) }
  }
  return {
    ...p,
    memory,
    done,
    rounds: p.rounds + 1,
    xp: p.xp + xp,
    days: { ...p.days, [today]: (p.days[today] || 0) + xp },
    record: null,
  }
}
export function claim(p, today) {
  if (p.rewards.includes(today) || !(p.days[today] >= goal)) return p
  return { ...p, rewards: [...p.rewards, today], xp: p.xp + 10 }
}
export function badges(p, today) {
  const best = Math.max(0, ...Object.keys(p.days).map((d) => streak(p.days, d)))
  return [
    ['shiba', '初次見面', '完成第一課', +p.done.includes(1), 1],
    ['headphones', '日語新星', '完成 5 次練習', p.rounds, 5],
    ['treasure', '打卡達人', '連續學習 7 日', best, 7],
    [
      'flash',
      '記憶高手',
      '掌握 10 句，每句分兩日答啱',
      Object.values(p.memory).filter((m) => m.rank >= 2).length,
      10,
    ],
    [
      'talk',
      '職場達人',
      '完成 6 課審計或財務課程',
      p.done.filter((n) => ['audit', 'finance'].includes(lessons[n - 1].topic)).length,
      6,
    ],
    [
      'senpai',
      '前輩拍檔',
      '使役、受身、使役受身各完成一課',
      groups.slice(0, 3).filter((f) => p.done.some((n) => lessons[n - 1].focus === f)).length,
      3,
    ],
    ['star', '日語全能王', '完成 30 課情境課程', p.done.length, 30],
  ]
}
