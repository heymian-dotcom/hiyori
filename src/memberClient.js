import { cleanName, profileData } from './progress.js'
import { validBalance } from './coachClient.js'

const errors = new Set([
  'invalid_invite',
  'name_taken',
  'invalid_registration',
  'invalid_credentials',
  'login_limit',
  'session_expired',
  'progress_changed',
  'invalid_progress',
])
const reject = (message) => {
  throw Error(message)
}
const validRevision = (n) => Number.isSafeInteger(n) && n >= 0
export function memberClient(config) {
  async function request(path, { data, token, method = 'POST', keepalive = false } = {}) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 16000)
    try {
      const res = await fetch(config.origin + '/v1/' + path, {
        method,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        body: data && JSON.stringify(data),
        signal: controller.signal,
        keepalive,
        headers: {
          Accept: 'application/json',
          ...(data && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: 'Bearer ' + token }),
        },
      })
      if (res.ok && path === 'logout') return
      let parsed
      try {
        parsed = await res.json()
      } catch {
        reject('network')
      }
      if (!res.ok) reject(errors.has(parsed?.code) ? parsed.code : 'network')
      return parsed
    } catch (err) {
      if (errors.has(err.message)) throw err
      reject('network')
    } finally {
      clearTimeout(timer)
    }
  }

  function profile(r) {
    if (!validRevision(r?.revision) || (r.revision === 0) !== (r.progress === null))
      reject('invalid_progress')
    return r.progress === null ? null : profileData(r.progress)
  }
  async function enter(name, password, invite) {
    name = cleanName(name)
    const r = await request('members/' + (invite ? 'register' : 'login'), {
      data: { name, password, ...(invite && { invite }) },
    })
    if (
      typeof r?.token !== 'string' ||
      !/^[\w-]{43}$/.test(r.token) ||
      !(Date.parse(r.expires_at) > Date.now()) ||
      !validBalance(r.remaining_today) ||
      typeof r.coach_enabled !== 'boolean'
    )
      reject('network')
    const ticket = {
      token: r.token,
      expires_at: r.expires_at,
      remaining_today: r.remaining_today,
      coach_enabled: r.coach_enabled,
    }
    let revision = r.revision
    const token = r.token
    return {
      kind: 'cloud',
      name,
      ticket,
      profile: profile(r),
      get revision() {
        return revision
      },
      async save(p) {
        const reply = await request('progress', {
          token,
          method: 'PUT',
          data: { revision, progress: profileData(p) },
        })
        if (!validRevision(reply?.revision) || reply.revision < revision || reply.revision > revision + 1)
          reject('progress_changed')
        revision = reply.revision
      },
      async refresh() {
        const reply = await request('progress', { token, method: 'GET' })
        const saved = profile(reply)
        revision = reply.revision
        return saved
      },
      close: () => request('logout', { token, keepalive: true }),
    }
  }
  return {
    enter,
    demo: config.mode === 'mock',
    invite: async () => {
      if (config.mode !== 'mock') reject('unavailable')
      const response = await request('demo-invite', { data: {} })
      if (!/^[\w-]{24}$/.test(response?.invite)) reject('network')
      return response.invite
    },
  }
}
