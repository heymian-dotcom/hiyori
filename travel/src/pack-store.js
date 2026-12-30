// The browser may evict the Cache API on reload in some private WebKit contexts.
// Put the content-addressed, public-only pack in its own IndexedDB. No saves or accounts.
export function packStore(scope) {
  const dbName = 'tabibiyori:media:' + scope
  let opening = null
  function database() {
    if (!opening)
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName, 1)
        request.onupgradeneeded = () => request.result.createObjectStore('files')
        request.onerror = () => {
          opening = null
          reject(request.error)
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            opening = null
          }
          db.onclose = () => {
            opening = null
          }
          resolve(db)
        }
      })
    return opening
  }
  async function run(action, write = false) {
    const db = await database()
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', write ? 'readwrite' : 'readonly')
      const job = action(tx.objectStore('files'))
      tx.oncomplete = () => resolve(job?.result)
      tx.onabort = () => reject(tx.error || Error('aborted'))
      tx.onerror = () => reject(tx.error || Error('storage'))
    })
  }
  return {
    async read(path) {
      const pack = await run((store) => store.get('active'))
      const hash = pack?.entries[path]
      if (typeof hash !== 'string') return null
      const entry = await run((store) => store.get(hash))
      return entry
        ? new Response(entry.bytes, {
            headers: { 'Content-Type': entry.type, 'Content-Length': String(entry.bytes.byteLength) },
          })
        : null
    },
    status: () => run((store) => store.get('active')),
    hashes: async () => new Set(await run((store) => store.getAllKeys())),
    add: (files) =>
      run((store) => {
        for (const { hash, bytes, type } of files) store.put({ bytes, type }, hash)
      }, true),
    clear: () => run((store) => store.clear(), true),
    commit: ({ version, count, when }, entries) =>
      run((store) => {
        // Activate only when every file has been verified. Keep the previous complete
        // dataset available throughout a failed or interrupted download.
        const keep = new Set(Object.values(entries))
        const req = store.getAllKeys()
        req.onsuccess = () => {
          for (const id of req.result) if (id !== 'active' && !keep.has(id)) store.delete(id)
          store.put({ version, count, when, entries }, 'active')
        }
      }, true),
  }
}
