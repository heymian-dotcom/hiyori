// All inputs are public course assets, fetched only after the learner taps Download.
// A partial transfer never replaces the current, usable version in IndexedDB.
export async function digest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}

export function batchesFor({ files, batches }, cached) {
  const pending = new Map(files.map((row) => [row[0], row]))
  if (pending.size !== files.length) throw Error('duplicate')
  const wanted = (row) => !cached.has(row[2])
  const jobs = []
  const job = (row) => jobs.push({ file: row[0], hash: row[2], rows: [row] })
  for (const [hash, names] of batches ?? []) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !Array.isArray(names) || !names.length || names.length > 128)
      throw Error('batch')
    const all = names.map((name) => {
      const row = pending.get(name)
      if (!row || !name.startsWith('audio/') || !name.endsWith('.mp3')) throw Error('batch')
      pending.delete(name)
      return row
    })
    const need = all.filter(wanted)
    if (need.length === 0) continue
    // A correction to a couple of phrases should not require the whole route again.
    if (need.length <= 3) need.forEach(job)
    else jobs.push({ file: 'packs/' + hash + '.bin', hash, rows: all })
  }
  for (const row of pending.values()) if (wanted(row)) job(row)
  return jobs
}
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    function stop() {
      clearTimeout(timer)
      reject(Error('interrupted'))
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}
export async function fetchOne(url, signal, request = fetch, wait = delay) {
  for (let attempt = 0; attempt <= 2; attempt++) {
    signal.throwIfAborted()
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, 25000)
    signal.addEventListener('abort', abort, { once: true })
    let retry = true
    try {
      const r = await request(url, {
        credentials: 'omit',
        redirect: 'error',
        cache: 'reload',
        signal: controller.signal,
        headers: { 'X-Trip-Download': '1' },
      })
      if (r.status !== 200) {
        retry = [408, 500, 502, 503, 504].includes(r.status) && !r.headers.has('retry-after')
        throw Error('network')
      }
      const bytes = await r.arrayBuffer()
      signal.throwIfAborted()
      return { bytes, type: r.headers.get('Content-Type') || 'application/octet-stream' }
    } catch (error) {
      if (!retry || signal.aborted || attempt === 2 || globalThis.navigator?.onLine === false) throw error
    } finally {
      signal.removeEventListener('abort', abort)
      clearTimeout(timer)
    }
    await wait(attempt === 0 ? 500 : 1600, signal)
  }
}
export async function unpack(job, asset, cached) {
  if ((await digest(asset.bytes)) !== job.hash) throw Error('incomplete')
  if (job.rows.length === 1 && job.file === job.rows[0][0]) {
    const [, len, hash] = job.rows[0]
    if (asset.bytes.byteLength !== len || hash !== job.hash) throw Error('incomplete')
    return [{ hash, ...asset }]
  }
  let offset = 0
  const files = []
  for (const [, len, hash] of job.rows) {
    const bytes = asset.bytes.slice(offset, offset + len)
    if (bytes.byteLength !== len || (await digest(bytes)) !== hash) throw Error('incomplete')
    if (!cached.has(hash)) files.push({ bytes, hash, type: 'audio/mpeg' })
    offset += len
  }
  if (offset !== asset.bytes.byteLength) throw Error('incomplete')
  return files
}
