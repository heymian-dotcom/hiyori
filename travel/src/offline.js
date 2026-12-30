import { batchesFor, digest, fetchOne, unpack } from './transfer.js'
import { packStore } from './pack-store.js'
const base = new URL('./', location.href)
const key = 'tabibiyori:pack:' + base.href
const storage = packStore(base.href)
const worker = new URL('travel-worker.js', base).href
export function available() {
  return (
    import.meta.env.PROD &&
    base.pathname.endsWith('/travel/') &&
    isSecureContext &&
    'serviceWorker' in navigator &&
    'indexedDB' in window &&
    !!crypto.subtle
  )
}
export async function currentPack() {
  if (!available()) return null
  const reg = await navigator.serviceWorker.getRegistration(base)
  return reg?.active?.scriptURL === worker && reg.scope === base.href ? storage.status() : null
}
async function register() {
  const reg = await navigator.serviceWorker.register(worker, { scope: base.href })
  if (reg.scope !== base.href) throw Error('scope')
  const existing = reg.active
  if (existing?.scriptURL === worker && existing.state === 'activated') return
  const pending = reg.installing || reg.waiting || existing
  if (!pending || pending.scriptURL !== worker) throw Error('worker')
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.removeEventListener('statechange', watch)
      reject(Error('activation'))
    }, 15000)
    function watch() {
      if (pending.state === 'activated' || pending.state === 'redundant') {
        clearTimeout(timer)
        pending.removeEventListener('statechange', watch)
        if (pending.state === 'activated') resolve()
        else reject(Error('worker'))
      }
    }
    pending.addEventListener('statechange', watch)
    watch()
  })
}
async function install(signal, report) {
  if (!available()) throw Error('unavailable')
  const manifest = await fetchOne(new URL('pack.json', base), signal)
  const pack = JSON.parse(new TextDecoder().decode(manifest.bytes))
  if (
    !Array.isArray(pack.files) ||
    !pack.files.length ||
    (await digest(new TextEncoder().encode(JSON.stringify(pack.files)))) !== pack.version
  )
    throw Error('invalid')
  for (const [name, len, hash] of pack.files) {
    if (
      !/^(?:index\.html|app\.webmanifest|(?:assets|audio|images)\/[\w.-]+|[\w.-]+\.(?:txt|woff2))$/.test(
        name,
      ) ||
      !Number.isInteger(len) ||
      len < 1 ||
      !/^[a-f0-9]{64}$/.test(hash)
    )
      throw Error('invalid')
  }
  const entries = Object.fromEntries(pack.files.map(([name, , hash]) => [name, hash]))
  const cached = await storage.hashes()
  const tasks = batchesFor(pack, cached)
  const total = pack.files.length
  let index = 0,
    count = pack.files.filter((row) => cached.has(row[2])).length
  report({ count, total })
  const jobs = Array.from({ length: 4 }, async () => {
    while (index < tasks.length) {
      signal.throwIfAborted()
      const task = tasks[index++]
      const data = await fetchOne(new URL(task.file, base), signal)
      const items = await unpack(task, data, cached)
      signal.throwIfAborted()
      await storage.add(items)
      count += items.length
      report({ count, total })
    }
  })
  // A failure leaves a reusable partial pack, never a half-installed version.
  const results = await Promise.allSettled(jobs)
  const failed = results.find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
  if (count !== total) throw Error('missing')
  signal.throwIfAborted()
  await register()
  signal.throwIfAborted()
  const details = { version: pack.version, count, when: Date.now() }
  await storage.commit(details, entries)
  return details
}
function exclusive(fn) {
  if (!navigator.locks?.request) return fn()
  return navigator.locks.request(key, { ifAvailable: true }, (lock) => {
    if (!lock) throw Error('other tab')
    return fn()
  })
}
export const downloadPack = (signal, report) => exclusive(() => install(signal, report))
export const clearPack = () =>
  exclusive(async () => {
    const reg = await navigator.serviceWorker.getRegistration(base)
    if (reg?.scope === base.href && reg.active?.scriptURL === worker) await reg.unregister()
    await storage.clear()
  })
