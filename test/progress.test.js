import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { stages, lessons, mainPath } from '../src/course.js'
import { claim, dailyTarget, emptyProfile, recommended, startRound, studyTopics } from '../src/study.js'
import {
  cleanName,
  legacyKey,
  legacySnapshot,
  profileData,
  saveQueue,
  validName,
  validPassword,
} from '../src/progress.js'
import * as privateSave from '../src/privateSave.js'
import { encryptBackup, loginLocal, restoreFile, signupLocal } from '../src/privateSave.js'
import { memberClient } from '../src/memberClient.js'
import { gameStates } from './progress-fixtures.js'

const secret = () => randomBytes(18).toString('base64url')
const today = '2026-05-16'
function storage() {
  const data = new Map()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, v) => data.set(key, v),
    removeItem: (key) => data.delete(key),
    key: (i) => [...data.keys()][i],
    get length() {
      return data.size
    },
    data,
  }
}

test('profiles can prioritise each subject without skipping their level or double claiming', () => {
  for (const level of stages)
    for (const studyTopic of Object.keys(studyTopics)) {
      const p = { ...emptyProfile(), level, studyTopic }
      const l = recommended(p, today)
      assert.equal(l.level, level)
      // The subject is preferred whenever the level has an open lesson about it.
      if (mainPath.some((x) => !x.core && x.level === level && x.topic === studyTopic)) assert.equal(l.topic, studyTopic)
      assert.notEqual(recommended({ ...p, done: [l.number] }, today).number, l.number)
    }
  const p = { ...emptyProfile(), days: { [today]: 30 }, xp: 30 }
  assert.equal(dailyTarget(p), 30)
  assert.equal(claim({ ...p, dailyTarget: 50 }, today).xp, 30)
  const low = claim({ ...p, dailyTarget: 10 }, today)
  assert.equal(low.xp, 40)
  assert.equal(claim({ ...low, dailyTarget: 30 }, today).xp, 40)
})

test('all lesson types, partially answered puzzles, saved calls, reviews and completed awards round-trip', () => {
  let i = 0
  for (const profile of gameStates()) {
    const copy = JSON.parse(JSON.stringify(profile))
    assert.deepEqual(profileData(copy), copy)
    i++
  }
  assert.ok(i >= lessons.length * 2)
})

test('do not migrate another slot or remove a source updated since confirmation', () => {
  const db = storage()
  const initial = {
    user: 'Iris',
    Amanda: { ...emptyProfile(), xp: 300 },
    Iris: { ...emptyProfile(), level: 'N1' },
  }
  db.setItem(legacyKey, JSON.stringify(initial))
  const first = legacySnapshot('Amanda', db)
  assert.equal(first.profile.xp, 300)
  assert.equal(first.profile.speaker, 'Amanda')
  assert.deepEqual(JSON.parse(db.getItem(legacyKey)), initial)
  initial.Amanda.xp++
  db.setItem(legacyKey, JSON.stringify(initial))
  assert.throws(first.finish, /legacy_changed/)
  assert.deepEqual(JSON.parse(db.getItem(legacyKey)), initial)
  legacySnapshot('Amanda', db).finish()
  assert.deepEqual(JSON.parse(db.getItem(legacyKey)), { ...initial, Amanda: emptyProfile() })
  assert.throws(() => legacySnapshot('__proto__', db), /invalid_progress/)
})

test('new records have no extension fields for identity, answer text, coach feedback or mic data', () => {
  const base = emptyProfile()
  const extra = { answer_ja: '非公開', token: secret(), password: secret(), audio: 'audio' }
  assert.deepEqual(profileData({ ...base, ...extra }), base)
  const record = startRound('lesson', lessons[0].turns, 1)
  const invalid = [
    { record: { ...record, ...extra } },
    { record: { ...record, at: 1 } },
    { record: { ...record, steps: [{ ...record.steps[0], ...extra }] } },
    { record: { ...record, steps: [{ ...record.steps[0], order: [1, 1, 1] }] } },
    { days: { '2026-02-29': 1 } },
    { memory: { '1-0': { due: today, rank: 4, ...extra } } },
    { calls: { aoki: { day: today, best: 1, ...extra } } },
    { callProgress: { aoki: [true, true, true] } },
    { dailyTarget: 15 },
    { studyTopic: 'constructor' },
    { speaker: '../../../' },
    { avatar: 'anything' },
    { done: [1, 1] },
    { done: [0] },
    { saved: ['not-real'] },
    { marks: { '049': 1 } },
  ]
  for (const item of invalid) assert.throws(() => profileData({ ...base, ...item }), /invalid_progress/)
  assert.equal(cleanName(' Ａｙａ '), 'Aya')
  for (const name of ['山田', 'Aya01', '同事A', '香港.日本', 'A-B', '佐藤_2']) assert.ok(validName(name))
  for (const name of ['', 'a', 'a@b.com', '...', 'x/y', 'A B', 'a'.repeat(25)]) assert.ok(!validName(name))
  assert.ok(
    !validPassword('a'.repeat(9)) && !validPassword('\n' + secret()) && !validPassword(' '.repeat(12)),
  )
})

