// Only an explicit mode and a validated public origin may enter Vite's output.
export function publicCoach(env) {
  const mode = env.HIYORI_COACH_MODE || 'off'
  if (mode === 'off') return { mode, origin: '' }
  if (mode === 'mock') return { mode, origin: 'http://127.0.0.1:8765' }
  const origin = env.HIYORI_COACH_ORIGIN
  if (mode !== 'live' || !/^https:\/\/[a-z0-9][a-z0-9.-]+(:[0-9]{1,5})?$/.test(origin))
    throw new Error('Live coaching needs a public HTTPS origin only')
  if (new URL(origin).origin !== origin) throw new Error('Use a canonical HTTPS origin')
  return { mode, origin }
}
