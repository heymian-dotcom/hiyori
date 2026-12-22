import test from 'node:test'
import assert from 'node:assert/strict'
import { StudioError, compareSpeech, studioClient, studioMessages } from '../src/studioClient.js'
import { readPrefs, roundSpeed, slowSpeed, speedLabel, speedPresets, wantsChinese } from '../src/prefs.js'
import { memberClient } from '../src/memberClient.js'
import { emptyProfile } from '../src/study.js'

const config = { mode: 'live', origin: 'https://study.invalid' }
const token = 'a'.repeat(43)
function upstream(t, handler) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options, data: options.body && JSON.parse(options.body) })
    return handler(calls.at(-1))
  })
  return calls
}
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

test('speed accepts a wide range, applies to slow playback and ignores damaged settings', () => {
  assert.ok(Math.min(...speedPresets) <= 0.5 && Math.max(...speedPresets) >= 1.3)
  assert.equal(roundSpeed(0.62), 0.6)
  assert.equal(roundSpeed(9), 1.5)
  assert.equal(roundSpeed(0), 0.5)
  for (const base of [...speedPresets, 0.55, 1.5]) {
    assert.ok(slowSpeed(base) < base, base)
    assert.ok(slowSpeed(base) >= 0.4)
  }
  assert.equal(slowSpeed(1), 0.75)
  assert.equal(speedLabel(0.75), '0.75×')
  assert.deepEqual(readPrefs('{"speed":0.6,"support":"full","romaji":true}'), {
    speed: 0.6,
    support: 'full',
    romaji: true,
  })
  for (const raw of [null, '', '{', '{"speed":99,"support":"x","romaji":1}', '[]'])
    assert.deepEqual(readPrefs(raw), { speed: null, support: 'auto', romaji: false })
})

test('beginners see Chinese without asking, others keep the tap', () => {
  assert.deepEqual(
    ['N5', 'N4', 'N3', 'N2', 'N1'].map((n) => wantsChinese('auto', n)),
    [true, true, false, false, false],
  )
  assert.ok(wantsChinese('full', 'N1'))
  assert.ok(!wantsChinese('tap', 'N5'))
})

test('AI requests carry only the activity, level and typed data', async (t) => {
  const calls = upstream(t, () => json({ result: { answer: 'x' } }))
  const ai = studioClient(config, token)
  assert.deepEqual(await ai.ask('ask', 'N5', { question: '？' }), { answer: 'x' })
  const [call] = calls
  assert.equal(call.url, 'https://study.invalid/v1/ai')
  assert.deepEqual(Object.keys(call.data).sort(), ['data', 'kind', 'level', 'request_id'])
  assert.equal(call.headers.Authorization, 'Bearer ' + token)
  assert.equal(call.credentials, 'omit')
  assert.equal(call.redirect, 'error')
})

test('one sentence is spoken and charged once per voice, and a failure leaves its text for the phone', async (t) => {
  let answer = () => json({ code: 'misread' }, 502)
  const calls = upstream(t, () => answer())
  let now = 1e12
  t.mock.method(Date, 'now', () => now)
  const ai = studioClient(config, token)
  const line = '会議(かいぎ)です。'
  await assert.rejects(ai.speak(line, 'f1'), { message: 'misread', text: line })
  // The next tap must not wait: the promise already says what the phone should read.
  const again = ai.speak(line, 'f1')
  assert.equal(again.text, line)
  await assert.rejects(again, /misread/)
  assert.equal(calls.length, 1)
  // One sentence that came out wrong says nothing about the others.
  answer = () => new Response(new Blob(['sound'], { type: 'audio/mpeg' }))
  const [a, b] = await Promise.all([ai.speak('はい', 'f1'), ai.speak('はい', 'f1')])
  assert.equal(a, b)
  assert.equal(ai.speak('はい', 'f1').text, undefined)
  await ai.speak('はい', 'm1')
  assert.equal(calls.length, 3)
  // When the service is down, no sentence asks it again for two minutes.
  answer = () => json({ code: 'provider_error' }, 502)
  await assert.rejects(ai.speak('朝(あさ)', 'f1'), /unavailable/)
  assert.equal(ai.speak('夜(よる)', 'f1').text, '夜(よる)')
  assert.equal(calls.length, 4)
  answer = () => new Response(new Blob(['sound'], { type: 'audio/mpeg' }))
  now += 121000
  assert.match(await ai.speak('夜(よる)', 'f1'), /^blob:/)
  assert.match(await ai.speak(line, 'f1'), /^blob:/)
  // A slow recording: the phone speaks after fifteen seconds, the clip is kept for the next tap.
  let arrive
  answer = () => new Promise((resolve) => (arrive = resolve))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const slow = assert.rejects(ai.speak('駅(えき)', 'f1'), { message: 'timeout', text: '駅(えき)' })
  t.mock.timers.tick(15000)
  await slow
  assert.equal(ai.speak('駅(えき)', 'f1').text, '駅(えき)')
  const before = calls.length
  arrive(new Response(new Blob(['sound'], { type: 'audio/mpeg' })))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(ai.speak('駅(えき)', 'f1').text, undefined)
  assert.match(await ai.speak('駅(えき)', 'f1'), /^blob:/)
  assert.equal(calls.length, before)
  t.mock.timers.reset()
  // An expired login is not something the phone should read out.
  answer = () => json({ code: 'session_expired' }, 401)
  await assert.rejects(ai.speak('昼(ひる)', 'f1'), (err) => err.message === 'session_expired' && !err.text)
  ai.close()
})

