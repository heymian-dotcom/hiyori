import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { publicCoach } from '../scripts/coach-config.js'
import { activeCoach, CoachError, requestId, send, submission, verifiedReply } from '../src/coachClient.js'
import { catalogVersion } from '../src/catalogVersion.js'

const mock = publicCoach({ HIYORI_COACH_MODE: 'mock' })
const live = publicCoach({ HIYORI_COACH_MODE: 'live', HIYORI_COACH_ORIGIN: 'https://coach.invalid' })
const request = submission('bridge-49', 'N1', '本日中に概要をお送りします。')
const goals = ['今日、概要を共有する', '数字が確定してから最終版を出す']
const valid = {
  request_id: request.request_id,
  remaining_today: 0,
  feedback: {
    checks: [
      { goal_id: 'g1', state: 'met', quote: '本日中に概要' },
      { goal_id: 'g2', state: 'missing', quote: '' },
    ],
    good_ja: '概要を送る時期が明確です。',
    focus_ja: '最終版も一言。',
    rewrite_ja: '本日中に概要を、数字が固まり次第、最終版をお送りします。',
    why_yue: '加埋幾時交最終版。',
    retry_ja: '最終版はいつ送りますか？',
  },
}

test('off is the unconfigured build and runtime always disables portable or insecure live clients', () => {
  const page = new URL('https://heymian-dotcom.github.io/hiyori/#play')
  const off = publicCoach({ OPENAI_MODEL: 'ignored', HIYORI_COACH_ORIGIN: live.origin })
  assert.deepEqual(off, { mode: 'off', origin: '' })
  assert.ok(!activeCoach(off, page))
  assert.ok(activeCoach(live, page))
  assert.ok(!activeCoach(live, page, {}))
  assert.ok(!activeCoach(live, new URL('file:///game/Hiyori.html')))
  assert.ok(!activeCoach(live, new URL('http://example.invalid')))
  assert.ok(!activeCoach(mock, page))
  assert.ok(activeCoach(mock, new URL('http://127.0.0.1:5173')))
  for (const origin of [
    undefined,
    'http://example.invalid',
    'https://example.invalid/path',
    'https://user@example.invalid',
    'https://example.invalid?x=1',
    'https://example.invalid#fragment',
    'https://example.invalid/',
  ])
    assert.throws(() => publicCoach({ HIYORI_COACH_MODE: 'live', HIYORI_COACH_ORIGIN: origin }))
})

test('no learner identity, audio, instructions or score is transmitted', async (t) => {
  assert.deepEqual(Object.keys(request).sort(), [
    'answer_ja',
    'catalog_version',
    'exercise_id',
    'level',
    'request_id',
  ])
  assert.equal(request.catalog_version, catalogVersion)
  const token = randomBytes(32).toString('base64url')
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options })
    return Response.json(valid)
  })
  const response = await send(live, 'coach', {
    controller: new AbortController(),
    token,
    data: request,
    scenario: 'slow',
  })
  assert.equal(calls.length, 1)
  const [{ url, options }] = calls
  assert.equal(url, live.origin + '/v1/coach')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.referrerPolicy, 'no-referrer')
  assert.equal(options.cache, 'no-store')
  assert.equal(options.redirect, 'error')
  assert.deepEqual(Object.keys(options.headers).sort(), ['Authorization', 'Content-Type'])
  assert.ok(options.headers.Authorization === 'Bearer ' + token)
  assert.deepEqual(JSON.parse(options.body), request)
  assert.deepEqual(verifiedReply(response, request, goals), valid)
})

test('unlimited is a server policy and cannot be inferred from absent or malformed counts', async (t) => {
  const unlimited = { ...valid, remaining_today: 'unlimited' }
  t.mock.method(globalThis, 'fetch', async () => Response.json(unlimited))
  const value = await send(live, 'coach', { controller: new AbortController(), data: request })
  assert.deepEqual(verifiedReply(value, request, goals), unlimited)
  for (const raw of [undefined, null, false, true, -1, '0', 'unlimited ', Infinity])
    assert.throws(() => verifiedReply({ ...valid, remaining_today: raw }, request, goals), /invalid_feedback/)
})

test('mismatched requests, goals, malformed evidence and fields cannot be displayed', () => {
  for (const breakIt of [
    (v) => {
      v.request_id = randomUUID()
    },
    (v) => {
      v.remaining_today = -1
    },
    (v) => {
      v.feedback.good_ja = ' '
    },
    (v) => {
      v.feedback.checks.pop()
    },
    (v) => {
      v.feedback.checks[0].quote = '明日'
    },
    (v) => {
      v.feedback.checks[1].goal_id = 'g1'
    },
    (v) => {
      v.feedback.checks[1].quote = '本日'
    },
    (v) => {
      v.feedback.checks[1].state = 'pass'
    },
    (v) => {
      v.feedback.xp = 123
    },
    (v) => {
      v.feedback.focus_ja = '文'.repeat(141)
    },
  ]) {
    const changed = structuredClone(valid)
    breakIt(changed)
    assert.throws(() => verifiedReply(changed, request, goals), /invalid_feedback/)
  }
})

test('safe errors for HTTP failures, broken JSON, offline and client timeouts without a retry', async (t) => {
  let count = 0
  let response
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    count++
    if (response === 'abort')
      return new Promise((resolve, reject) =>
        options.signal.addEventListener('abort', () => reject(new Error())),
      )
    if (response === 'network') throw Error('unexpected server details')
    return response
  })
  const post = () => send(mock, 'coach', { controller: new AbortController(), data: request })
  for (const [status, message] of [
    [401, 'session_expired'],
    [409, 'duplicate'],
    [422, 'invalid_request'],
    [429, 'minute_limit'],
    [503, 'unavailable'],
    [504, 'timeout'],
    [200, 'invalid_feedback'],
  ]) {
    response = new Response('internal details', { status })
    await assert.rejects(post(), (err) => err instanceof CoachError && err.message === message)
  }
  response = 'network'
  await assert.rejects(post(), /network/)
  response = 'abort'
  const controller = new AbortController()
  const waiting = send(mock, 'coach', { controller, data: request })
  controller.abort()
  await assert.rejects(waiting, /timeout/)
  assert.equal(count, 9)
})

test('new attempts get distinct RFC 9562 UUIDv7 IDs even within a millisecond', () => {
  const now = 1780000000123
  const batch = new Set(Array.from({ length: 512 }, () => requestId(now)))
  assert.equal(batch.size, 512)
  for (const id of batch) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.equal(Number.parseInt(id.slice(0, 13).replace('-', ''), 16), now)
  }
})