test('two local sign-ins, independent ciphertext, cross-tab write conflict, backups and lost storage', async () => {
  const s = storage()
  const x = secret(),
    y = secret()
  const p = { ...emptyProfile(), xp: 75 }
  const a = await signupLocal('山田さん', x, p, s)
  const b = await signupLocal('Second', y, emptyProfile(), s)
  const raw = a.backup()
  assert.equal(s.data.size, 2)
  for (const item of [...s.data.keys(), ...s.data.values()]) {
    assert.ok(['山田さん', 'Second', x, y, 'xp":75', 'callProgress'].every((key) => !item.includes(key)))
  }
  await assert.rejects(signupLocal('second', x, p, s), /name_taken/)
  await assert.rejects(loginLocal('Second', x, s), /invalid_credentials/)
  const other = await loginLocal('山田さん', x, s)
  await a.save({ ...p, xp: 100 })
  assert.notEqual(JSON.parse(raw).iv, JSON.parse(a.backup()).iv)
  await assert.rejects(other.save({ ...p, xp: 112 }), /progress_changed/)
  assert.equal((await loginLocal('山田さん', x, s)).profile.xp, 100)
  assert.equal((await loginLocal('SECOND', y, s)).profile.xp, 0)
  assert.equal((await restoreFile(a.backup(), x)).profile.xp, 100)
  await assert.rejects(restoreFile(b.backup(), x), /invalid_backup/)
  const file = await encryptBackup('山田さん', x, p)
  assert.deepEqual((await restoreFile(file, x)).profile, p)
  s.setItem = () => {
    throw Error('unavailable')
  }
  await assert.rejects(b.save(p), /storage/)
  assert.equal((await restoreFile(b.backup(), y)).profile.xp, 0)
})

test('a delayed or lost write can only be retried in order for the same open learner', async () => {
  const writes = [],
    states = []
  let failed = false
  const queue = saveQueue(
    async (p) => {
      writes.push(p)
      if (!failed) {
        failed = true
        throw Error('network')
      }
    },
    (s) => states.push(s),
  )
  queue.put(1)
  queue.put(2)
  queue.put(3)
  await assert.rejects(queue.flush(), /network/)
  assert.equal(queue.dirty(), true)
  assert.deepEqual(writes, [1])
  await queue.flush(true)
  assert.deepEqual(writes, [1, 1, 3])
  assert.equal(queue.dirty(), false)
  assert.deepEqual(states, ['saving', 'network', 'saving', 'saved'])
  queue.close()
  queue.put(4)
  assert.deepEqual(writes, [1, 1, 3])
})

test('account protocol uses the current session and server revision and has no public invite route', async (t) => {
  const response = (data) => new Response(JSON.stringify(data), { status: 200 })
  const token = randomBytes(32).toString('base64url'),
    password = secret()
  const expires_at = new Date(Date.now() + 60000).toISOString()
  const history = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parts = new URL(url)
    assert.equal(parts.origin, 'https://study.invalid')
    assert.equal(parts.search, '')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.redirect, 'error')
    history.push(options.method + ' ' + parts.pathname)
    if (parts.pathname === '/v1/members/login') {
      assert.deepEqual(JSON.parse(options.body), { name: 'あや', password })
      return response({
        token,
        expires_at,
        revision: 5,
        progress: emptyProfile(),
        coach_enabled: true,
        remaining_today: 3,
      })
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + token)
    if (options.method === 'PUT') {
      assert.deepEqual(JSON.parse(options.body), { progress: emptyProfile(), revision: 5 })
      return response({ revision: 6 })
    }
    if (options.method === 'GET') return response({ progress: { ...emptyProfile(), xp: 100 }, revision: 8 })
    return new Response(null, { status: 204 })
  })
  const client = memberClient({ mode: 'live', origin: 'https://study.invalid' })
  await assert.rejects(client.invite(), /unavailable/)
  const person = await client.enter('あや', password)
  await person.save({ ...person.profile, token, answer_ja: '送らない' })
  assert.equal(person.revision, 6)
  assert.equal((await person.refresh()).xp, 100)
  assert.equal(person.revision, 8)
  await person.close()
  assert.deepEqual(history, [
    'POST /v1/members/login',
    'PUT /v1/progress',
    'GET /v1/progress',
    'POST /v1/logout',
  ])
})

test('sparse skill schedules and in-flight drills round-trip without rewriting legacy turns', () => {
  const card = { rank: 0, due: today }
  const old = { ...emptyProfile(), xp: 89, memory: { '55-0': card } }
  delete old.skillMemory
  assert.deepEqual(profileData(old).memory, old.memory)
  const skillMemory = { '55-0': { listen: card, speak: card, order: card, flash: card, reply: card } }
  for (const mode of Object.keys(skillMemory['55-0'])) {
    const record = startRound(mode, [lessons[54].turns[0]])
    const data = { ...old, skillMemory, record }
    assert.deepEqual(profileData(structuredClone(data)), data)
  }
  for (const bad of [
    null,
    [],
    { '55-0:listen': { listen: card } },
    { '55-0': {} },
    { '55-0': { grammar: card } },
    { '1-0': { order: card } },
    { '55-0': { ending: card } },
    { '55-0': { read: card } },
    { '55-0': { usage: card } },
    { '55-0': { reply: { rank: true, due: today } } },
    { '55-0': { speak: { ...card, rank: 5 } } },
    { '55-0': { speak: { ...card, due: '2026-02-31' } } },
    { '55-0': { listen: { ...card, text: 'not game data' } } },
  ])
    assert.throws(() => profileData({ ...old, skillMemory: bad }), /invalid_progress/)
})