test('recordings are sent with a known type and silence is reported as such', async (t) => {
  let text = 'はい'
  const calls = upstream(t, () => json({ text }))
  const ai = studioClient(config, token)
  for (const [mime, type] of [
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/mp4', 'mp4'],
    ['audio/ogg', 'ogg'],
  ]) {
    assert.equal(await ai.listen(new Blob(['x'.repeat(20000)], { type: mime })), 'はい')
    assert.equal(calls.at(-1).data.type, type)
    assert.equal(atob(calls.at(-1).data.audio).length, 20000)
  }
  text = ' '
  await assert.rejects(ai.listen(new Blob(['x'], { type: 'audio/webm' })), /microphone/)
})

test('every failure becomes a known bilingual message', async (t) => {
  let reply
  upstream(t, () => reply())
  const ai = studioClient(config, token)
  for (const [status, code, expected] of [
    [404, 'bad_route', 'upgrade'],
    [401, 'session_expired', 'session_expired'],
    [503, 'budget_spent', 'budget_spent'],
    [502, 'invalid_feedback', 'invalid_feedback'],
    [500, '__proto__', 'unavailable'],
  ]) {
    reply = () => json({ code }, status)
    await assert.rejects(ai.ask('ask', 'N5', {}), (e) => e instanceof StudioError && e.message === expected)
    assert.equal(studioMessages[expected].length, 2)
  }
  reply = () => {
    throw TypeError('offline')
  }
  await assert.rejects(ai.ask('ask', 'N5', {}), /network/)
  reply = () => json({ result: null })
  await assert.rejects(ai.ask('ask', 'N5', {}), /invalid_feedback/)
})

test('spoken answers match kanji, kana, digits and punctuation, and show what was missed', () => {
  const target = '香港人(ほんこんじん)です。よろしくお願(ねが)いします。'
  assert.equal(compareSpeech(target, '香港人です よろしくお願いします').score, 100)
  assert.equal(compareSpeech(target, 'ほんこんじんです。よろしくおねがいします。').score, 100)
  assert.equal(compareSpeech('二(に)、四(よん)、ゼロ、七(なな)です。', '2407です').score, 100)
  for (const [model, heard] of [
    ['二十五分(にじゅうごふん)です。', '25分です'],
    ['三千円(さんぜんえん)です。', '3,000円です。'],
    ['一万二千三百円(いちまんにせんさんびゃくえん)です。', '1万2300円です'],
    ['十時(じゅうじ)に行(い)きます。', '10時に行きます'],
    ['十一時五十分(じゅういちじごじゅっぷん)です。', '11時50分です'],
    ['三万五千円(さんまんごせんえん)です。', '35,000円です'],
    ['三百円(さんびゃくえん)です。', '300円です'],
  ])
    assert.equal(compareSpeech(model, heard).score, 100, model)
  const part = compareSpeech(target, '香港人です')
  assert.ok(part.score > 20 && part.score < 70)
  assert.ok(part.parts[0].ok && !part.parts.at(-1).ok)
  assert.equal(compareSpeech(target, 'さようなら').score, 0)
})

