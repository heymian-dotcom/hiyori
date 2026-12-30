// Scope is the travel directory only. Never intercept the work app, login, API calls or user data.
import { packStore } from '../src/pack-store.js'
const root = self.registration.scope
const store = packStore(root)
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

async function local(request, path) {
  const file = await store.read(path || 'index.html')
  if (!file) return null
  const range = request.headers.get('range')
  if (!range || !path.endsWith('.mp3')) return file
  const data = await file.arrayBuffer(),
    size = data.byteLength,
    match = /^bytes=(\d*)-(\d*)$/.exec(range)
  const bad = () => new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
  if (!match || !(match[1] || match[2])) return bad()
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start > end || start >= size || start < 0) return bad()
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
    },
  })
}
async function respond(request, path) {
  // Allow an online deployment to replace the page without touching the user's save.
  // If the network is temporarily unreachable the latest complete opt-in pack is used.
  if (self.navigator.onLine === false) {
    const file = await local(request, path).catch(() => null)
    if (file) return file
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4200)
  try {
    const online = await fetch(request, { signal: controller.signal })
    if (online.ok) return online
    return (await local(request, path).catch(() => null)) || online
  } catch {
    return (await local(request, path).catch(() => null)) || Response.error()
  } finally {
    clearTimeout(timer)
  }
}
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (
    req.method !== 'GET' ||
    !req.url.startsWith(root) ||
    req.headers.has('authorization') ||
    req.headers.has('X-Trip-Download')
  )
    return
  // A navigation Request may contain the client-side route, e.g. #game/o16.
  // Serve index.html for it without changing the location used to resume play.
  const path = req.url.slice(root.length).split(/[?#]/, 1)[0]
  if (
    !/^(?:|index\.html|app\.webmanifest|(?:assets|images|audio)\/[\w.-]+|[\w.-]+\.(?:txt|woff2))$/.test(
      path,
    )
  )
    return
  e.respondWith(respond(req, path))
})