test('device login and encrypted file restore retain pre-upgrade and new checkpoints separately', async () => {
  const store = storage()
  const pass = secret()
  const card = { rank: 0, due: today }
  const record = startRound('lesson', lessons[66].turns, 67, true)
  Object.assign(record, { at: 2, answers: [true, false], misses: [2], selected: 2 })
  const legacy = { ...emptyProfile(), record, xp: 143, saved: ['67-0'], memory: { '67-0': card } }
  delete legacy.skillMemory
  const device = await signupLocal('North', pass, legacy, store)
  const before = device.backup()
  assert.equal(JSON.parse(before).format, 'hiyori-personal-1')
  const upgraded = { ...legacy, skillMemory: { '67-0': { listen: card, speak: card } } }
  await device.save(upgraded)
  assert.equal(JSON.parse(device.backup()).format, 'hiyori-personal-2')
  assert.deepEqual((await loginLocal('North', pass, store)).profile, upgraded)
  assert.deepEqual((await restoreFile(before, pass)).profile.record, legacy.record)
  assert.deepEqual((await restoreFile(device.backup(), pass)).profile, upgraded)
  assert.deepEqual((await restoreFile(await encryptBackup('North', pass, upgraded), pass)).profile, upgraded)
  assert.ok(!device.backup().includes('skillMemory'))
})

test('failed cloud sync survives reload, with the last checkpoint protected per account and service', async () => {
  const store = storage()
  const pass = secret(),
    token = secret()
  const name = 'TestRecovery'
  const create = (user = name, origin = 'https://team.invalid', password = pass) =>
    privateSave.openRecovery(user, password, origin, () => 7, store)
  let online = false
  let synced
  const recovery = await create()
  assert.equal(store.length, 0)
  const queue = saveQueue(
    async (p) => {
      if (!online) throw Error('network')
      synced = p
    },
    () => {},
    recovery,
  )
  const due = { rank: 0, due: '2026-12-20' }
  const p = { ...emptyProfile(), xp: 42, memory: { '55-0': due }, skillMemory: { '55-0': { listen: due } } }
  queue.put(p)
  await assert.rejects(queue.flush(), /network/)
  assert.equal(recovery.cached, true)
  const newer = { ...p, xp: 52, record: startRound('reply', [lessons[54].turns[0]]) }
  queue.put({ ...newer, token, answer_ja: '非公開' })
  await assert.rejects(queue.flush(), /network/)
  queue.close()
  assert.equal(store.length, 1)
  for (const raw of [...store.data.keys(), ...store.data.values()]) {
    assert.ok([token, name, pass, 'skillMemory', '55-0', '非公開'].every((s) => !raw.includes(s)))
  }
  assert.equal((await create('OtherPerson')).previous.length, 0)
  assert.equal((await create(name, 'https://other.invalid')).previous.length, 0)
  assert.equal((await create(name, undefined, secret())).previous.length, 0)
  const restored = await create()
  const [previous] = restored.previous
  assert.equal(previous.revision, 7)
  assert.deepEqual(previous.profile, newer)
  assert.deepEqual((await restoreFile(previous.raw, pass)).profile, newer)
  const other = saveQueue(
    async () => {
      throw Error('network')
    },
    () => {},
    restored,
  )
  other.put(p)
  await assert.rejects(other.flush(), /network/)
  assert.equal(store.length, 2)
  previous.remove()
  assert.equal(store.length, 1)
  other.discard()
  assert.equal(store.length, 0)
  online = true
  const success = saveQueue(
    async (x) => {
      synced = x
    },
    () => {},
    recovery,
  )
  success.put(newer)
  await success.flush()
  assert.equal(synced, newer)
  assert.equal(store.length, 0)
})

test('a failed local checkpoint never breaks in-memory retry or discards a different save', async () => {
  const store = storage()
  const recovery = await privateSave.openRecovery(
    'OutOfSpace',
    secret(),
    'https://team.invalid',
    () => 2,
    store,
  )
  store.setItem = () => {
    throw Error('quota')
  }
  let attempt = 0
  const queue = saveQueue(
    async () => {
      if (++attempt === 1) throw Error('network')
    },
    () => {},
    recovery,
  )
  queue.put(emptyProfile())
  await assert.rejects(queue.flush(), /network/)
  assert.ok(queue.dirty())
  assert.equal(recovery.cached, false)
  assert.equal(store.length, 0)
  await queue.flush(true)
  assert.equal(attempt, 2)
  assert.ok(!queue.dirty())
})
