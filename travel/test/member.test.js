import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { membership, webConfig } from '../member/config.js'
import { memberNumber, issue, permits } from '../member/functions/grants.js'
import { makeCoach, http, openai } from '../member/functions/coach.js'
import { scenes, plain } from '../src/content.js'

const project = 'demo-travel-local',
  origin = 'https://heymian-dotcom.github.io'
const secret = randomBytes(32).toString('hex')
const pass = issue(secret, memberNumber(project, 'alice'))
const sample = {
  reply: 'どちらまでですか。',
  meaning: '去邊度？',
  natural: '品川までです。',
  tip: '目的地後面用「まで」。',
}
const body = { action: 'turn', pass, scene: 't01', message: '品川までです。', history: [] }
function fixture(changes = {}) {
  const calls = []
  const coach = makeCoach({
    project,
    signingKey: () => secret,
    validate: async (token) => {
      if (token === 'revoked') throw Error('untrusted message')
      return {
        uid: token,
        aud: token === 'other' ? 'demo-other' : project,
        email: 'ignored@example.invalid',
        email_verified: token !== 'unverified',
        firebase: { sign_in_provider: token === 'anonymous' ? 'anonymous' : 'google.com' },
      }
    },
    respond: async (job) => {
      calls.push(job)
      return sample
    },
    ...changes,
  })
  return { coach, calls }
}
test('Firebase is deliberately absent unless a whitelisted public configuration is selected', () => {
  assert.equal(membership(false).config, null)
  const stub = {
    projectId: project,
    appId: '1:123456789:web:abcdef012345',
    apiKey: 'AIza' + 'X'.repeat(35),
  }
  assert.equal(webConfig(stub).authDomain, project + '.firebaseapp.com')
  for (const obj of [
    null,
    {},
    { ...stub, private: 'value' },
    { ...stub, apiKey: 'wrong-type' },
    { ...stub, projectId: 'https://example.invalid' },
    { ...stub, endpoint: 'altered' },
  ])
    assert.throws(() => webConfig(obj))
})
test('anonymous, revoked, unverified, foreign accounts and absent/wrong passes make zero paid calls', async () => {
  const { coach, calls } = fixture()
  for (const token of [null, '', 'anonymous', 'revoked', 'other', 'unverified']) {
    assert.equal((await coach(token, body)).status, 401)
  }
  for (const [id, code] of [
    ['alice', null],
    ['bob', pass],
    ['alice', 'incorrect'],
    ['alice', issue(secret, memberNumber('demo-other', 'alice'))],
  ]) {
    assert.equal((await coach(id, { ...body, pass: code })).status, 403)
  }
  assert.deepEqual(calls, [])
})
test('a private pass applies only to the issuing project and user, and can be invalidated', async () => {
  const { coach, calls } = fixture()
  const number = memberNumber(project, 'alice')
  assert.equal(number.length, 24)
  assert.ok(permits(secret, number, pass))
  assert.ok(!permits(randomBytes(32).toString('hex'), number, pass))
  assert.ok(!permits(secret, memberNumber(project, 'bob'), pass))
  assert.deepEqual(await coach('alice', { action: 'verify', pass }), { status: 200, body: { ok: true } })
  assert.equal(calls.length, 0)
  assert.equal((await coach('bob', body)).status, 403)
  assert.equal(calls.length, 0)
})
test('all 50 roles come from the travel catalog, with no pass, profile, email, token or unrelated chat sent to the model', async () => {
  const { coach, calls } = fixture()
  for (const s of scenes) {
    const r = await coach('alice', { ...body, scene: s.id })
    assert.deepEqual(r, { status: 200, body: sample })
    const job = calls.at(-1)
    assert.equal(job.store, false)
    assert.equal(job.input.length, 2)
    assert.equal(job.input[0].content, plain(s.lines[0].jp))
    assert.equal(job.input[1].content, body.message)
    assert.equal(job.text.format.strict, true)
    assert.equal(job.max_output_tokens, 480)
    assert.ok(job.instructions.includes(s.goal))
    for (const privateText of [pass, secret, 'alice', 'ignored@example.invalid'])
      assert.ok(!JSON.stringify(job).includes(privateText))
  }
  assert.equal(calls.length, 50)
})
test('the request is limited to a short exchange and whitelisted travel scenes', async () => {
  const { coach, calls } = fixture()
  const pair = { guest: 'すみません。', host: 'どうしましたか。' }
  for (const extra of [
    { scene: 't26' },
    { scene: 'constructor' },
    { scene: 'work' },
    { history: new Array(5).fill(pair) },
    { history: [{ role: 'assistant' }] },
    { model: 'x' },
    { user: 'other' },
    { message: ' '.repeat(3) },
    { message: 'a'.repeat(321) },
  ]) {
    assert.equal((await coach('alice', { ...body, ...extra })).status, 400)
  }
  assert.equal(calls.length, 0)
  assert.equal((await coach('alice', { ...body, history: [pair] })).status, 200)
  assert.deepEqual(
    calls[0].input.map((x) => x.role),
    ['assistant', 'user', 'assistant', 'user'],
  )
})
test('origin and method checks run before Google and the paid model', async () => {
  const { coach, calls } = fixture()
  const method = http(coach, origin)
  async function hit(change = {}) {
    const response = {
      headers: {},
      status(v) {
        this.code = v
        return this
      },
      json(obj) {
        this.data = obj
      },
      set(k, v) {
        this.headers[k] = v
      },
      end() {},
    }
    const req = {
      method: 'POST',
      body,
      get: (n) => (n === 'origin' ? origin : 'Bearer alice'),
      is: () => true,
      ...change,
    }
    await method(req, response)
    return response
  }
  assert.equal((await hit({ method: 'OPTIONS' })).code, 204)
  assert.equal((await hit({ method: 'GET' })).code, 405)
  assert.equal((await hit({ get: () => origin + '.example.invalid' })).code, 403)
  assert.equal((await hit({ is: () => false })).code, 400)
  assert.equal((await hit({ rawBody: { length: 20000 } })).code, 400)
  assert.equal(calls.length, 0)
  const result = await hit()
  assert.equal(result.code, 200)
  assert.equal(result.headers['Access-Control-Allow-Origin'], origin)
  assert.match(result.headers['Cache-Control'], /no-store/)
  assert.equal(calls.length, 1)
})
test('OpenAI response handling is bounded, no retries or sensitive errors are echoed', async () => {
  let n = 0
  const stub = async (url, options) => {
    n++
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(JSON.parse(options.body).store, false)
    return {
      ok: true,
      json: async () => ({
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: JSON.stringify(sample) }],
          },
        ],
      }),
    }
  }
  const api = fixture({ respond: (job) => openai(job, 'local-test', stub) })
  assert.deepEqual((await api.coach('alice', body)).body, sample)
  assert.equal(n, 1)
  for (const respond of [
    async () => {
      throw Error('example private error')
    },
    async () => ({ reply: 'a' }),
    async () => ({ ...sample, irrelevant: 'x' }),
    async () => ({ ...sample, reply: 'x'.repeat(300) }),
  ]) {
    const { coach } = fixture({ respond })
    const result = await coach('alice', body)
    assert.equal(result.body.error, 'retry')
    assert.ok(result.status >= 500)
    assert.doesNotMatch(JSON.stringify(result), /private|irrelevant/)
  }
})
