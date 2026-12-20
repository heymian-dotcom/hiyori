// During this rollout only, use skill saves after the API confirms support.
// Each tab keeps the same build for its lifetime. No account data leaves the page.
const legacy = {"js":"./assets/index-D_QvU1Sn.js","css":"./assets/index-fGwm7MWW.css","react":"./assets/react-CQPh9hDp.js"}
const current = {"js":"./assets/index-Ib6pURqJ.js","css":"./assets/index-CmPDncwc.css","react":"./assets/react-CQPh9hDp.js"}
const api = 'https://hiyori-coach-280226917634.asia-northeast1.run.app/v1/capabilities'
const confirmed = 'hiyori-progress-v2-ready'
async function selectBuild() {
  try {
    if (localStorage.getItem(confirmed) === '1') return current
  } catch {}
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(api, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    if (response.ok && response.headers.get('x-hiyori-progress') === '2') {
      const result = await response.json()
      if (['disabled','limited','unlimited'].includes(result?.corrections)) {
        try { localStorage.setItem(confirmed, '1') } catch {}
        return current
      }
    }
  } catch {} finally {
    clearTimeout(timeout)
  }
  return legacy
}
selectBuild().then(build => {
  const link = document.createElement('link')
  link.href = build.css
  link.rel = 'stylesheet'
  const ready = new Promise(resolve => { link.onload = link.onerror = resolve })
  document.head.append(link)
  return ready.then(() => import(new URL(build.js, document.baseURI).href))
}).catch(() => {
  const root = document.getElementById('root')
  if (root && root.querySelector('[role=status]')) root.textContent = '読み込めませんでした。ページを更新してください。'
})
