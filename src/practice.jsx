import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  Check,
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
import { Art, Help, JP, Play, Save, Star, useStudy, stopSound } from './ui'
import { Rating, Message } from './branch'
import Recorder from './recorder'
import { people as cast } from './cases'
import { advance, caseAction, caseLink, caseReward, written } from './field'
import { SkillReview } from './review'
import { CasePlay, CaseResults } from './caseplay'
import { ReadingResults } from './reading'
import { endings } from './senpai'
import { lessons, turns } from './course'
import {
  drills,
  skillNames,
  dueSkills,
  startRound,
  finish,
  meetingReward,
  badges,
  recommended,
  reviewDeck,
} from './study'
const types = {
  listen: ['聞き取り', Headphones],
  ending: ['動詞の聞き分け', Headphones],
  reply: ['受け答え', MessagesSquare],
  speak: ['話す練習', AudioLines],
  flash: ['フレーズ復習', Layers],
}

function ListenBox({ t, reveal, ending, hard, assist }) {
  const [show, toggle] = useState(false)
  return (
    <div className="listenBox">
      <div className="listenButtons">
        <Play part="q" t={t} label="会話を聞く" large />
        <Play part="q" t={t} label="0.75×" slow />
      </div>
      {!reveal && !ending && !hard && (
        <button
          className="hint"
          onClick={() => {
            if (!show) assist()
            toggle(!show)
          }}
        >
          {show ? <EyeOff /> : <Eye />}
          {show ? '原文を隠す' : '原文を見る'}
        </button>
      )}
      {(reveal || show) && (
        <div className="jpLine">
          <JP text={t.prompt} />
          {!reveal && <Help text={t.meaning} />}
        </div>
      )}
    </div>
  )
}
function Partner({ t, hidden = false }) {
  return (
    <div className="partner">
      <Art id={t.speaker || (t.focus ? 'wasureta' : 'shiba')} />
      <div>
        <small>
          {t.role}
          {t.speaker && ' ・ ' + cast[t.speaker].label}
        </small>
        <div className="speech">
          {hidden ? (
            <b>相手の話をもう一度聞く</b>
          ) : (
            <div>
              <JP text={t.prompt} />
              <Help text={t.meaning} />
            </div>
          )}
          <Play t={t} part="q" />
        </div>
      </div>
    </div>
  )
}
function Answer({ t, note = true }) {
  return (
    <div className="answer">
      <div className="jpLine">
        <JP text={t.reply} />
      </div>

      <div className="audioGroup">
        <Play t={t} label="お手本を聞く" />
        <Play t={t} slow label="0.75×" />
      </div>
      {note && (
        <div className="note">
          <Lightbulb size={18} />
          {t.tip}
        </div>
      )}
      <Help text={note ? [t.zh, t.note] : t.zh} />
    </div>
  )
}
function Choices({ t, step, round, select, next, assist }) {
  const ending = step.mode === 'ending'
  const listening = step.mode === 'listen' || ending
  const opts = ending ? endings[t.id] : listening ? t.choices : [t.reply, ...t.alternatives]
  const chosen = round.selected
  const reveal = chosen !== null
  const correct = chosen === 0
  const feedback = useRef(null)
  useEffect(() => {
    if (reveal) feedback.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [reveal])
  return (
    <>
      {listening ? (
        <ListenBox t={t} reveal={reveal} ending={ending} hard={round.hard} assist={assist} />
      ) : (
        <Partner t={t} />
      )}
      <h3>
        {ending
          ? '社長はどの形を使いましたか？'
          : listening
            ? '話の内容と合うのはどれですか？'
            : 'どう答えますか？'}
      </h3>
      {!listening && (!round.hard || reveal) && <p className="intent">{t.intent}</p>}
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
            {correct ? '正解です！' : 'もう一歩！あとで復習しましょう。'}
          </b>
          {listening ? (
            <>
              <p>{ending ? endings[t.id][0] : t.choices[0]}</p>
              <div className="note">
                <Lightbulb size={19} />
                <div>
                  {t.focus && <b>{t.focus}　</b>}
                  {t.listenTip || t.tip}
                </div>
              </div>
              <Help text={t.listenTip ? [t.meaning] : [t.meaning, t.note]} />
            </>
          ) : (
            <>
              {!correct && t.feedback?.[chosen - 1] && <p className="coaching">{t.feedback[chosen - 1]}</p>}
              <Answer t={t} />
            </>
          )}
          <button className="primary" onClick={() => next(correct)}>
            {round.at === round.steps.length - 1 ? '結果を見る' : '次へ'}
          </button>
        </div>
      )}
    </>
  )
}
function SpeakOrFlip({ t, flip, next, quick, hard, assist }) {
  const [show, set] = useState(!flip && !quick && !hard)
  return (
    <>
      <Partner t={t} hidden={hard} />
      <h3>{flip ? 'どう言いますか？' : '自分の言葉で答えましょう'}</h3>
      {!show && <p className="intent">{t.intent}</p>}
      {show && <Answer t={t} note={flip} />}
      {!hard && (
        <button
          className={'hint ' + (!show ? 'reveal' : '')}
          onClick={() => {
            if (!show && quick && !flip) assist()
            set(!show)
          }}
        >
          {show ? <EyeOff /> : flip ? <Repeat2 /> : <Eye />}
          {show ? 'お手本を隠す' : flip ? 'カードをめくる' : 'お手本を見る'}
        </button>
      )}
      {!flip && <Recorder />}
      {(!flip || show) && (
        <div className="rate">
          <small>{flip ? '思い出せましたか？' : '声に出してから自己評価しましょう。'}</small>
          <div>
            <button className="secondary" onClick={() => next(false)}>
              <RotateCcw size={18} />
              もう一度練習
            </button>
            <button className="primary" onClick={() => next(true)}>
              <Check size={19} />
              {flip ? '覚えた' : '言えた'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
function MeetingProgress({ lesson, t, hard }) {
  const pos = lesson.turns.indexOf(t)
  return (
    <>
      <div className="phases">
        {['要望を確認', '案を調整', '担当と期限'].map((text, i) => (
          <span key={text} className={i === pos ? 'active' : ''}>
            {i + 1} {text}
          </span>
        ))}
      </div>
      {pos > 0 && (
        <details className="earlier">
          <summary>これまでの発言を確認</summary>
          {lesson.turns.slice(0, pos).map((line) => (
            <div key={line.id}>
              <Play part="q" t={line} />
              <div>
                <b>{line.role}</b>
                {!hard && (
                  <p>
                    <JP text={line.prompt} kana={false} />
                  </p>
                )}
              </div>
            </div>
          ))}
        </details>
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
  const [label, Icon] = types[step.mode] || []
  function assist() {
    if (!r.assist && (step.mode === 'listen' || r.kind === 'speak'))
      update({ ...p, record: caseAction(r, 'assist') })
  }
  function next(ok) {
    stopSound()
    const a = advance(r, ok)
    if (a.at === a.steps.length) {
      const done = finish(p, a, today)
      const before = badges(p, today)
      const awards = badges(done, today).filter((b, i) => b[3] >= b[4] && before[i][3] < b[4])
      update(done)
      onResult({
        round: a,
        awards,
        reward: caseReward(p, a, today) || meetingReward(p, a, today),
        xp: done.xp - p.xp,
      })
    } else update({ ...p, record: a })
    window.scrollTo(0, 0)
  }
  if (l.arc && (r.lesson || written(r.kind) || r.kind === 'reply' || r.kind === 'order'))
    return <CasePlay l={l} t={t} step={step} next={next} onExit={onExit} />
  return (
    <main className="practice">
      <div className="practiceTop">
        <button className="iconBtn" aria-label="保存して戻る" title="保存して戻る" onClick={onExit}>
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
            {r.hard && '実戦 ・ '}
            {label}
            <span className={'level ' + l.level}>{l.level}</span>
          </div>
          <Save t={t} />
        </div>
        <h1>{l.title}</h1>
        <p className="scene">{l.scene}</p>
        {l.meeting && r.lesson && <MeetingProgress lesson={l} t={t} hard={r.hard} />}
        {(t.focus || t.speaker) && ['listen', 'ending'].includes(step.mode) && (
          <div className="seniorTip">
            <Art id={t.speaker || 'wasureta'} />
            {t.role} {t.speaker ? ' · ' + cast[t.speaker].label : r.kind !== 'grammar' && ' · ' + t.focus}
          </div>
        )}
        {r.assist && <small>ヒントを見たので、この項目は今日の復習に残ります。</small>}
        {['listen', 'reply', 'ending'].includes(step.mode) ? (
          <Choices
            t={t}
            step={step}
            round={r}
            assist={assist}
            select={(selected) => update({ ...p, record: { ...r, selected } })}
            next={next}
          />
        ) : (
          <SpeakOrFlip
            t={t}
            flip={step.mode === 'flash'}
            quick={r.kind !== 'lesson' || l.meeting}
            assist={assist}
            hard={r.hard}
            next={next}
          />
        )}
        <div className="sceneHelp">
          <Help text={l.sceneZh} />
          <small>場面の説明</small>
        </div>
      </section>
    </main>
  )
}
export function Results({ result }) {
  const { p, today, start, go } = useStudy()
  const { round: r, awards, reward, xp } = result
  const current = lessons[r.lesson - 1]
  if (written(r.kind)) return <ReadingResults result={result} />
  if (current?.arc) return <CaseResults l={current} result={result} />
  const misses = [...new Set(r.steps.filter((_, i) => !r.answers[i]).map((s) => s.id))]
  const practiced = [...new Set(r.steps.map((s) => turns.find((t) => t.id === s.id)))]
  const pending = practiced.filter((t) => dueSkills(p, t, today).length)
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
    else if (r.lesson && next.arc && next.level === 'N4' && !p.done.includes(next.number)) go(caseLink(next))
    else if (r.lesson) start({ ...startRound('lesson', next.turns, next.number), classroom: r.classroom })
    else if (['reply', 'order', 'ending'].includes(r.kind)) start(startRound(r.kind, practiced))
    else start(startRound(r.kind, reviewDeck(p, today, r.kind)))
  }
  return (
    <main className="practice">
      <section className="panel results center">
        <Art id={reward?.gold ? 'medal' : awards[0]?.[0] || 'star'} className="reward" />
        <h1>お疲れさま！</h1>
        <p>
          {r.lesson
            ? lessons[r.lesson - 1].title
            : r.kind === 'grammar'
              ? '三兄弟の聞き分け'
              : drills.find((d) => d.id === r.kind)?.title || skillNames[r.kind]}{' '}
          · クリア
        </p>
        {r.lesson && <Play className="whole" sequence={lessons[r.lesson - 1].turns} label="通して聞く" />}
        <div className="gain">
          <Star size={28} /> +{xp} XP
        </div>
        {reward && (
          <div className="earned">
            <Rating n={reward.stars} />
            {reward.starXP > 0 && <p>新しい星 +{reward.starXP} XP</p>}
            {reward.daily && <p>日替わりボーナス +15 XP</p>}
            {reward.gold && <p>実戦の金メダル +10 XP</p>}
            {reward.stars === 1 && <p>選択問題で6問中5問正解すると、役員から伝言が届きます。</p>}
            {reward.stars === 2 && <p>全問正解し、3回とも「言えた」で星3つ！</p>}
            {reward.stamp && (
              <>
                <h3>スタンプを獲得！</h3>
                <Message number={r.lesson} />
              </>
            )}
          </div>
        )}
        {awards.map((a) => (
          <h3 key={a[1]}>「{a[1]}」獲得！</h3>
        ))}
        {quiz.length > 0 && (
          <p>
            正解 {quiz.filter(Boolean).length} / {quiz.length} 問
          </p>
        )}
        <p>
          {misses.length
            ? 'フレーズ帳に復習したい会話が ' + misses.length + ' 件あります。'
            : pending.length
              ? 'この会話には、今日の復習が残っています。'
              : 'また明日、復習しましょう！'}
        </p>
        <SkillReview items={pending} />
        {pending.length > 0 && (
          <a className="link" href="#library/due">
            要復習の一覧へ
          </a>
        )}
        {current?.holding && (
          <button className="primary" onClick={() => go('courses/holding')}>
            役員会議に戻る
          </button>
        )}
        {reward && (
          <button className="link" onClick={() => go('courses/bridge/' + current.number)}>
            二人の意見をまとめて話す
          </button>
        )}
        {reward && (
          <button
            className="link"
            onClick={() =>
              start(startRound('lesson', current.turns, current.number, r.hard || reward.stars === 3))
            }
          >
            {!r.hard && reward.stars === 3 ? '実戦で挑戦' : 'もう一度挑戦'}
          </button>
        )}
        <button className={current?.holding ? 'link' : 'primary'} onClick={more}>
          {misses.length
            ? '苦手な会話を復習'
            : !next
              ? '先輩の特訓に戻る'
              : r.lesson
                ? '次のレッスン'
                : 'もう一セット'}
        </button>
        {(r.kind === 'grammar' || (r.classroom && next)) && (
          <button className="link" onClick={() => go('courses/senpai')}>
            先輩の特訓に戻る
          </button>
        )}
        <button className="link" onClick={() => go('home')}>
          ホームへ
        </button>
      </section>
    </main>
  )
}
