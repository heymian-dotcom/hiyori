import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  Check,
  Mic,
  Square,
  Eye,
  EyeOff,
  Lightbulb,
  CheckCircle2,
  RotateCcw,
  Repeat2,
  Headphones,
  MessagesSquare,
  AudioLines,
  Layers,
  CircleX,
} from 'lucide-react'
import { Art, JP, Play, Save, Star, useStudy, stopSound } from './ui'
import { endings } from './senpai'
import { lessons, turns } from './course'
import { drills, startRound, finish, badges, recommended, reviewDeck } from './study'
const types = {
  listen: ['聽力理解', Headphones],
  ending: ['聽清動詞變化', Headphones],
  reply: ['情境對話', MessagesSquare],
  speak: ['開口練習', AudioLines],
  flash: ['句型速記', Layers],
}

function Recorder() {
  const [state, set] = useState('idle')
  const [clip, setClip] = useState(null)
  const [time, tick] = useState(0)
  const [error, warn] = useState('')
  const recorder = useRef(null)
  const alive = useRef(true)
  const interval = useRef(null)
  function stop() {
    clearInterval(interval.current)
    const r = recorder.current
    if (r?.state === 'recording') r.stop()
    r?.stream.getTracks().forEach((t) => t.stop())
  }
  useEffect(
    () => () => {
      alive.current = false
      stop()
    },
    [],
  )
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip)
    },
    [clip],
  )
  async function begin() {
    stopSound()
    set('pending')
    warn('')
    let stream
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('unsupp')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const r = (recorder.current = new MediaRecorder(stream))
      const data = []
      r.ondataavailable = (e) => {
        if (e.data.size) data.push(e.data)
      }
      r.onstop = () => {
        clearInterval(interval.current)
        stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) return
        set('idle')
        if (data.length) setClip(URL.createObjectURL(new Blob(data, { type: r.mimeType })))
        else warn('未收到錄音，請再試一次或者直接跟讀。')
      }
      setClip(null)
      r.start()
      set('recording')
      tick(0)
      let count = 0
      interval.current = setInterval(() => {
        tick(++count)
        if (count >= 30) stop()
      }, 1000)
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      if (alive.current) {
        set('idle')
        warn('暫時用唔到咪高峰。可以喺瀏覽器允許錄音，或者直接跟讀，再自己評估。')
      }
    }
  }
  return (
    <div className="recorder">
      <div className="recControls">
        {clip && <Play src={clip} label="聽返錄音" />}
        {state === 'recording' ? (
          <button className="mic recording" onClick={stop}>
            <Square fill="currentColor" size={16} />
            停止錄音 · {time}s
          </button>
        ) : (
          <button className="mic" disabled={state === 'pending'} onClick={begin}>
            <Mic size={20} />
            {state === 'pending' ? '等待咪高峰權限…' : clip ? '重新錄音' : '開始錄音'}
          </button>
        )}
      </div>
      <small>
        {error ||
          (clip
            ? '重聽錄音，對比示範嘅停頓同語調。'
            : state === 'recording'
              ? '錄音上限 30 秒'
              : '可以直接跟讀，或者錄低再比較。錄音唔會上載。')}
      </small>
    </div>
  )
}
function ListenBox({ t, reveal, ending }) {
  const [show, toggle] = useState(false)
  return (
    <div className="listenBox">
      <div className="listenButtons">
        <Play part="q" t={t} label="播放對話" large />
        <Play part="q" t={t} label="0.75× 慢速" slow />
      </div>
      {!reveal && !ending && (
        <button className="hint" onClick={() => toggle(!show)}>
          {show ? <EyeOff /> : <Eye />}
          {show ? '收起原文' : '顯示原文'}
        </button>
      )}
      {(reveal || show) && (
        <div className="jpLine">
          <JP text={t.prompt} />
        </div>
      )}
    </div>
  )
}
function Partner({ t }) {
  return (
    <div className="partner">
      <Art id={t.focus ? 'senpai' : 'shiba'} />
      <div>
        <small>{t.role}</small>
        <div className="speech">
          <div>
            <JP text={t.prompt} />
            <p>{t.meaning}</p>
          </div>
          <Play t={t} part="q" />
        </div>
      </div>
    </div>
  )
}
function Answer({ t, note = true }) {
  const { user } = useStudy()
  return (
    <div className="answer">
      <div className="jpLine">
        <JP text={t.reply} />
      </div>
      <p>{t.zh.replace('{name}', user)}</p>
      <div className="audioGroup">
        <Play t={t} label="聽示範" />
        <Play t={t} slow label="0.75×" />
      </div>
      {note && (
        <div className="note">
          <Lightbulb size={18} />
          {t.note}
        </div>
      )}
    </div>
  )
}
function Choices({ t, step, round, select, next }) {
  const { user } = useStudy()
  const ending = step.mode === 'ending'
  const listening = step.mode === 'listen' || ending
  const opts = ending ? endings[t.id] : listening ? [t.meaning, ...t.wrong] : [t.reply, ...t.alternatives]
  const chosen = round.selected
  const reveal = chosen !== null
  const correct = chosen === 0
  const feedback = useRef(null)
  useEffect(() => {
    if (reveal) feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [reveal])
  return (
    <>
      {listening ? <ListenBox t={t} reveal={reveal} ending={ending} /> : <Partner t={t} />}
      <h3>
        {ending
          ? '前輩啱啱用咗邊個講法？'
          : listening
            ? '聽吓對方講咩，揀出正確意思。'
            : '你會點樣用日文回應？'}
      </h3>
      {!listening && <p className="intent">{t.zh.replace('{name}', user)}</p>}
      <div className="choices">
        {step.order.map((id, i) => (
          <button
            key={i}
            disabled={reveal}
            className={reveal ? (id === 0 ? 'right' : id === chosen ? 'wrong' : '') : ''}
            onClick={() => select(id)}
          >
            <b>{'ABC'[i]}</b>
            <span>{listening && !ending ? opts[id] : <JP text={opts[id]} kana={false} />}</span>
            {reveal && (id === 0 ? <CheckCircle2 size={22} /> : id === chosen ? <CircleX size={22} /> : null)}
          </button>
        ))}
      </div>
      {reveal && (
        <div className="feedback" ref={feedback}>
          <b className={correct ? 'good' : 'retry'}>
            {correct ? '正解！答啱喇！' : '再睇一次，已加入待溫習。'}
          </b>
          {listening ? (
            <>
              <p>{t.meaning}</p>
              {t.focus && (
                <div className="note">
                  <Lightbulb size={19} />
                  <div>
                    <b>{t.focus}　</b>
                    {t.note}
                  </div>
                </div>
              )}
            </>
          ) : (
            <Answer t={t} />
          )}
          <button className="primary" onClick={() => next(correct)}>
            {round.at === round.steps.length - 1 ? '完成練習' : '繼續'}
          </button>
        </div>
      )}
    </>
  )
}
function SpeakOrFlip({ t, flip, next, quick }) {
  const [show, set] = useState(!flip && !quick)
  const { user } = useStudy()
  return (
    <>
      <Partner t={t} />
      <h3>{flip ? '記唔記得呢句點講？' : '輪到你開口喇！'}</h3>
      {!show && <p className="intent">{t.zh.replace('{name}', user)}</p>}
      {show && <Answer t={t} note={flip} />}
      <button className={'hint ' + (!show ? 'reveal' : '')} onClick={() => set(!show)}>
        {show ? <EyeOff /> : flip ? <Repeat2 /> : <Eye />}
        {show ? '收起示範' : flip ? '翻卡睇答案' : '顯示日文示範'}
      </button>
      {!flip && <Recorder />}
      {(!flip || show) && (
        <div className="rate">
          <small>{flip ? '你記得呢句嗎？' : '講完之後，幫自己評一評。'}</small>
          <div>
            <button className="secondary" onClick={() => next(false)}>
              <RotateCcw size={18} />
              想再練
            </button>
            <button className="primary" onClick={() => next(true)}>
              <Check size={19} />
              {flip ? '記得喇' : '講到喇'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
export function Practice({ onExit, onResult }) {
  const { p, today, update } = useStudy()
  const r = p.record
  const step = r.steps[r.at]
  const t = turns.find((t) => t.id === step.id)
  const l = lessons[t.number - 1]
  const [label, Icon] = types[step.mode]
  function next(ok) {
    stopSound()
    const a = { ...r, at: r.at + 1, answers: [...r.answers, ok], selected: null }
    if (a.at === a.steps.length) {
      const done = finish(p, a, today)
      const before = badges(p, today)
      const awards = badges(done, today).filter((b, i) => b[3] >= b[4] && before[i][3] < b[4])
      update(done)
      onResult({ round: a, awards, xp: done.xp - p.xp })
    } else update({ ...p, record: a })
    window.scrollTo(0, 0)
  }
  return (
    <main className="practice">
      <div className="practiceTop">
        <button className="iconBtn" aria-label="儲存進度並離開" title="儲存進度並離開" onClick={onExit}>
          <X />
        </button>
        <div className="track">
          <div style={{ width: (100 * (r.at + 1)) / r.steps.length + '%' }} />
        </div>
        <b>
          {r.at + 1} / {r.steps.length}
        </b>
      </div>
      <section className="panel exercise" key={r.at}>
        <div className="row">
          <div className="mode">
            <Icon size={18} />
            {label}
            <span className={'level ' + l.level}>{l.level}</span>
          </div>
          <Save t={t} />
        </div>
        <h1>{l.title}</h1>
        <p className="scene">{l.scene}</p>
        {t.focus && ['listen', 'ending'].includes(step.mode) && (
          <div className="seniorTip">
            <Art id="senpai" />
            {t.role} {r.kind !== 'grammar' && ' · ' + t.focus}
          </div>
        )}
        {['listen', 'reply', 'ending'].includes(step.mode) ? (
          <Choices
            t={t}
            step={step}
            round={r}
            select={(selected) => update({ ...p, record: { ...r, selected } })}
            next={next}
          />
        ) : (
          <SpeakOrFlip t={t} flip={step.mode === 'flash'} quick={r.kind !== 'lesson'} next={next} />
        )}
      </section>
    </main>
  )
}
export function Results({ result, onExit }) {
  const { p, today, start, go } = useStudy()
  const { round: r, awards, xp } = result
  const misses = [...new Set(r.steps.filter((_, i) => !r.answers[i]).map((s) => s.id))]
  const quiz = r.steps.flatMap((s, i) =>
    ['listen', 'reply', 'ending'].includes(s.mode) ? [r.answers[i]] : [],
  )
  const series = lessons.filter((l) => l.focus)
  const next = r.classroom
    ? series.find((l) => l.number > r.lesson && !p.done.includes(l.number)) ||
      series.find((l) => !p.done.includes(l.number))
    : recommended(p, today)
  function more() {
    if (misses.length)
      start(
        startRound(
          'flash',
          misses.map((id) => turns.find((t) => t.id === id)),
        ),
      )
    else if (r.classroom && !next) go('courses/senpai')
    else if (r.lesson) start({ ...startRound('lesson', next.turns, next.number), classroom: r.classroom })
    else start(startRound(r.kind, reviewDeck(p, today, r.kind)))
  }
  return (
    <main className="practice">
      <section className="panel results center">
        <Art id={awards[0]?.[0] || 'star'} className="reward" />
        <h1>お疲れさま！</h1>
        <p>
          {r.lesson
            ? lessons[r.lesson - 1].title
            : r.kind === 'grammar'
              ? '三兄弟聽力賽'
              : drills.find((d) => d.id === r.kind).title}{' '}
          · 練習完成
        </p>
        {r.lesson && <Play className="whole" sequence={lessons[r.lesson - 1].turns} label="重聽完整對話" />}
        <div className="gain">
          <Star size={28} /> +{xp} XP
        </div>
        {awards.map((a) => (
          <h3 key={a[1]}>解鎖徽章「{a[1]}」</h3>
        ))}
        {quiz.length > 0 && (
          <p>
            選擇題答啱 {quiz.filter(Boolean).length} / {quiz.length} 題
          </p>
        )}
        <p>
          {misses.length
            ? '有 ' + misses.length + ' 段對話可以去「我的句庫」再練習。'
            : '記得聽日返嚟重溫，繼續挑戰！'}
        </p>
        <button className="primary" onClick={more}>
          {misses.length ? '重溫未熟句型' : !next ? '返回前輩特訓' : r.lesson ? '下一課' : '再練一組'}
        </button>
        {(r.kind === 'grammar' || (r.classroom && next)) && (
          <button className="link" onClick={() => go('courses/senpai')}>
            返回前輩特訓
          </button>
        )}
        <button className="link" onClick={() => go('home')}>
          返回學習首頁
        </button>
      </section>
    </main>
  )
}
