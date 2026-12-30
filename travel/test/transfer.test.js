import test from 'node:test'
import assert from 'node:assert/strict'
import { batchesFor, digest, fetchOne, unpack } from '../src/transfer.js'

const encode = (value) => new TextEncoder().encode(value)
async function fixture() {
  const voices = ['空港', '電車', 'なんば', '東京', '大阪', '浅草']
  const files = await Promise.all(
    voices.map(async (word, i) => {
      const bytes = encode(word)
      return ['audio/v' + i + '.mp3', bytes.length, await digest(bytes)]
    }),
  )
  const bytes = encode(voices.join('')).buffer
  const hash = await digest(bytes)
  return { files, bytes, hash, batches: [[hash, files.map((row) => row[0])]] }
}
test('a fresh offline pack downloads one route at a time and recovers the exact individual clips', async () => {
  const pack = await fixture(),
    cached = new Set()
  const jobs = batchesFor(pack, cached)
  assert.equal(jobs.length, 1)
  const job = jobs[0]
  assert.equal(job.file, 'packs/' + pack.hash + '.bin')
  const items = await unpack(job, pack, cached)
  for (const [i, entry] of items.entries()) {
    assert.equal(entry.bytes.byteLength, pack.files[i][1])
    assert.equal(entry.type, 'audio/mpeg')
    assert.equal(await digest(entry.bytes), pack.files[i][2])
  }
  assert.equal(batchesFor({ files: pack.files }, cached).length, pack.files.length)
  const hashes = pack.files.map((row) => row[2])
  assert.deepEqual(batchesFor(pack, new Set(hashes)), [])
  const update = batchesFor(pack, new Set(hashes.slice(0, -1)))
  assert.equal(update.length, 1)
  assert.equal(update[0].file, pack.files.at(-1)[0])
  assert.equal((await unpack(job, pack, new Set(hashes.slice(0, 1)))).length, 5)
})
test('an invalid or incomplete batch is rejected before it can be saved', async () => {
  const pack = await fixture(),
    cached = new Set()
  const job = batchesFor(pack, cached)[0]
  const fail = (info = job, asset = pack) => assert.rejects(unpack(info, asset, cached), /incomplete/)
  await fail(job, { bytes: pack.bytes.slice(1) })
  await fail({ ...job, rows: job.rows.slice(0, -1) })
  await fail({ ...job, rows: [...job.rows].reverse() })
  for (const [hash, names] of [
    ['bad', ['audio/v0.mp3']],
    [pack.hash, []],
    [pack.hash, ['../file.mp3']],
    [pack.hash, ['audio/v0.mp3', 'audio/v0.mp3']],
  ]) {
    assert.throws(() => batchesFor({ ...pack, batches: [[hash, names]] }, cached))
  }
})
test('static asset requests can recover from intermittent 503s and dropped connections', async () => {
  const waits = [],
    calls = []
  const fetcher = async (url, init) => {
    calls.push(url)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.headers['X-Trip-Download'], '1')
    if (calls.length === 1) return new Response(null, { status: 503 })
    if (calls.length === 2) throw TypeError('connection lost')
    return new Response('ok', { headers: { 'Content-Type': 'audio/mp3' } })
  }
  const asset = await fetchOne('audio/t010.mp3', new AbortController().signal, fetcher, async (ms) =>
    waits.push(ms),
  )
  assert.equal(new TextDecoder().decode(asset.bytes), 'ok')
  assert.equal(asset.type, 'audio/mp3')
  assert.deepEqual(waits, [500, 1600])
  assert.equal(calls.length, 3)
})
test('cancelled downloads, non-retryable errors and retry limits are respected', async () => {
  for (const [status, times, headers] of [
    [404, 1],
    [429, 1],
    [403, 1],
    [503, 1, { 'Retry-After': '60' }],
    [503, 3],
  ]) {
    let calls = 0
    await assert.rejects(
      fetchOne(
        'pack.json',
        new AbortController().signal,
        async () => {
          calls++
          return new Response(null, { status, headers })
        },
        async () => {},
      ),
    )
    assert.equal(calls, times)
  }
  const controller = new AbortController()
  const request = fetchOne('pack.json', controller.signal, async () => new Response(null, { status: 502 }))
  controller.abort()
  await assert.rejects(request)
})
