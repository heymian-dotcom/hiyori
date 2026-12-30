import test from 'node:test'
import assert from 'node:assert/strict'
import { library } from '../src/game.js'
import { scenes } from '../src/content.js'
import { queryWords, sceneMatch, phraseMatch, role } from '../src/search.js'
const scripts = (q) => scenes.filter((s) => sceneMatch(s, queryWords(q))).map((s) => s.id)
const phrases = (q) => library.filter((t) => phraseMatch(t, queryWords(q))).map((t) => t.key)
test('travellers can find all 50 scenes from Hong Kong place names, signs, kana and romanisation', () => {
  assert.equal(scripts('').length, 50)
  assert.deepEqual(scripts('N1 KIX'), ['o25'])
  assert.deepEqual(scripts('Ｔōｋｙō n5 影相'), ['t03'])
  assert.deepEqual(scripts('Dōtonbori'), ['o02', 'o21'])
  assert.deepEqual(scripts('澀谷'), ['t06'])
  assert.deepEqual(scripts('天王寺 N4'), ['o07'])
  assert.ok(phrases('にっぽんばし').includes('o17k'))
  assert.ok(phrases('ｼﾅｶﾞﾜ').includes('t011'))
  assert.ok(phrases('Shinagawa made desu').includes('t011'))
  assert.ok(phrases('關西機場 なんば').includes('o011'))
  assert.ok(phrases('過敏 蝦').includes('t171'))
  assert.equal(phrases('∴不存在嘅字').length, 0)
})
test('emergency and common tourist phrases are searchable before unlocking any stop', () => {
  assert.deepEqual(phrases('119'), ['p002v', 'p058v'])
  assert.deepEqual(phrases('110'), ['p003v'])
  for (const [word, key] of [
    ['USJ', 'p032v'],
    ['迪士尼', 'p031v'],
    ['主題樂園 身高', 'p041v'],
    ['的士', 'p015v'],
    ['廁所', 'p011v'],
    ['酒店 寄存', 'p060v'],
  ])
    assert.ok(phrases(word).includes(key), word)
  for (const t of library) assert.ok(role(t))
  assert.equal(library.filter((t) => role(t) === 'あなた').length, 100)
})
