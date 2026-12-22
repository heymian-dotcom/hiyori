import assert from 'node:assert/strict'
import test from 'node:test'
import { amounts, createMeter, hkd, usd } from '../src/spend.js'

test('amounts come from a strict header', () => {
  assert.deepEqual(amounts('2400,2400,5000,90000'), {
    cost: 2400,
    sums: { today: 2400, month: 5000, total: 90000 },
  })
  assert.deepEqual(amounts('0'), { cost: 0, sums: null })
  for (const bad of [null, undefined, '', '1,2', '1,2,3', '1,2,3,4,5', '-1', '1.5', 'x', '1, 2,3,4', '1e3', '9'.repeat(16)])
    assert.equal(amounts(bad), null, String(bad))
})

test('small amounts stay visible, and nothing paid looks like nothing', () => {
  assert.equal(usd(0), 'US$0')
  assert.equal(usd(40), '<US$0.0001')
  assert.equal(usd(2400), 'US$0.0024')
  assert.equal(usd(999_999), 'US$1.0000')
  assert.equal(usd(1_234_567), 'US$1.23')
  assert.equal(usd(1_234_567_890), 'US$1,234.57')
  assert.equal(usd(2400, 2), '<US$0.01')
  assert.equal(usd(125_000, 2), 'US$0.13')
  assert.equal(hkd(0), 'HK$0')
  assert.equal(hkd(300), '<HK$0.01')
  assert.equal(hkd(2400), '約 HK$0.02')
  assert.equal(hkd(1e6), '約 HK$7.80')
})

test('one round holds the question, the voice and the dictation before it', () => {
  const meter = createMeter()
  meter.begin('listen')
  meter.open()('300,300,300,300')
  const round = meter.begin('talk')
  meter.open()('2400,2700,2700,2700')
  meter.open()('1900,4600,4600,4600')
  assert.equal(meter.of(round), 4600)
  assert.equal(meter.read().round, round)
  // The next question starts again from nothing.
  const second = meter.begin('talk')
  assert.notEqual(second, round)
  assert.equal(meter.of(second), 0)
  // A sentence that was dictated twice belongs to the same reply.
  meter.begin('listen')
  meter.open()('300,4900,4900,4900')
  meter.begin('listen')
  meter.open()('200,5100,5100,5100')
  assert.equal(meter.of(meter.begin('talk')), 500)
  // A checked pronunciation has nothing to do with the question after it.
  meter.begin('check')
  meter.open()('300,5400,5400,5400')
  assert.equal(meter.of(meter.begin('ask')), 0)
  assert.deepEqual(meter.read().sums, { today: 5400, month: 5400, total: 5400 })
})

test('another room, window or conversation starts from nothing', () => {
  const meter = createMeter()
  const reply = meter.begin('talk')
  meter.open()('2400,2400,2400,2400')
  // A story that is read aloud in the next room is not a part of that reply.
  const back = meter.clear()
  assert.equal(meter.of(meter.read().round), 0)
  meter.open()('1900,4300,4300,4300')
  assert.equal(meter.of(meter.read().round), 1900)
  assert.equal(meter.of(reply), 2400)
  // The page behind a window that closes has its own amount again.
  back()
  assert.equal(meter.read().round, reply)
  meter.open()('100,4400,4400,4400')
  assert.equal(meter.of(reply), 2500)
  // Something dictated and never sent stays in its conversation.
  const [here, there] = [{}, {}]
  meter.enter(here)
  meter.begin('listen')
  meter.open()('300,4700,4700,4700')
  meter.enter(there)
  assert.equal(meter.of(meter.begin('talk')), 0)
  assert.equal(meter.of(here), 300)
  assert.equal(meter.of(there), 0)
})

test('a late answer counts where it was asked', () => {
  const meter = createMeter()
  const [here, there] = [{}, {}]
  meter.enter(here)
  const round = meter.begin('talk')
  const voice = meter.open()
  meter.enter(there)
  meter.begin('ask')
  voice('1900,1900,1900,1900')
  assert.equal(meter.of(round), 1900)
  assert.equal(meter.of(here), 1900)
  assert.equal(meter.of(there), 0)
  assert.equal(meter.of(meter.read().round), 0)
  // An older sentence that is read aloud belongs to its own reply.
  meter.enter(here)
  meter.open(round)('100,2000,2000,2000')
  assert.equal(meter.of(round), 2000)
  assert.equal(meter.of(here), 2000)
  meter.enter(null)
  meter.open()('50,2050,2050,2050')
  assert.equal(meter.of(here), 2000)
})

test('sums never go back when answers overtake each other', () => {
  const meter = createMeter()
  meter.open()('100,900,900,900')
  meter.open()('100,800,800,800')
  assert.equal(meter.read().sums.today, 900)
  // The database was unreachable: the amount is known, the sums are not.
  meter.open()('70')
  assert.equal(meter.read().sums.today, 900)
  assert.equal(meter.of(meter.read().round), 270)
  // A new day starts from nothing while the total stays.
  meter.open()('0,0,900,900')
  assert.equal(meter.read().sums.today, 0)
})

test('the sign-in brings the sums, and a damaged one brings nothing', () => {
  const start = { today: 1, month: 2, total: 3, since: '2026-12-22', viewer: true }
  assert.deepEqual(createMeter(start).read().sums, { today: 1, month: 2, total: 3 })
  assert.equal(createMeter(start).read().viewer, true)
  for (const odd of [undefined, null, 5, 'x', {}, { ...start, total: -1 }, { ...start, today: '1' }]) {
    assert.equal(createMeter(odd).read().sums, null)
    assert.equal(createMeter(odd).read().viewer, false)
  }
})

test('watchers hear about every change and an older service shows nothing', async () => {
  const meter = createMeter()
  let heard = 0
  const stop = meter.watch(() => heard++)
  meter.open()(null)
  meter.open()('nonsense')
  await meter.load(async () => {
    throw Error('upgrade')
  })
  await meter.load(async () => ({ today: 1, month: '2', total: 3 }))
  assert.equal(heard, 0)
  assert.equal(meter.read().sums, null)
  await meter.load(async () => ({ today: 1, month: 2, total: 3, since: '2026-12-22', viewer: true }))
  assert.deepEqual(meter.read().sums, { today: 1, month: 2, total: 3 })
  assert.equal(meter.read().since, '2026-12-22')
  assert.equal(meter.read().viewer, true)
  assert.equal(heard, 1)
  await meter.load(async () => ({ today: 1, month: 2, total: 3, since: '<b>', viewer: 'yes' }))
  assert.equal(meter.read().viewer, false)
  assert.equal(meter.read().since, '')
  stop()
  meter.begin('ask')
  assert.equal(heard, 2)
})
