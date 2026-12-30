import { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Lightbulb,
  RotateCcw,
  BookOpen,
  X,
  MapPin,
  Captions,
  Sparkles,
} from 'lucide-react'
import { index, cities, plain } from './content'
import {
  answer,
  complete,
  due,
  finish,
  labels,
  nextRoute,
  skill,
  skills,
  start,
  updateRun,
  xp,
} from './game'
import { Back, JP, Gloss, Sound, Speed, Recorder, Phrase, Shiba, Stars, Sticker, two, useApp } from './ui'
import { Seal } from './map'
import { hints } from './data/feedback'

export function Visit({ s }) {
  const { profile: p, update, go, pref } = useApp()
  const run = p.runs[s.id]
  const [words, show] = useState(false)
  const hard = run ? run.hard : p.prefs.hard
  const loc = { key: s.id + 'p', jp: s.location }
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back onClick={() => go('map')} />
        <Speed />
      </div>
      <section className="paper briefing">
        <div className="destination">
          <Sticker n={s.icon} size={105} />
          <div>
            <small className="overline">
              {cities[s.city]} ・ {s.level} ・ {two(s.station)} / 05
            </small>
            <h1>
              <JP text={s.location} id={loc.key} />
              <Sound line={loc} iconOnly />
            </h1>
            <h2>{s.title}</h2>
          </div>
        </div>
        <div className="goalBox">
          <b>
            <MapPin size={17} /> 今回のミッション
          </b>
          <p lang="zh-HK">{s.goal}</p>
        </div>
        {!run ? (
          <>
            <div className="modes">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  className={hard === v ? 'on' : ''}
                  aria-pressed={hard === v}
                  onClick={() => pref({ hard: v })}
                >
                  <b>{v ? '実戦' : '練習'}</b>
                  <span lang="zh-HK">{v ? '先開口，再揀回應' : '睇字幕，跟住練習'}</span>
                </button>
              ))}
            </div>
            <button className="wordsToggle" onClick={() => show(!words)} aria-expanded={words}>
              <BookOpen size={19} />
              先にことばを見る <small>2 語</small>
              <ChevronRight className={words ? 'rotated' : ''} size={19} />
            </button>
            {words && (
              <div className="wordPreview">
                {s.words.map((t) => (
                  <Phrase key={t.key} line={t} full />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="resumeInfo">
            <b>
              {hard ? '実戦' : '練習'} ・ {run.at + 1} / 5
            </b>
            　{labels[skill(run)]}
          </div>
        )}
        <button
          className="primary wide"
          onClick={() => {
            if (!run || s.city !== p.city || s.level !== p.level)
              update(updateRun(p, run || start(s, hard)))
            go('game/' + s.id)
          }}
        >
          {run ? '続きから' : words ? (hard ? '実戦を始める' : '練習を始める') : 'すぐ始める'}
          <ArrowRight size={18} />
        </button>
        <p className="smallNote" lang="zh-HK">
          約 3 分鐘 · 可以唔錄音。時間、路線同收費係練習例子，出發前請查官方最新安排。
        </p>
      </section>
    </div>
  )
}

function Options({ items, r, act, zh = false, ready = true }) {
  const missed = r.misses.at(-1)
  const clue =
    skill(r) === 'listen' ? hints[r.id][2] : skill(r) === 'reply' ? hints[r.id][missed - 1] : null
  return (
    <>
      <div className="options">
        {r.order[skill(r)].map((v, i) => {
          const bad = r.misses.includes(v),
            ok = r.done && v === 0
          return (
            <button
              type="button"
              key={v}
              disabled={bad || r.done || !ready}
              className={bad ? 'bad' : ok ? 'ok' : ''}
              onClick={() => act('choose', v)}
            >
              <span className="letter">{String.fromCharCode(i + 65)}</span>
              {zh ? <span lang="zh-HK">{items[v]}</span> : <JP text={items[v]} />}
              {ok ? <Check size={18} /> : bad ? <X size={18} /> : null}
            </button>
          )
        })}
      </div>
      {missed !== undefined && !r.done && (
        <div role="status" className="tryAgain">
          <RotateCcw size={15} />
          <div>
            {zh
              ? 'もう一度考えてみよう。'
              : skill(r) === 'listen'
                ? 'もう一度、聞いてみましょう。'
                : 'もう一度、答えてみよう。'}
            {clue && <Gloss>{clue}</Gloss>}
          </div>
        </div>
      )}
    </>
  )
}
function Partner({ s, line, r, listen = false, act }) {
  const visible = (!listen && !r.hard) || r.done || r.hint
  return (
    <div className="partner">
      <div className="row">
        <Sticker n={s.icon} size={42} />
        <b>{s.host}</b>
        <div className="grow" />
        {!r.done && (listen || r.hard) && (
          <button type="button" className="tiny" disabled={r.hint} onClick={() => act('hint')}>
            <Captions size={15} />
            {r.hint ? '字幕あり' : '字幕ヒント'}
          </button>
        )}
      </div>
      <div className="row wrap audioButtons">
        <Sound
          line={line}
          heard={() => act('heard')}
          primary
          label={r.heard ? 'もう一度聞く' : '会話を聞く'}
        />
        <Sound line={line} heard={() => act('heard')} slow />
      </div>
      {visible && (
        <div className="quote">
          <JP text={line.jp} id={line.key} />
          <Gloss>{line.zh}</Gloss>
        </div>
      )}
    </div>
  )
}
function Reply({ s, r, act }) {
  const [a, b] = s.lines
  return (
    <>
      <h2>どう答えますか？</h2>
      <p className="situation" lang="zh-HK">
        {s.goal}
      </p>
      <Partner s={s} line={a} r={r} act={act} />
      {r.hard && !r.show ? (
        <div className="freeSpeak">
          <h3>まずは自分の言葉で</h3>
          <p lang="zh-HK">先試吓自己講，再睇選項。</p>
          <Recorder />
          <button className="primary wide" onClick={() => act('show')}>
            選択肢を見る <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <Options items={s.choices} r={r} act={act} />
      )}
      {r.done && (
        <div className="model">
          <b>お手本</b>
          <Phrase line={b} full />
        </div>
      )}
    </>
  )
}
function Listen({ s, r, act }) {
  const c = s.lines[2]
  return (
    <>
      <h2>聞き取ってみよう</h2>
      <Partner s={s} line={c} r={r} act={act} listen />
      <div className="listenQuestion row spread">
        <div>
          <JP text={s.ask} id={s.id + 'q'} />
          <Gloss>{s.question}</Gloss>
        </div>
        <Sound line={{ key: s.id + 'q', jp: s.ask }} iconOnly />
      </div>
      {!r.heard && !r.hint && <small className="nudge">音声を聞くか、字幕ヒントを開いてください。</small>}
      <Options r={r} act={act} items={s.answers} ready={r.heard || r.hint} />
    </>
  )
}
function Build({ s, r, act }) {
  const d = s.lines[3]
  const piece = (i) => <JP text={s.chunks[i].replace(/[。、]/g, '')} />
  return (
    <>
      <h2>ひと言、組み立てよう</h2>
      <p lang="zh-HK" className="situation">
        {d.zh}
      </p>
      {!r.done && (
        <>
          <div aria-label="作った文" className="assembled">
            {!r.input.length && <span>下のことばを順番にタップ</span>}
            {r.input.map((i) => (
              <button key={i} onClick={() => act('remove', i)}>
                {piece(i)}
                <X size={12} />
              </button>
            ))}
          </div>
          <div className="tiles">
            {r.order.build.map((i) => (
              <button key={i} disabled={r.input.includes(i)} onClick={() => act('add', i)}>
                {piece(i)}
              </button>
            ))}
          </div>
          <div className="row spread">
            <button className="tiny" onClick={() => act('reset')}>
              <RotateCcw size={15} />
              並べ直す
            </button>
            <button className="tiny" onClick={() => act('hint')} disabled={r.hint}>
              <Lightbulb size={15} />
              ヒント
            </button>
          </div>
          {(r.hint || r.misses.length > 0) && (
            <div className="fact" role="status">
              {r.misses.length > 0 ? 'もう一度。' : ''}「{plain(s.chunks[0])}」から始めてみよう。
            </div>
          )}
          <button
            className="primary wide"
            onClick={() => act('check')}
            disabled={r.input.length !== s.chunks.length}
          >
            確認する <Check size={19} />
          </button>
        </>
      )}
      {r.done && (
        <div className="model">
          <b>お手本</b>
          <Phrase line={d} full />
        </div>
      )}
    </>
  )
}
function Speak({ s, r, act }) {
  const [reveal, set] = useState(!r.hard || r.done)
  return (
    <>
      <h2>声に出してみよう</h2>
      <p className="situation" lang="zh-HK">
        聽對方講，再扮旅客跟住答。可以逐句重播，唔開咪都玩到。
      </p>
      <div className="exchange">
        {s.lines.map((t, i) => (
          <div className={i % 2 ? 'myLine' : ''} key={t.key}>
            <b>{i % 2 ? 'あなた' : s.host}</b>
            {i % 2 && !reveal ? <p lang="zh-HK">{t.zh}</p> : <Phrase line={t} saved={i % 2 === 1} />}
          </div>
        ))}
      </div>
      {!reveal && (
        <button className="outline wide" onClick={() => set(true)}>
          お手本を見る
        </button>
      )}
      <Recorder />
      {!r.done && (
        <>
          <small className="nudge">自己評価 ・ 読み上げの自動採点はありません</small>
          <div className="modes">
            <button onClick={() => act('talk', false)}>
              <b>要復習</b>
              <span>再練一次</span>
            </button>
            <button className="on" onClick={() => act('talk', true)}>
              <b>言えた</b>
              <span>講到啦</span>
            </button>
          </div>
        </>
      )}
    </>
  )
}
function Bonus({ s, r, act }) {
  const { profile: p } = useApp()
  return (
    <>
      <div className="row bonusTag">
        <Sparkles size={16} />{' '}
        {p.stamps[s.id]?.bonus ? '金星を獲得済み' : r.misses.length ? '復習で金星に挑戦' : 'BONUS ＋10 XP'}
      </div>
      <h2>旅の豆知識</h2>
      <p className="bonusQ" lang="zh-HK">
        {s.quiz}
      </p>
      <Options r={r} act={act} items={s.bonus} zh />
      {r.done && (
        <div className="fact">
          <b>
            <Lightbulb size={17} />
            知ってた？
          </b>
          <p lang="zh-HK">{s.fact}</p>
          <Phrase line={s.keepsake} full translation />
        </div>
      )}
    </>
  )
}
const types = { reply: Reply, listen: Listen, build: Build, talk: Speak, bonus: Bonus }
export function Mission({ s, only }) {
  const { profile: p, update, sound, go, day, award } = useApp()
  const [temp] = useState(() => (only ? start(s, p.prefs.hard, only) : null))
  const r = only ? p.drills[s.id + '.' + only] || temp : p.runs[s.id]
  const current = useRef(r)
  const latest = useRef(p)
  const date = useRef(day)
  // Audio starts asynchronously and may arrive after speed or subtitles have changed.
  latest.current = p
  date.current = day
  current.current = r
  const note = useRef()
  useEffect(() => {
    if (r?.done) note.current?.scrollIntoView({ block: 'nearest' })
  }, [r?.done])
  if (!r) return <Visit s={s} />
  const mode = skill(r),
    Question = types[mode]
  function act(action, value) {
    const live = current.current
    if (!live || skill(live) !== mode) return
    let after = answer(live, action, value)
    if (after === live) return
    if (action !== 'heard' && action !== 'hint') sound.stop()
    if (action === 'talk') after = answer(after, 'next')
    current.current = after
    if (complete(after)) {
      current.current = null
      const result = finish(latest.current, after, date.current)
      update(result)
      award({ run: after, gain: xp(result) - xp(latest.current), first: !latest.current.stamps[s.id] })
      go('result/' + s.id)
      return
    }
    latest.current = updateRun(latest.current, after)
    update(latest.current)
    if (after.at !== live.at) window.scrollTo(0, 0)
  }
  const score = r.done && !r.hint && !r.misses.length
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back label={only ? '復習に戻る' : '保存して戻る'} onClick={() => go(only ? 'review' : 'map')} />
        <Speed />
      </div>
      <div className="stepHead">
        <b>
          {s.level}　{plain(s.location)}
        </b>
        <span>
          {labels[mode]} {!only && r.at + 1 + ' / 5'}
        </span>
      </div>
      {!only && (
        <div className="dots">
          {skills.map((k, i) => (
            <i key={k} className={i < r.at ? 'past' : i === r.at ? 'here' : ''} />
          ))}
        </div>
      )}
      <section className="paper question" key={mode}>
        <Question s={s} r={r} act={act} />
        {r.done && (
          <div className="verdict" ref={note}>
            <strong role="status">
              <Check size={17} />
              {score ? '正解！' : 'できました！'}
            </strong>
            {mode === 'reply' && <p lang="zh-HK">{s.note}</p>}
            {!score && <small>もう一度練習できるよう、復習に追加します。</small>}
            <button className="primary wide" onClick={() => act('next')}>
              {only || mode === 'bonus' ? '結果を見る' : labels[skills[r.at + 1]] + 'へ'}{' '}
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </section>
      {!only && (
        <p className="smallNote" lang="zh-HK">
          首次答啱計星。重試、用提示或揀「要復習」都可以繼續，完成後會分開排期重溫。
        </p>
      )}
    </div>
  )
}
export function Result({ s, result }) {
  const { profile: p, go, open, day } = useApp()
  const stamp = p.stamps[s.id],
    current = result?.run?.id === s.id ? result : null
  const review = current?.run.only
  const queue = due(p, day)
  const next = nextRoute(p, s)
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back onClick={() => go('map')} />
      </div>
      <section className="paper result">
        <span className="overline">
          {cities[s.city]} ・ {plain(s.location)}
        </span>
        <h1>{review ? '復習完了！' : current?.first ? 'スタンプ獲得！' : '駅をクリア！'}</h1>
        <Seal s={s} />
        <Stars n={stamp.stars} />
        {current && (
          <>
            <b className="gain">＋{current.gain} XP</b>
            <div className="grade">
              {(review ? [review] : skills).map((k, i) => (
                <span key={k} className={current.run.scores[i] ? 'good' : ''}>
                  {current.run.scores[i] ? <Check size={17} /> : <RotateCcw size={15} />}
                  {labels[k]}
                </span>
              ))}
            </div>
          </>
        )}
        <p className="smallNote" lang="zh-HK">
          星星保留最佳成績。{stamp.bonus ? '已收集當地小知識金星。' : '再答啱豆知識就可以攞金星。'}
        </p>
        {!review && s.station === 5 && (
          <div className="fact">
            🏆 {cities[s.city]} {s.level} ・ 全 5 駅クリア！
          </div>
        )}
        {review ? (
          <button className="primary wide" onClick={() => go('review')}>
            復習リストへ <ArrowRight size={17} />
          </button>
        ) : next ? (
          <button className="primary wide" onClick={() => open(next)}>
            次へ ・ {next.level} {plain(next.location)} <ArrowRight size={18} />
          </button>
        ) : (
          <button className="primary wide" onClick={() => go('passport')}>
            旅のパスポートへ
          </button>
        )}
        {queue.length > 0 && !review && (
          <button className="outline wide" onClick={() => go('review')}>
            <RotateCcw size={17} />
            復習する（{queue.length}）
          </button>
        )}
        <div className="row wrap">
          <button className="linkBtn" onClick={() => go('book/' + s.id)}>
            会話を読む
          </button>
          <button className="linkBtn" onClick={() => go('passport')}>
            スタンプ帳へ
          </button>
        </div>
      </section>
    </div>
  )
}
export function Reviews() {
  const { profile: p, go, day, update } = useApp()
  function openReview(id, k) {
    if (!p.drills[id + '.' + k]) update(updateRun(p, start(index[id], p.prefs.hard, k)))
    go('review/' + id + '/' + k)
  }
  const queue = due(p, day)
  const upcoming = Object.entries(p.reviews)
    .filter(([, v]) => v.due > day)
    .sort(([, a], [, b]) => a.due.localeCompare(b.due))
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back onClick={() => go('map')} />
      </div>
      <section className="paper reviewPage">
        <h1>
          今日の復習 <small>{queue.length} 件</small>
        </h1>
        <p className="desc" lang="zh-HK">
          每項獨立重溫。答啱後隔 1、3、7、14 日再練，答錯嘅項目留喺今日。
        </p>
        {!queue.length && (
          <div className="empty">
            <Shiba />
            <b>今日はここまで！</b>
            <p>
              {upcoming.length ? '次の復習　' + upcoming[0][1].due : '旅を始めると、ここに復習が並びます。'}
            </p>
            <button className="primary" onClick={() => go('map')}>
              旅のマップへ
            </button>
          </div>
        )}
        {queue.map(([id, k]) => (
          <button key={id + k} className="reviewItem" onClick={() => openReview(id, k)}>
            <Sticker n={index[id].icon} size={50} />
            <span>
              <b>{plain(index[id].location)}</b>
              <small>
                {index[id].level} ・ {index[id].title}
              </small>
            </span>
            <span className="reviewTag">{labels[k]}</span>
            <ChevronRight size={18} />
          </button>
        ))}
        {upcoming.length > 0 && (
          <details className="upcoming">
            <summary>これからの復習（{upcoming.length}）</summary>
            {upcoming.map(([key, v]) => {
              const [id, mode] = key.split('.')
              return (
                <p key={key}>
                  {v.due}　{plain(index[id].location)} ・ {labels[mode]}
                </p>
              )
            })}
          </details>
        )}
      </section>
    </div>
  )
}
