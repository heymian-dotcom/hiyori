import { useState, useEffect } from 'react'
import { Search, ChevronRight, Bookmark, ArrowRight, Play, Pause, Eye, X, Maximize2 } from 'lucide-react'
import pocket from './data/pocket'
import { library, cards, daily } from './game'
import { cities, index, scenes, plain } from './content'
import { sceneMatch, phraseMatch, queryWords, role } from './search'
import { Back, Dialog, JP, Phrase, Shiba, Sound, Speed, Sticker, useApp } from './ui'
import { kanaSets, kanaRound, kanaAudio } from '../../src/kana'
const tags = [...new Set(pocket.map((x) => x.tag))]
function Entry({ line }) {
  const { go, sound } = useApp()
  const [expanded, set] = useState(false)
  const s = index[line.scene]
  function close() {
    sound.stop()
    set(false)
  }
  return (
    <article className="paper bookEntry">
      <Phrase
        line={line}
        translation
        full
        extra={
          <div className="entryLabel">
            {s ? (
              <button onClick={() => go('book/' + s.id)}>
                {s.level}　{plain(s.location)} ・ {role(line)} <ChevronRight size={14} />
              </button>
            ) : (
              <span>{line.tag}</span>
            )}
            <button title="大きく見せる" aria-label="大きく見せる" onClick={() => set(true)}>
              <Maximize2 size={16} />
            </button>
          </div>
        }
      />
      {expanded && (
        <Dialog title="相手に見せる" close={close}>
          <div className="showPhrase">
            <JP text={line.jp} ruby={false} />
            <div className="row">
              <Sound line={line} primary />
              <Sound line={line} slow />
            </div>
          </div>
        </Dialog>
      )}
    </article>
  )
}
function Script({ s }) {
  const { go, sound } = useApp()
  const [playing, set] = useState(false)
  const [show, setShow] = useState(true)
  function run(i) {
    if (i === 4) {
      set(false)
      return
    }
    set(true)
    sound.play(s.lines[i], { onEnd: () => run(i + 1) })
  }
  useEffect(() => {
    if (!sound.active) set(false)
  }, [sound.active])
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back label="フレーズ帳へ" onClick={() => go('book/scenes')} />
        <Speed />
      </div>
      <section className="paper question script">
        <div className="row">
          <Sticker n={s.icon} size={72} />
          <div>
            <small>
              {s.level} ・ {cities[s.city]}
            </small>
            <h1>{plain(s.location)}</h1>
            <span>{s.title}</span>
          </div>
          <Sound line={{ jp: s.location, key: s.id + 'p' }} iconOnly />
        </div>
        <div className="row spread wrap">
          <button
            className="outline"
            onClick={() => {
              if (playing) {
                sound.stop()
                set(false)
              } else run(0)
            }}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
            {playing ? '停止' : '会話を通して聞く'}
          </button>
          <button
            className="tiny"
            aria-pressed={!show}
            onClick={() => {
              sound.stop()
              setShow(!show)
            }}
          >
            <Eye size={16} />
            {show ? '自分の字幕を隠す' : '答えを見る'}
          </button>
        </div>
        <div className="exchange">
          {s.lines.map((t, i) => (
            <div className={i % 2 ? 'myLine' : ''} key={t.key}>
              <b>{i % 2 ? 'あなた' : s.host}</b>
              {show || !(i % 2) ? <Phrase line={t} full /> : <p lang="zh-HK">{t.zh}</p>}
            </div>
          ))}
        </div>
        <h3>ことば</h3>
        {s.words.map((t) => (
          <Phrase key={t.key} line={t} full />
        ))}
        {show && (
          <div className="fact">
            <b>表現のポイント</b>
            <p lang="zh-HK">{s.note}</p>
          </div>
        )}
      </section>
    </div>
  )
}
export function Book({ filter }) {
  const { profile: p, go } = useApp()
  const [query, set] = useState('')
  const [tag, choose] = useState('全部')
  const [city, pick] = useState('all')
  const group = filter === 'saved' ? 'saved' : filter === 'scenes' ? 'scenes' : 'pocket'
  const [count, more] = useState(15)
  if (Object.hasOwn(index, filter)) return <Script s={index[filter]} />
  const words = queryWords(query)
  const q = words.length > 0
  const sceneResults = scenes.filter((s) => (city === 'all' || s.city === city) && sceneMatch(s, words))
  const data = group === 'saved' ? p.saved.map((k) => cards[k]) : q ? library : pocket
  const list = data.filter(
    (t) => (group === 'saved' || tag === '全部' || tag === t.tag) && phraseMatch(t, words),
  )
  return (
    <div className="standard">
      <div className="sectionHead">
        <h1>フレーズ帳</h1>
        <Speed />
      </div>
      <div className="bookTabs">
        {[
          ['pocket', '旅のひと言'],
          ['scenes', '全会話'],
          ['saved', '保存'],
        ].map(([k, l]) => (
          <button aria-pressed={group === k} key={k} onClick={() => go('book/' + k)}>
            {k === 'saved' && <Bookmark size={16} />}
            {l} {k === 'saved' ? p.saved.length : ''}
          </button>
        ))}
      </div>
      <div className="searchBar">
        <Search size={20} />
        <input
          type="search"
          aria-label="検索"
          maxLength={100}
          placeholder={group === 'scenes' ? '駅・場面・レベルを検索' : '日本語・廣東話・ローマ字で検索'}
          value={query}
          onChange={(e) => {
            set(e.target.value)
            more(15)
            choose('全部')
          }}
        />
      </div>
      {group === 'scenes' ? (
        <>
          <div className="pills">
            {['all', 'tokyo', 'osaka'].map((c) => (
              <button key={c} aria-pressed={city === c} onClick={() => pick(c)}>
                {cities[c] || '全部'}
              </button>
            ))}
          </div>
          <div className="scriptsList">
            {sceneResults.map((s) => (
              <button className="paper scriptLink" key={s.id} onClick={() => go('book/' + s.id)}>
                <Sticker n={s.icon} size={54} />
                <span>
                  <b>{plain(s.location)}</b>
                  <small>
                    {s.level} ・ {s.title}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
          {!sceneResults.length && <p className="empty">見つかりませんでした。</p>}
        </>
      ) : (
        <>
          {group === 'pocket' && !q && (
            <div className="pills">
              {['全部', ...tags].map((c) => (
                <button
                  key={c}
                  aria-pressed={c === tag}
                  onClick={() => {
                    choose(c)
                    more(15)
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {group === 'pocket' &&
            (tag === '助けて' || (!q && tag === '全部') || (q && list.some((t) => t.tag === '助けて'))) && (
              <div className="safety">
                <b>日本国内の緊急通報</b>　救急・消防 <strong>119</strong>　警察 <strong>110</strong>
              </div>
            )}
          {!list.length && (
            <div className="paper empty">
              <Shiba />
              <b>{q ? '見つかりませんでした。' : 'まだ保存したフレーズがありません。'}</b>
              {!q && (
                <button className="outline" onClick={() => go('book')}>
                  ひと言を探す <ArrowRight size={16} />
                </button>
              )}
            </div>
          )}
          <div className="bookEntries">
            {list.slice(0, count).map((t) => (
              <Entry key={t.key} line={t} />
            ))}
          </div>
          {count < list.length && (
            <button className="outline more" onClick={() => more(count + 15)}>
              もっと見る（あと{list.length - count}件）
            </button>
          )}
        </>
      )}
    </div>
  )
}
const letterLine = (l) => ({ key: kanaAudio(l.sound), jp: l.kana })
function Quiz({ set, back }) {
  const { profile: p, update, day, sound } = useApp()
  const [round] = useState(() => kanaRound(set))
  const [at, next] = useState(0)
  const [choice, pick] = useState(null)
  const [score, add] = useState(0)
  const q = round[at]
  const ready = choice !== null
  const hear = q?.mode === 'hear'
  function select(l) {
    if (ready) return
    pick(l)
    sound.play(letterLine(q.right))
    if (l.kana === q.right.kana) add(score + 1)
  }
  function advance() {
    sound.stop()
    if (at === round.length - 1) {
      const before = p.kana[set.id] || 0
      update(
        daily(
          { ...p, kana: { ...p.kana, [set.id]: Math.max(before, score) } },
          day,
          'kana',
          Math.max(0, score - before),
        ),
      )
    }
    next(at + 1)
    pick(null)
  }
  return (
    <section className="paper quiz">
      <div className="row spread">
        <b>{set.name} クイズ</b>
        <button className="round" onClick={back} aria-label="クイズを閉じる">
          <X />
        </button>
      </div>
      {!q ? (
        <div className="empty">
          <Shiba />
          <h2>
            {score} / {round.length} 正解
          </h2>
          <button className="primary" onClick={back}>
            五十音へ
          </button>
        </div>
      ) : (
        <>
          <progress max={round.length} value={at + 1} />
          <p>
            {at + 1} / {round.length} ・ {hear ? '聞いた文字を選ぼう' : '読み方を選ぼう'}
          </p>
          {hear ? <Sound line={letterLine(q.right)} primary label="音を聞く" /> : <h1>{q.right.kana}</h1>}
          <div className="quizGrid">
            {q.options.map((l, i) => (
              <button
                disabled={ready}
                className={ready ? (l.kana === q.right.kana ? 'ok' : l === choice ? 'bad' : '') : ''}
                key={i}
                onClick={() => select(l)}
              >
                {hear ? l.kana : l.sound}
              </button>
            ))}
          </div>
          {ready && (
            <>
              <p>
                {choice.kana === q.right.kana ? '正解！' : 'お手本　'}
                {q.right.kana}（{q.right.sound}）
              </p>
              <button className="primary wide" onClick={advance}>
                {at === round.length - 1 ? '結果へ' : '次へ'}
                <ArrowRight size={18} />
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
export function Kana() {
  const { profile: p, sound, go } = useApp()
  const [type, choose] = useState('h')
  const [set, quiz] = useState(null)
  const [active, pick] = useState(null)
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back onClick={() => go('map')} />
        <Speed />
      </div>
      {set ? (
        <Quiz
          set={set}
          back={() => {
            sound.stop()
            quiz(null)
          }}
        />
      ) : (
        <section className="paper syllables">
          <h1>五十音</h1>
          <p className="desc" lang="zh-HK">
            撳字聽讀音，每組有十題小測。刷新最佳成績可賺 XP。
          </p>
          <div className="bookTabs">
            {['h', 'k'].map((t) => (
              <button
                key={t}
                aria-pressed={type === t}
                onClick={() => {
                  sound.stop()
                  choose(t)
                }}
              >
                {t === 'h' ? 'ひらがな' : 'カタカナ'}
              </button>
            ))}
          </div>
          {kanaSets[type].map((row) => (
            <div key={row.id} className="kanaSet">
              <div className="row spread">
                <b>{row.name}</b>
                <button
                  className="tiny"
                  onClick={() => {
                    sound.stop()
                    quiz(row)
                    window.scrollTo(0, 0)
                  }}
                >
                  {p.kana[row.id] != null ? p.kana[row.id] + '/10　' : ''}小テスト{' '}
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="letters">
                {row.letters.map((l) => (
                  <button
                    key={l.kana}
                    aria-pressed={active === l.kana}
                    onClick={() => {
                      sound.play(letterLine(l))
                      pick(l.kana)
                    }}
                  >
                    {l.kana}
                    <small>{l.sound}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