test('an older service receives a trimmed record, a current one the full record', async (t) => {
  let format = '2'
  const calls = upstream(t, ({ url, data }) => {
    if (url.endsWith('/capabilities'))
      return json({ corrections: 'unlimited' }, 200, format ? { 'X-Hiyori-Progress': format } : {})
    if (url.endsWith('/login'))
      return json({
        token,
        expires_at: new Date(Date.now() + 60000).toISOString(),
        remaining_today: 'unlimited',
        coach_enabled: true,
        revision: 0,
        progress: null,
      })
    return json({ revision: data.revision + 1 })
  })
  const saves = () => calls.filter((c) => c.method === 'PUT').map((c) => c.data.progress)
  const p = { ...emptyProfile(), level: 'N5', done: [1, 79], kana: { 'h-a': 3 } }
  let person = await memberClient(config).enter('Mika', 'long-enough-pass')
  await person.save(p)
  assert.deepEqual([saves()[0].level, saves()[0].done, saves()[0].kana], ['N4', [1], undefined])
  assert.equal(person.behind, true)
  // Nothing new in the record: no need to ask, and nothing is held back.
  const asked = calls.filter((c) => c.url.endsWith('/capabilities')).length
  await person.save({ ...emptyProfile(), done: [1] })
  assert.equal(calls.filter((c) => c.url.endsWith('/capabilities')).length, asked)
  assert.equal(person.behind, false)
  // An even older one refuses separate review dates as well.
  format = null
  const card = { rank: 0, due: '2026-12-22' }
  await person.save({ ...p, memory: { '55-0': card }, skillMemory: { '55-0': { listen: card } } })
  assert.deepEqual([saves()[2].skillMemory, saves()[2].memory], [undefined, { '55-0': card }])
  assert.equal(person.behind, true)
  format = '3'
  person = await memberClient(config).enter('Mika', 'long-enough-pass')
  await person.save(p)
  assert.deepEqual([saves()[3].level, saves()[3].done, saves()[3].kana], ['N5', [1, 79], { 'h-a': 3 }])
  assert.equal(person.behind, false)
})

test('after the upgrade the next sign-in restores the complete record from this device', async (t) => {
  const store = new Map()
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    get length() {
      return store.size
    },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  }
  t.after(() => (globalThis.localStorage = previous))
  let format = '2',
    row = null,
    revision = 0
  upstream(t, ({ url, data, method }) => {
    if (url.endsWith('/capabilities'))
      return format ? json({}, 200, { 'X-Hiyori-Progress': format }) : json({ code: 'bad_route' }, 404)
    if (url.endsWith('/login'))
      return json({
        token,
        expires_at: new Date(Date.now() + 60000).toISOString(),
        remaining_today: 'unlimited',
        coach_enabled: true,
        revision,
        progress: row,
      })
    if (method === 'PUT') {
      // The service returns keys in its own order.
      const next = Object.fromEntries(Object.entries(data.progress).sort().reverse())
      // Sending the same record again is safe and changes nothing.
      if (JSON.stringify(next) !== JSON.stringify(row)) revision++
      row = next
      return json({ revision })
    }
    return json({}, 404)
  })
  const p = { ...emptyProfile(), level: 'N5', xp: 40, done: [1, 79], kana: { 'h-a': 3 } }
  const first = await memberClient(config).enter('Mika', 'long-enough-pass')
  await first.save(p)
  first.recovery.clear()
  assert.equal(first.recovery.cached, true)
  assert.equal(row.kana, undefined)
  // Still the older service: the learner keeps the full record on this device.
  const again = await memberClient(config).enter('Mika', 'long-enough-pass')
  assert.deepEqual(again.profile, p)
  assert.equal(again.behind, true)
  assert.equal(again.recovery.previous.length, 0)
  // The service stored a save but its answer was lost, and the first services
  // had no format route at all. Neither may strand the complete record.
  revision++
  format = null
  const later = await memberClient(config).enter('Mika', 'long-enough-pass')
  assert.deepEqual([later.profile, later.behind], [p, true])
  // No room for a second copy: the only complete one is never deleted.
  const { setItem } = globalThis.localStorage
  globalThis.localStorage.setItem = () => {
    throw Error('quota')
  }
  const copies = store.size
  const full = await memberClient(config).enter('Mika', 'long-enough-pass')
  assert.deepEqual([full.profile, store.size], [p, copies])
  globalThis.localStorage.setItem = setItem
  format = '3'
  // The open tab notices the upgrade on its next save.
  await later.save({ ...p, xp: 50 })
  assert.deepEqual([row.kana, row.done, later.behind], [{ 'h-a': 3 }, [1, 79], false])
  later.recovery.clear()
  const last = await memberClient(config).enter('Mika', 'long-enough-pass')
  assert.equal(last.profile.xp, 50)
  assert.equal(last.recovery.previous.length, 0)
  assert.ok(![...store.values()].some((v) => v.includes('"kana"')))
})
