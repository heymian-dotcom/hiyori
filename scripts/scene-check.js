// Validates the conversation scenes shared by the game and the learning service.
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const kanji = /[一-龥々]/
const bare = (s) => s.replace(/[一-龥々]+\([ぁ-んー]+\)/g, '')
export const voices = ['f1', 'f2', 'f3', 'm1', 'm2', 'm3', 'm4']

export function sceneProblems(scenes, secrets = {}) {
  const bad = []
  const seen = new Set()
  for (const s of scenes) {
    const need = (ok, message) => ok || bad.push(`${s.id}: ${message}`)
    const text = (v, name, max) => need(typeof v === 'string' && v.trim() === v && v && v.length <= max, `${name} (1-${max})`)
    const ja = (v, name, max) => {
      text(v, name, max)
      need(!kanji.test(bare(v || '')) && !/[()（）]/.test(bare(v || '')), `${name}: reading needed in 「${v}」`)
    }
    const pair = (v, name, max) => {
      ja(v?.ja, name + '.ja', max)
      text(v?.zh, name + '.zh', max)
    }
    need(/^[a-z][a-z0-9-]{2,30}$/.test(s.id) && !seen.has(s.id), 'unique id')
    seen.add(s.id)
    need(['N5', 'N4', 'N3', 'N2', 'N1'].includes(s.level), 'level')
    need(['daily', 'work', 'mystery'].includes(s.kind), 'kind')
    need(voices.includes(s.voice), 'voice')
    need(existsSync(new URL('public/art/' + s.art + '.webp', root)), 'art')
    text(s.name, 'name', 16)
    text(s.title, 'title', 24)
    text(s.titleZh, 'titleZh', 24)
    text(s.briefZh, 'briefZh', 110)
    text(s.persona, 'persona', 500)
    pair(s.opening, 'opening', 90)
    for (const [key, size] of [['goals', 3], ['starters', 3]]) {
      need(Array.isArray(s[key]) && s[key].length === size, `${size} ${key}`)
      s[key]?.forEach((v, i) => pair(v, `${key}[${i}]`, 80))
    }
    need((s.kind === 'mystery') === Object.hasOwn(secrets, s.id), 'a mystery has a server-only secret, other scenes have none')
    if (secrets[s.id]) text(secrets[s.id], 'secret', 400)
  }
  return bad
}
if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const { scenes } = await import('../src/scenes.js')
  const { secrets } = await import('./scene-secrets.js')
  const bad = sceneProblems(scenes, secrets)
  console.log(scenes.length, 'scenes', bad.length ? '\n  ' + bad.join('\n  ') : 'OK')
  process.exitCode = bad.length ? 1 : 0
}
