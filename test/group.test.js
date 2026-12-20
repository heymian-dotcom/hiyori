import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import { groupLink, groupPrefix } from '../src/groupLink.js'
import { memberClient } from '../src/memberClient.js'
import { hasLocalFor, signupLocal } from '../src/privateSave.js'
import { emptyProfile } from '../src/study.js'

const random = () => randomBytes(18).toString('base64url')
const origin = 'https://group.invalid'

test('the roster and link are bounded and cannot select a service or raw login', () => {
  const code = random()
  const names = ['s1', 's2', 's3', 's4', 's5', 's6']
  const link = (roster, secret = code) => groupPrefix + roster + '/' + secret
  assert.deepEqual(groupLink(link(names.join('.').toUpperCase())), { names, invite: code })
  for (const roster of [
    's1',
    '1.s2',
    'xx.yy.zz,other',
    'xx/yy',
    's1.S1',
    'aa..bb',
    '--abc.bb',
    'aa.bb*',
    'a1.$USER',
    'abc.%20',
    'aa.abc\n',
    'a'.repeat(25) + '.bb',
    Array.from({ length: 31 }, (_, i) => 'x' + i).join('.'),
  ])
    assert.equal(groupLink(link(roster)), null)
  for (const bad of [
    undefined,
    null,
    '',
    'play',
    'home',
    'play/join/',
    'play/Amanda',
    'play/N1',
    'play/join',
    'play/join/aa.bb/' + code + '/more',
    link('aa.bb', code + '!'),
    link('aa.bb', code.slice(1)),
    link('aa.bb', code + '?to=xx'),
  ])
    assert.equal(groupLink(bad), null)
})

test('preview only requests a nonredeemable digest and never posts the roster', async (t) => {
  const invite = random()
  const expected = createHash('sha256').update(invite).digest('hex')
  const api = memberClient({ origin, mode: 'live' })
  let reply,
    n = 0
  t.mock.method(globalThis, 'fetch', async (to, settings) => {
    assert.equal(to, origin + '/v1/groups/status')
    assert.equal(settings.method, 'POST')
    assert.equal(settings.referrerPolicy, 'no-referrer')
    assert.equal(settings.credentials, 'omit')
    assert.equal(settings.cache, 'no-store')
    assert.equal(settings.redirect, 'error')
    assert.deepEqual(JSON.parse(settings.body), { group_id: expected })
    assert.ok(!settings.body.includes(invite))
    n++
    return reply
  })
  for (const state of ['pending', 'ready', 'expired']) {
    reply = Response.json({ state })
    assert.equal(await api.groupStatus(invite), state)
  }
  reply = Response.json({ code: 'bad_route' }, { status: 404 })
  assert.equal(await api.groupStatus(invite), 'pending')
  reply = Response.json({ state: 'unknown' })
  await assert.rejects(api.groupStatus(invite), /network/)
  reply = Response.json({ code: 'origin_denied' }, { status: 403 })
  await assert.rejects(api.groupStatus(invite), /network/)
  await assert.rejects(api.groupStatus('oops'), /invalid_invite/)
  assert.equal(n, 6)
})

test('a group invite uses only the group registration endpoint and cannot reset a password', async (t) => {
  const api = memberClient({ origin, mode: 'live' })
  const invite = random(),
    password = random()
  const calls = []
  t.mock.method(globalThis, 'fetch', async (to, settings) => {
    calls.push([to, JSON.parse(settings.body)])
    return Response.json({ code: 'invalid_invite' }, { status: 401 })
  })
  await assert.rejects(api.enter('s1', password, invite, true), /invalid_invite/)
  assert.deepEqual(calls, [[origin + '/v1/groups/register', { name: 's1', password, invite }]])
})

test('only an existing local profile under the selected name is eligible to move', async (t) => {
  const store = {}
  Object.defineProperty(store, 'setItem', {
    value: (k, v) => {
      store[k] = v
    },
  })
  Object.defineProperty(store, 'getItem', { value: (k) => store[k] ?? null })
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'localStorage', before)
    else delete globalThis.localStorage
  })
  assert.equal(await hasLocalFor('me'), false)
  await signupLocal('me', random(), emptyProfile())
  assert.equal(await hasLocalFor('ＭＥ'), true)
  assert.equal(await hasLocalFor('them'), false)
})
