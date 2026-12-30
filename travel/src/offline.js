import { batchesFor, digest, fetchOne, unpack } from './transfer.js'
import { packStore } from './pack-store.js'
const base = new URL('./', location.href)
const key = 'tabibiyori:pack:' + base.href
const storage = packStore(base.href)
const script = new URL('travel-worker.js', base).href
const worker = script + '?v=' + __TRAVEL_WORKER_VERSION__
const owns = (reg) => reg?.scope === base.href && reg.active?.scriptURL.split('?')[0] === script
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
  // The first public release used an unversioned URL. Recognise it so the
  // existing learner can update their pack without downloading the MP3s again.
  return owns(reg) ? storage.status() : null
}
async function register() {
  const reg = await navigator.serviceWorker.register(worker, { scope: base.href, updateViaCache: 'none' })
  if (reg.scope !== base.href) throw Error('scope')
  const pending = [reg.installing, reg.waiting, reg.active].find((item) => item?.scriptURL === worker)
  if (!pending) throw Error('worker')
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 20000)
    function finish(ok) {
      clearTimeout(timer)
      pending.removeEventListener('statechange', watch)
      navigator.serviceWorker.removeEventListener('controllerchange', watch)
      if (ok) resolve()
      else reject(Error('activation'))
    }
    function watch() {
      if (pending.state === 'redundant') finish(false)
      else if (pending.state === 'activated' && navigator.serviceWorker.controller?.scriptURL === worker)
        finish(true)
    }
    pending.addEventListener('statechange', watch)
    navigator.serviceWorker.addEventListener('controllerchange', watch)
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
    if (owns(reg)) await reg.unregister()
    await storage.clear()
  })
