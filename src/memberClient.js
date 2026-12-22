import { cleanName, forOlderService, profileData, recordFormat } from './progress.js'
import { openRecovery } from './privateSave.js'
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
// Key order differs after a round trip through the service.
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )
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
      // Older deployments have personal accounts, but no group registration.
      if (path === 'groups/status' && res.status === 404 && parsed?.code === 'bad_route')
        return { state: 'pending' }
      if (!res.ok) reject(errors.has(parsed?.code) ? parsed.code : 'network')
      return parsed
    } catch (err) {
      if (errors.has(err.message)) throw err
      reject('network')
    } finally {
      clearTimeout(timer)
    }
  }

  // Ask which record format the service stores, once it matters. A failed check
  // is reported as a network problem and retried by the save queue.
  let format = 0
  async function serviceFormat(needed) {
    if (format >= needed) return format
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    try {
      const res = await fetch(config.origin + '/v1/capabilities', {
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      })
      // The first account services had no such route. That is an answer, not a fault.
      if (res.status === 404) return 1
      if (!res.ok) reject('network')
      const current = Number(res.headers.get('X-Hiyori-Progress')) || 1
      // An answer below what is needed is asked again next time: the owner may
      // upgrade while this tab is open.
      format = current
      return current
    } catch {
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
  async function groupStatus(invite) {
    if (!/^[\w-]{24}$/.test(invite)) reject('invalid_invite')
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(invite))
    const group_id = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
    const r = await request('groups/status', { data: { group_id } })
    if (!['ready', 'pending', 'expired'].includes(r?.state)) reject('network')
    return r.state
  }
  async function enter(name, password, invite, group = false) {
    name = cleanName(name)
    const r = await request(
      group && invite ? 'groups/register' : 'members/' + (invite ? 'register' : 'login'),
      {
        data: { name, password, ...(invite && { invite }) },
      },
    )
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
      spending: r.spending,
    }
    let revision = r.revision
    const token = r.token
    const saved = profile(r)
    // Private browsing can disable storage. In that case keep the normal queue and manual export.
    const vault = await openRecovery(name, password, config.origin, () => revision).catch(() => null)
    // While the service is older than the game, the full record stays encrypted
    // on this device. The next sign-in offers it back.
    let behind = false
    let complete = null
    let previous = vault?.previous || []
    const recovery = vault && {
      get previous() {
        return previous
      },
      get cached() {
        return vault.cached
      },
      save: (p) => vault.save(p),
      clear: () => behind || vault.clear(),
      // Giving up unsaved changes returns to the last complete copy.
      discard: () => (behind && complete ? vault.save(complete).catch(() => {}) : vault.clear()),
    }
    const person = {
      kind: 'cloud',
      name,
      ticket,
      profile: saved,
      recovery,
      get revision() {
        return revision
      },
      get behind() {
        return behind
      },
      async save(p) {
        const started = vault?.version
        let progress = profileData(p)
        const needed = recordFormat(progress)
        const offered = needed > 1 ? await serviceFormat(needed) : needed
        const trim = offered < needed
        if (trim) progress = forOlderService(progress, offered).profile
        const reply = await request('progress', { token, method: 'PUT', data: { revision, progress } })
        if (!validRevision(reply?.revision) || reply.revision < revision || reply.revision > revision + 1)
          reject('progress_changed')
        revision = reply.revision
        behind = trim
        if (!trim) return
        // The service has accepted its part. A full device is reported on screen,
        // not as a failed save.
        complete = p
        // Something newer may have been stored while this was on its way.
        if (!vault || vault.version > started) return
        await vault.save(p).catch(() => {})
      },
      async refresh() {
        const reply = await request('progress', { token, method: 'GET' })
        const saved = profile(reply)
        revision = reply.revision
        return saved
      },
      close: () => request('logout', { token, keepalive: true }),
    }
    // The service holds exactly the older part of a copy kept here. Continue
    // from the complete copy without asking: there is nothing to choose between.
    // The comparison decides, not the revision: a reply may have been lost.
    const rest = previous
      .filter((copy) => {
        if (!saved) return false
        return [1, 2].some((stored) => {
          const older = forOlderService(copy.profile, stored)
          return older.trimmed && canonical(older.profile) === canonical(saved)
        })
      })
      .sort((a, b) => b.revision - a.revision)[0]
    if (rest) {
      try {
        await person.save(rest.profile)
        person.profile = rest.profile
        previous = previous.filter((copy) => copy !== rest)
        // Keep the old copy until the record is safe somewhere else.
        if (!behind || vault.cached) rest.remove()
      } catch {
        // The recovery screen still offers it.
      }
    }
    return person
  }
  return {
    enter,
    groupStatus,
    demo: config.mode === 'mock',
    invite: async () => {
      if (config.mode !== 'mock') reject('unavailable')
      const response = await request('demo-invite', { data: {} })
      if (!/^[\w-]{24}$/.test(response?.invite)) reject('network')
      return response.invite
    },
  }
}
