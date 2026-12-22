import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, Headphones, Play as Triangle, RefreshCcw, X } from 'lucide-react'
import { Bilingual, Play, SpeedButton, Star, stopSound, useStudy } from './ui'
import { kanaAudio, kanaRound, kanaSets, kanaStars, lookalikes } from './kana'
import { completeKana } from './study'

const scripts = [
  ['h', 'ひらがな', '平假名'],
  ['k', 'カタカナ', '片假名'],
]
const Stars = ({ n }) => (
  <span className="kanaStars" aria-label={'星' + n + 'つ'}>
    {[1, 2, 3].map((i) => (
      <i key={i} className={i > n ? 'dim' : ''}>
        <Star size={14} />
      </i>
    ))}
  </span>
)

function Quiz({ set, close }) {
  const { today, update } = useStudy()
  const [questions, deal] = useState(() => kanaRound(set))
  const [at, move] = useState(0)
  const [picked, pick] = useState(null)
  const [hits, count] = useState(0)
  const [result, finish] = useState(null)
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  const q = questions[at]
  function next(total) {
    stopSound()
    pick(null)
    if (at + 1 < questions.length) return move(at + 1)
    let xp = 0
    update((p) => {
      const saved = completeKana(p, today, set.id, total)
      xp = saved.xp - p.xp
      return saved
    })
    finish({ hits: total, stars: kanaStars(total), xp })
  }
  function choose(option) {
    if (picked) return
    const right = option.sound === q.right.sound
    const total = hits + (right ? 1 : 0)
    count(total)
    pick(option)
    if (right) timer.current = setTimeout(() => next(total), 750)
  }
  if (result)
    return (
      <section className="panel exercise center kanaResult">
        <h1>
          <Bilingual ja="おつかれさま！" zh="做得好！" />
        </h1>
        <Stars n={result.stars} />
        <p>
          正解 {result.hits} / {questions.length} ・ +{result.xp} XP
        </p>
        <button
          className="primary"
          onClick={() => {
            deal(kanaRound(set))
            move(0)
            count(0)
            finish(null)
          }}
        >
          <RefreshCcw size={18} />
          <Bilingual ja="もう一度" zh="再玩" />
        </button>
        <button className="link" onClick={close}>
          <Bilingual ja="かな表に戻る" zh="返去五十音表" />
        </button>
      </section>
    )
  return (
    <section className="panel exercise kanaQuiz">
      <div className="practiceTop">
        <button className="iconBtn" aria-label="閉じる" onClick={close}>
          <X />
        </button>
        <div className="track">
          <div style={{ width: (100 * (at + 1)) / questions.length + '%' }} />
        </div>
        <b>
          {at + 1} / {questions.length}
        </b>
        <SpeedButton />
      </div>
      <h3>
        {q.mode === 'hear' ? (
          <Bilingual ja="聞こえた文字はどれ？" zh="聽到邊個字？" />
        ) : (
          <Bilingual ja="この文字の読み方は？" zh="呢個字點讀？" />
        )}
      </h3>
      {q.mode === 'hear' ? (
        <div className="kanaAsk" key={at}>
          <Play id={kanaAudio(q.right.sound)} label="もう一度聞く" large playOnMount />
        </div>
      ) : (
        <p className="kanaAsk kanaBig" lang="ja">
          {q.right.kana}
        </p>
      )}
      <div className="kanaOptions">
        {q.options.map((o) => (
          <button
            key={o.sound}
            lang={q.mode === 'hear' ? 'ja' : 'en'}
            disabled={!!picked}
            className={!picked ? '' : o.sound === q.right.sound ? 'correct' : o === picked ? 'incorrect' : ''}
            onClick={() => choose(o)}
          >
            {q.mode === 'hear' ? o.kana : o.sound}
          </button>
        ))}
      </div>
      {picked && picked.sound !== q.right.sound && (
        <div className="coreVerdict again">
          <p lang="zh-HK">
            正確係「{q.right.kana}」，讀 {q.right.sound}。
            {lookalikes.find((x) => x.includes(q.right.kana) && x.includes(picked.kana))?.[2]}
          </p>
          <Play id={kanaAudio(q.right.sound)} label="聞く" />
          <button className="primary" onClick={() => next(hits)}>
            <Bilingual ja="次へ" zh="下一題" />
          </button>
        </div>
      )}
      {picked && picked.sound === q.right.sound && (
        <p className="kanaGood" role="status">
          <Check size={20} /> 正解！
        </p>
      )}
    </section>
  )
}

export function KanaPage() {
  const { p } = useStudy()
  const [script, show] = useState('h')
  const [set, open] = useState(null)
  const sets = kanaSets[script]
  if (set)
    return (
      <div className="kanaPage">
        <Quiz
          key={set.id}
          set={set}
          close={() => {
            stopSound()
            open(null)
          }}
        />
      </div>
    )
  return (
    <div className="kanaPage">
      <div className="row returnBar">
        <a className="link" href="#courses/step">
          <ChevronLeft size={16} />
          ステップコース
        </a>
        <SpeedButton />
      </div>
      <h1>
        <Bilingual ja="ひらがな・カタカナ" zh="撳字聽讀音，每行玩一個十題小測" />
      </h1>
      <div className="tabs">
        {scripts.map(([id, ja, zh]) => (
          <button key={id} className={script === id ? 'chosen' : ''} aria-pressed={script === id} onClick={() => show(id)}>
            {ja} <small lang="zh-HK">{zh}</small>
          </button>
        ))}
      </div>
      <div className="kanaRows">
        {sets.map((row) => (
          <section className="panel kanaRow" key={row.id}>
            <div className="row">
              <h2 lang="ja">{row.name}</h2>
              <Stars n={p.kana?.[row.id] || 0} />
              <button className="secondary" onClick={() => open(row)}>
                <Triangle size={14} fill="currentColor" />
                <Bilingual ja="テスト" zh="小測" />
              </button>
            </div>
            <div className={'kanaLetters ' + (row.letters[0].kana.length > 1 ? 'small' : '')}>
              {row.letters.map((l) => (
                <div key={l.kana}>
                  <b lang="ja">{l.kana}</b>
                  <small>{l.sound}</small>
                  <Play id={kanaAudio(l.sound)} className="cover" label={l.kana} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <section className="panel lookalikes">
        <h2>
          <Headphones size={20} />
          <Bilingual ja="まちがえやすい文字" zh="最易撈亂嘅字" />
        </h2>
        <ul>
          {lookalikes
            .filter(([a]) => (script === 'k') === /[ァ-ヶ]/.test(a))
            .map(([a, b, tip]) => (
              <li key={a + b}>
                <b lang="ja">
                  {a} ・ {b}
                </b>
                <span lang="zh-HK">{tip}</span>
              </li>
            ))}
        </ul>
      </section>
    </div>
  )
}
