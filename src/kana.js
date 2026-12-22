// Hiragana and katakana in reading order. IDs are permanent save keys.
const rows = [
  ['a', 'あ行', 'あ:a い:i う:u え:e お:o'],
  ['k', 'か行', 'か:ka き:ki く:ku け:ke こ:ko'],
  ['s', 'さ行', 'さ:sa し:shi す:su せ:se そ:so'],
  ['t', 'た行', 'た:ta ち:chi つ:tsu て:te と:to'],
  ['n', 'な行', 'な:na に:ni ぬ:nu ね:ne の:no'],
  ['h', 'は行', 'は:ha ひ:hi ふ:fu へ:he ほ:ho'],
  ['m', 'ま行', 'ま:ma み:mi む:mu め:me も:mo'],
  ['y', 'や行・わ行', 'や:ya ゆ:yu よ:yo わ:wa を:o ん:n'],
  ['r', 'ら行', 'ら:ra り:ri る:ru れ:re ろ:ro'],
  ['g', 'が行', 'が:ga ぎ:gi ぐ:gu げ:ge ご:go'],
  ['z', 'ざ行', 'ざ:za じ:ji ず:zu ぜ:ze ぞ:zo'],
  ['d', 'だ行', 'だ:da で:de ど:do'],
  ['b', 'ば行', 'ば:ba び:bi ぶ:bu べ:be ぼ:bo'],
  ['p', 'ぱ行', 'ぱ:pa ぴ:pi ぷ:pu ぺ:pe ぽ:po'],
  ['y1', 'きゃ・しゃ・ちゃ', 'きゃ:kya きゅ:kyu きょ:kyo しゃ:sha しゅ:shu しょ:sho ちゃ:cha ちゅ:chu ちょ:cho'],
  ['y2', 'にゃ・ひゃ・みゃ・りゃ', 'にゃ:nya にゅ:nyu にょ:nyo ひゃ:hya ひゅ:hyu ひょ:hyo みゃ:mya みゅ:myu みょ:myo りゃ:rya りゅ:ryu りょ:ryo'],
  ['y3', 'ぎゃ・じゃ・びゃ・ぴゃ', 'ぎゃ:gya ぎゅ:gyu ぎょ:gyo じゃ:ja じゅ:ju じょ:jo びゃ:bya びゅ:byu びょ:byo ぴゃ:pya ぴゅ:pyu ぴょ:pyo'],
]
export const toKatakana = (s) =>
  s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
const table = (script) =>
  rows.map(([id, name, list]) => ({
    id: script + '-' + id,
    script,
    name: script === 'k' ? toKatakana(name) : name,
    letters: list.split(' ').map((item) => {
      const [kana, sound] = item.split(':')
      return { kana: script === 'k' ? toKatakana(kana) : kana, sound }
    }),
  }))
export const kanaSets = { h: table('h'), k: table('k') }
export const kanaIds = [...kanaSets.h, ...kanaSets.k].map((s) => s.id)
export const kanaSounds = [...new Set(kanaSets.h.flatMap((s) => s.letters.map((l) => l.sound)))]
export const kanaAudio = (sound) => 'kana-' + sound

// Letters that learners mix up most, with a way to tell them apart.
export const lookalikes = [
  ['は', 'ほ', '「ほ」右上多一橫。'],
  ['ぬ', 'め', '「ぬ」尾段有個圈，「め」冇。'],
  ['ね', 'れ', '「ね」尾打圈，「れ」向外飛。'],
  ['ね', 'わ', '「わ」收圓肚，「ね」打圈。'],
  ['る', 'ろ', '「る」尾有圈，「ろ」冇。'],
  ['さ', 'き', '「き」有兩橫，「さ」得一橫。'],
  ['シ', 'ツ', '「シ」由下挑上，「ツ」由上撇落。'],
  ['ソ', 'ン', '「ソ」由上撇落，「ン」由下挑上。'],
  ['ク', 'ケ', '「ケ」一橫穿過右邊。'],
  ['コ', 'ユ', '「ユ」底線伸出去。'],
  ['ウ', 'ワ', '「ウ」頂有一點。'],
  ['ラ', 'ヲ', '「ヲ」中間多一橫。'],
]

// Ten questions, alternating between hearing a sound and reading a letter.
export function kanaRound(set, random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)]
  const pool = kanaSets[set.script].flatMap((s) => s.letters)
  const mix = (list) => list.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
  const order = [...mix(set.letters), ...mix(set.letters), ...mix(set.letters), ...mix(set.letters)].slice(0, 10)
  return order.map((right, i) => {
    const others = []
    // Prefer neighbours and lookalikes: an unrelated letter teaches nothing.
    const near = lookalikes.filter((pair) => pair.includes(right.kana)).flatMap((p) => p.slice(0, 2))
    const candidates = [
      ...mix(pool.filter((l) => near.includes(l.kana))),
      ...mix(set.letters),
      ...mix(pool.filter((l) => l.kana.length === right.kana.length)),
    ]
    for (const l of candidates)
      if (others.length < 3 && l.sound !== right.sound && !others.some((o) => o.sound === l.sound)) others.push(l)
    while (others.length < 3) others.push(pick(pool))
    return { mode: i % 2 ? 'read' : 'hear', right, options: mix([right, ...others]) }
  })
}
export const kanaStars = (hits) => (hits >= 10 ? 3 : hits >= 8 ? 2 : 1)
