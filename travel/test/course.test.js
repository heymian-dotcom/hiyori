import { schoolAudio } from '../src/school/course.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { cities, index, levels, routeList, scenes, plain, kana } from '../src/content.js'
import { voiceList } from '../src/data/parse.js'
import pocket from '../src/data/pocket.js'
import { cards, library } from '../src/game.js'
import { hints } from '../src/data/feedback.js'
import { kanaSounds, kanaAudio, kanaRound, kanaSets } from '../../src/kana.js'

test('two separate N5–N1 itineraries, 25 permanent IDs each', () => {
  assert.deepEqual(levels, ['N5', 'N4', 'N3', 'N2', 'N1'])
  assert.equal(scenes.length, 50)
  assert.equal(Object.keys(index).length, 50)
  for (const city of ['tokyo', 'osaka']) {
    assert.ok(cities[city])
    const ids = []
    for (const level of levels) {
      const list = routeList(city, level)
      assert.deepEqual(
        list.map((s) => s.station),
        [1, 2, 3, 4, 5],
      )
      for (const s of list) ids.push(s.id)
    }
    assert.deepEqual(
      ids,
      Array.from({ length: 25 }, (_, i) => city[0] + String(i + 1).padStart(2, '0')),
    )
  }
})
test('all dialogues, distractors, reading aids, dialect prompts and tiles are complete', () => {
  for (const s of scenes) {
    assert.ok(s.icon >= 0 && s.icon <= 15 && Number.isInteger(s.icon))
    assert.equal(s.lines.length, 4)
    assert.equal(s.words.length, 2)
    assert.equal(hints[s.id].length, 3)
    assert.equal(new Set(hints[s.id]).size, 3)
    assert.ok(hints[s.id].every((x) => x.length > 8))
    assert.ok(s.keepsake.jp && s.keepsake.zh)
    assert.equal(s.choices[0], s.lines[1].jp)
    assert.equal(s.chunks.join('／'), s.lines[3].jp)
    assert.equal(s.chunks.length, 3)
    assert.equal(new Set(s.chunks.map((x) => plain(x).replace(/[。、]/g, ''))).size, 3)
    for (const list of [s.choices, s.answers, s.bonus]) {
      assert.equal(list.length, 3)
      assert.equal(new Set(list.map(plain)).size, 3)
    }
    for (const jp of [
      s.location,
      ...s.choices,
      ...s.answers,
      s.ask,
      ...s.words.map((x) => x.jp),
      ...s.lines.map((x) => x.jp),
    ]) {
      assert.doesNotMatch(kana(jp), /[一-龥々()／]|[0-9]/, s.id + ' ' + jp)
      assert.doesNotMatch(plain(jp), /[()／]/)
    }
    for (const field of [
      s.title,
      s.goal,
      s.host,
      s.ask,
      s.note,
      s.question,
      s.fact,
      s.quiz,
      ...s.words.map((t) => t.zh),
      ...s.lines.map((t) => t.zh),
    ])
      assert.ok(field.trim(), s.id)
  }
})
test('guessing the longest or shortest cannot exceed 45% in either city', () => {
  for (const city of Object.keys(cities)) {
    for (const group of ['choices', 'answers', 'bonus']) {
      const rows = scenes
        .filter((s) => s.city === city)
        .map((s) => s[group].map((t) => Array.from(plain(t)).length))
      for (const method of [Math.min, Math.max]) {
        const correct = rows.reduce(
          (sum, row) => sum + (row[0] === method(...row) ? 1 / row.filter((n) => n === row[0]).length : 0),
          0,
        )
        assert.ok(correct <= 0.45 * rows.length, city + ' ' + group + ' ' + method.name + ' ' + correct)
      }
    }
  }
})
test('pocket and dialogue bookmarks refer to unique Japanese phrases', () => {
  assert.equal(pocket.length, 60)
  assert.equal(new Set(pocket.map((x) => plain(x.jp))).size, 60)
  assert.equal(Object.keys(cards).length, library.length)
  for (const t of library) {
    assert.ok(t.jp.trim() && t.zh.trim())
    if (t.scene) assert.ok(index[t.scene])
    assert.doesNotMatch(kana(t.jp), /[一-龥々()／]|[0-9]/)
  }
})
test('audio files exactly match voice text, readings and media digests', async () => {
  const voices = new Set()
  for (const city of ['tokyo', 'osaka', 'pocket', 'school']) {
    const rows =
      city === 'school'
        ? schoolAudio
        : city === 'pocket'
          ? pocket
          : voiceList(scenes.filter((s) => s.city === city))
    const data = JSON.parse(readFileSync(new URL('../scripts/' + city + '.json', import.meta.url)))
    const { default: spelling } =
      city === 'school'
        ? await import('../src/school/latin.js')
        : await import('../src/data/' + city + '-latin.js')
    assert.equal(Object.keys(data).length, rows.length)
    assert.equal(Object.keys(spelling).length, rows.length)
    for (const { key, jp } of rows) {
      assert.ok(!voices.has(key))
      voices.add(key)
      const line = data[key]
      assert.ok(line, key)
      assert.equal(jp, line.jp, key)
      assert.match(line.kana, /^[ァ-ヶー]+$/, key + ' ' + line.kana)
      assert.equal(line.latin, spelling[key], key)
      const mp3 = readFileSync(new URL('../public/audio/' + key + '.mp3', import.meta.url))
      assert.ok(mp3.length > 1200)
      assert.equal(createHash('sha256').update(mp3).digest('hex'), line.mp3, key)
    }
  }
  for (const k of kanaSounds) voices.add(kanaAudio(k))
  assert.deepEqual(
    new Set(readdirSync(new URL('../public/audio/', import.meta.url))),
    new Set([...voices].map((k) => k + '.mp3')),
  )
})
test('place names and counters keep reviewed readings', () => {
  const marks = ['tokyo', 'osaka', 'pocket', 'school'].map((c) =>
    JSON.parse(readFileSync(new URL('../scripts/' + c + '.json', import.meta.url))),
  )
  const lines = Object.assign({}, ...marks)
  const values = {
    t01p: 'ハネダクウコオ',
    t03p: 'アサクサ',
    t09p: 'ツキジ',
    o02p: 'ドオトンボリ',
    o03p: 'オオサカジョオ',
    o06p: 'クロモンイチバ',
    o09p: 'カイユウカン',
    o17p: 'ニッポンバシ',
    o02w1: 'ロッコ',
  }
  for (const [key, expected] of Object.entries(values)) assert.equal(lines[key].kana, expected, key)
  assert.match(lines.o022.kana, /ゴフン/)
  assert.match(lines.t062.kana, /ジュップン/)
  assert.match(lines.t052.kana, /シチジ/)
  assert.match(lines.t131.kana, /ヒトハコズツフクロワナシデ/)
  assert.match(lines.p042v.kana, /マタハイレマスカ/)
  assert.match(lines.p049v.kana, /トハグレマシタ/)
  assert.match(lines.o17k.kana, /ニッポンバシ.*ニホンバシ/)
  assert.equal(kana(index.t02.choices[2]), 'にほんばしはどこですか。')
})
test('kana game reuses all 101 local sounds and both scripts', () => {
  assert.equal(kanaSounds.length, 101)
  for (const sets of Object.values(kanaSets))
    for (const row of sets) {
      const items = kanaRound(row)
      assert.equal(items.length, 10)
      assert.equal(items.filter((t) => t.mode === 'hear').length, 5)
      for (const q of items) {
        assert.equal(new Set(q.options.map((l) => l.sound)).size, 4)
        assert.ok(q.options.includes(q.right))
      }
    }
})
