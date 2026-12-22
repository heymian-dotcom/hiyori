// Turns a lesson written by AI into the shape of a built-in lesson. The text is
// checked again here: a question whose answer stands out is left out, never shown.
import { asLesson } from './core/index.js'

const kana = /[ぁ-ゖァ-ヺ]/
const cantonese = /[嘅咗唔喺啲冇佢哋嚟咩嗰咁畀俾嘢乜嗎睇攞搵]/
// Readings in brackets count as kana, so 会議(かいぎ) is Japanese and a bare 会議 is neither.
const isJapanese = (text) => kana.test(text)
const isChinese = (text) => !isJapanese(text) && (cantonese.test(text) || [...text].length > 3)
const complete = (list, size) =>
  Array.isArray(list) && list.length === size && list.every((s) => typeof s === 'string' && s.trim())
const distinct = (list) => new Set(list.map((s) => s.replace(/\([^)]*\)/g, '').trim())).size === list.length
// Options must all be in one language. Otherwise the odd one out gives the answer away.
export const japaneseOptions = (list, size = 3) =>
  complete(list, size) && distinct(list) && !list.some(isChinese) && list.some(isJapanese)

export function listeningOptions(t) {
  if (Array.isArray(t.choices)) {
    const ja = t.choices.map((c) => c?.ja),
      zh = t.choices.map((c) => c?.zh)
    return japaneseOptions(ja) ? { choices: ja, choicesZh: complete(zh, 3) ? zh : null } : null
  }
  // Lessons saved earlier, or from a service before this fix, have two wrong
  // answers in whichever language the model picked and no Japanese for the right one.
  if (!complete(t.wrong, 2)) return null
  const heard = [t.prompt.ja, ...t.wrong]
  if (t.wrong.every(isJapanese)) return japaneseOptions(heard) ? { choices: heard, choicesZh: null } : null
  const meanings = [t.prompt.zh, ...t.wrong]
  return !meanings.some(isJapanese) && distinct(meanings) ? { choices: meanings, choicesZh: null } : null
}

export function lessonFromAi(data, level, speak, failed) {
  const voice = data.voice || 'f1'
  const mine = voice.startsWith('m') ? 'f4' : 'm2'
  const lesson = asLesson({
    number: 'ai',
    level,
    topic: 'life',
    icon: data.words[0].emoji || '✨',
    title: data.title,
    titleZh: data.title_zh,
    scene: data.scene.ja,
    sceneZh: data.scene.zh,
    goalZh: data.goal,
    role: data.role,
    words: data.words.map((w) => [w.ja, w.zh, w.emoji]),
    point: { ...data.point, examples: data.point.examples.map((e) => [e.ja, e.zh]) },
    turns: data.turns.map((t) => {
      const listening = listeningOptions(t)
      const replies = [t.reply.ja, ...t.others.map((o) => o.ja)]
      const blank = t.blank && japaneseOptions(t.blank.options) ? t.blank : null
      return {
        prompt: t.prompt.ja,
        meaning: t.prompt.zh,
        listening,
        // The service names questions that a second look found doubtful.
        skip: [
          !listening && 'listen',
          (t.skip?.includes('reply') || !japaneseOptions(replies)) && 'reply',
          !blank && 'blank',
        ].filter(Boolean),
        reply: t.reply.ja,
        zh: t.reply.zh,
        alternatives: replies.slice(1),
        alternativesZh: t.others.map((o) => o.zh),
        why: t.others.map((o) => o.why),
        intent: t.intent,
        intentZh: '',
        tip: '',
        note: t.note,
        chunks: t.chunks,
        blank,
      }
    }),
  })
  for (const t of lesson.turns) {
    Object.assign(t, t.listening || { choices: [], choicesZh: null }, { failed })
    t.sound = (part) =>
      part === 'q'
        ? speak(t.prompt, voice)
        : speak(part === 'b' ? t.blank.text.replace('＿', t.blank.options[0]) : t.reply, mine)
  }
  lesson.failed = failed
  lesson.sound = (part) => {
    const i = Number(part.slice(1))
    return speak(part[0] === 'w' ? lesson.words[i][0] : lesson.point.examples[i][0], 'f4')
  }
  return lesson
}
