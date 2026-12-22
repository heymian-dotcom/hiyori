// Checks for the step-by-step courses. Authors run this on one file, the test
// suite runs it on every lesson: node scripts/core-check.js src/core/u01.js
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const kanji = /[一-龥々]/
export const plain = (text) => text.replace(/([一-龥々]+)\([ぁ-んー]+\)/g, '$1')
const bare = (text) => text.replace(/[一-龥々]+\([ぁ-んー]+\)/g, '')
export const limits = { N5: 26, N4: 36, N3: 48, N2: 60 }
export const coreTopics = ['office', 'audit', 'finance', 'travel', 'life']

export function lessonProblems(l) {
  const bad = []
  const need = (ok, message) => ok || bad.push(`${l?.number ?? '?'}: ${message}`)
  const text = (v, name, max = 400) =>
    need(typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max, `${name} must be a trimmed string of 1-${max}`)
  // Japanese shown to a learner. Every kanji carries its reading, written 漢字(かんじ).
  const ja = (v, name, max = 400) => {
    if (typeof v !== 'string') return need(false, name + ' missing')
    text(v, name, max)
    need(!kanji.test(bare(v)), `${name}: kanji without a reading in 「${v}」`)
    need(!/[()（）]/.test(bare(v)), `${name}: brackets are only for readings in 「${v}」`)
    need(!/[a-z]{3}/.test(v), `${name}: unexpected Latin text`)
  }
  const zh = (v, name, max = 220) => {
    text(v, name, max)
    if (typeof v === 'string') need(!/[们这说吗没时会对学]/.test(v), `${name}: use Hong Kong traditional characters in 「${v}」`)
  }
  const all = (list, size, name, each) => {
    if (!Array.isArray(list) || list.length !== size) return need(false, `${name} needs exactly ${size}`)
    list.forEach((item, i) => each(item, `${name}[${i}]`))
  }
  need(Number.isInteger(l.number) && l.number >= 79, 'number')
  need(Object.hasOwn(limits, l.level), 'level must be N5, N4, N3 or N2')
  need(coreTopics.includes(l.topic), 'topic')
  need(['f', 'm'].includes(l.voice), "voice is the partner's voice, f or m")
  text(l.icon, 'icon', 12)
  text(l.title, 'title', 24)
  need(!/[()（）]/.test(l.title || ''), 'title has no readings')
  zh(l.titleZh, 'titleZh', 24)
  ja(l.scene, 'scene', 160)
  zh(l.sceneZh, 'sceneZh', 90)
  zh(l.goalZh, 'goalZh', 60)
  text(l.role, 'role', 12)
  all(l.words, 6, 'words', (w, name) => {
    if (!Array.isArray(w) || w.length !== 3) return need(false, name + ' is [japanese, chinese, emoji]')
    ja(w[0], name, 40)
    zh(w[1], name, 40)
    text(w[2], name + ' emoji', 12)
  })
  if (Array.isArray(l.words)) {
    need(new Set(l.words.map((w) => w[0])).size === 6, 'duplicate word')
    need(new Set(l.words.map((w) => w[1])).size === 6, 'two words share one Chinese meaning')
  }
  const p = l.point || {}
  ja(p.form, 'point.form', 60)
  zh(p.zh, 'point.zh', 260)
  zh(p.trap, 'point.trap', 160)
  all(p.examples, 3, 'point.examples', (e, name) => {
    ja(e?.[0], name, 90)
    zh(e?.[1], name, 90)
  })
  const max = limits[l.level] || 60
  all(l.turns, 3, 'turns', (t, name) => {
    for (const key of ['prompt', 'reply']) {
      ja(t[key], `${name}.${key}`)
      if (t[key]) need(plain(t[key]).length <= max, `${name}.${key} is ${plain(t[key]).length} characters, the ${l.level} limit is ${max}`)
    }
    for (const key of ['meaning', 'zh', 'intentZh']) zh(t[key], `${name}.${key}`, 110)
    zh(t.note, name + '.note', 200)
    ja(t.intent, name + '.intent', 90)
    ja(t.tip, name + '.tip', 160)
    all(t.choices, 3, name + '.choices', (v, n) => ja(v, n, 90))
    all(t.choicesZh, 3, name + '.choicesZh', (v, n) => zh(v, n, 80))
    if (Array.isArray(t.choicesZh)) need(!t.choicesZh.includes(t.meaning), name + '.choicesZh translates each statement, never the line itself')
    all(t.alternatives, 2, name + '.alternatives', (v, n) => {
      ja(v, n, 130)
      need(v !== t.reply, n + ' equals the reply')
    })
    for (const key of ['alternativesZh', 'why']) all(t[key], 2, `${name}.${key}`, (v, n) => zh(v, n, 110))
    if (!Array.isArray(t.chunks) || t.chunks.length < 3 || t.chunks.length > 7) need(false, name + '.chunks needs 3-7 pieces')
    else {
      need(t.chunks.join('') === t.reply, name + '.chunks must join into the exact reply')
      need(new Set(t.chunks).size === t.chunks.length, name + '.chunks must be distinct')
    }
    const b = t.blank || {}
    ja((b.text || '').replace('＿', ''), name + '.blank.text', 110)
    need((b.text || '').split('＿').length === 2, name + '.blank.text needs exactly one ＿')
    all(b.options, 3, name + '.blank.options', (v, n) => ja(v, n, 30))
    if (Array.isArray(b.options)) need(new Set(b.options).size === 3, name + '.blank.options must differ')
    zh(b.zh, name + '.blank.zh', 110)
    zh(b.why, name + '.blank.why', 160)
  })
  return bad
}

// The right reply must not be guessable from its length across a set of lessons.
export function balanceProblems(lessons) {
  let longest = 0,
    shortest = 0,
    total = 0
  for (const t of lessons.flatMap((l) => l.turns)) {
    const [right, ...others] = [t.reply, ...t.alternatives].map((s) => plain(s).length)
    total++
    if (others.every((n) => right > n)) longest++
    if (others.every((n) => right < n)) shortest++
  }
  const bad = []
  if (longest / total > 0.5) bad.push(`the right reply is the longest in ${longest} of ${total} turns, keep it under half`)
  if (shortest / total > 0.5) bad.push(`the right reply is the shortest in ${shortest} of ${total} turns, keep it under half`)
  return bad
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  let failed = false
  for (const file of process.argv.slice(2)) {
    const { default: lessons } = await import(resolve(file))
    const bad = [...lessons.flatMap(lessonProblems), ...(lessons.length > 2 ? balanceProblems(lessons) : [])]
    failed ||= bad.length > 0
    console.log(file, lessons.length, 'lessons', bad.length ? '\n  ' + bad.join('\n  ') : 'OK')
  }
  process.exitCode = failed ? 1 : 0
}
