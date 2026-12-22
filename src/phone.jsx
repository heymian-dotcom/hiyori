import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Mic,
  Phone,
  PhoneCall,
  RefreshCcw,
} from 'lucide-react'
import { calls, callTurn, completeCall, callEnd } from './calls'
import { arcs, people } from './cases'
import { Art, Help, JP, Modal, Play, SpeedButton, useStudy, stopSound } from './ui'
import Recorder from './recorder'
import { Coach } from 'virtual:hiyori-coach'

export function ContactList() {
  const { p, today } = useStudy()
  const completed = Object.values(p.calls || {}).filter((c) => c.day === today).length
  return (
    <div className="phoneBook">
      <div className="row">
        <h2>
          <PhoneCall size={23} />
          電話ロールプレイ
        </h2>
        <small>今日 {completed} / 5</small>
      </div>
      <p>
        3回のやり取りに挑戦。まず自分の言葉で答え、お手本と比べて自己評価します。振り返りに合わせて、次の質問が変わります。
      </p>
      <Help text="每通電話有三個回合。先聽對方講，再自己開口，對照示範後自評。下一句會跟住自評結果改變。唔會分析你嘅錄音，亦唔會真係打電話。每位角色每日首次完成可以攞 10 XP。" />
      <div className="contactGrid">
        {Object.entries(calls).map(([key, c]) => {
          const status = p.calls?.[key]
          const resume = p.callProgress?.[key]?.length
          return (
            <a className={'panel contact world-' + c.arc} href={'#call/' + key} key={key}>
              <div className="identity">
                <Art id={c.speaker} />
                <div>
                  <small>
                    {arcs[c.arc].badge} ・ {people[key].name}
                  </small>
                  <h3>{c.title}</h3>
                </div>
              </div>
              <p>{c.intro}</p>
              <div className="row">
                <span>
                  <Phone size={17} />
                  {resume ? '続きから · ' + (resume + 1) + '/3' : '電話に出る'}
                </span>
                <small>
                  {status?.day === today ? '本日クリア' : '+10 XP'}
                  {status && ' ・ 最高 ' + status.best + '/3'}
                </small>
              </div>
            </a>
          )
        })}
      </div>
      <p className="selfNote">
        録音は任意です。実際の通話や自動採点は行いません。1人につき1日1回、完了時に10 XPを獲得できます。
      </p>
    </div>
  )
}

export function CallLink({ arc }) {
  const { p, today } = useStudy()
  const key = Object.keys(calls)
    .filter((k) => calls[k].arc === arc)
    .sort(
      (a, b) =>
        (p.callProgress?.[b]?.length || 0) - (p.callProgress?.[a]?.length || 0) ||
        Number(p.calls?.[a]?.day === today) - Number(p.calls?.[b]?.day === today),
    )[0]
  const person = people[key]
  return (
    <div className="phoneLink panel">
      <a href={'#call/' + key}>
        <Art id={key} />
        <div>
          <small>
            <PhoneCall size={16} />
            電話ロールプレイ
          </small>
          <b>{person.name}からの電話</b>
          <span>{calls[key].title}</span>
        </div>
        <ChevronRight size={18} />
      </a>
      <a href="#cases/phone" className="link">
        5人の電話に挑戦 <ArrowRight size={16} />
      </a>
    </div>
  )
}

function CallStep({ t, reply }) {
  const [transcript, setTranscript] = useState(false)
  const [played, setPlayed] = useState(false)
  const [model, setModel] = useState(false)
  const ref = useRef()
  useEffect(() => {
    if (model) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [model])
  return (
    <div className="liveCall">
      <div className="fieldAudio">
        <Play label="相手の声を聞く" part="q" t={t} onStart={() => setPlayed(true)} />
        <Play slow part="q" t={t} onStart={() => setPlayed(true)} />
        <button
          className="transcript"
          aria-expanded={transcript}
          onClick={() => {
            setTranscript(!transcript)
            setPlayed(true)
          }}
        >
          {transcript ? <EyeOff size={16} /> : <Eye size={16} />}字幕
        </button>
      </div>
      {transcript && (
        <div className="promptText">
          <JP text={t.prompt} />
          <Help text={t.meaning} />
        </div>
      )}
      <div className="callSay">
        <h3>
          <Mic size={18} />
          あなたの番です
        </h3>
        <Recorder />
      </div>
      {played && <Coach key={t.id} id={t.id} goals={[t.check]} onRetry={() => setModel(false)} />}
      {!model ? (
        <button
          className="secondary revealModel"
          disabled={!played}
          onClick={() => {
            stopSound()
            setModel(true)
          }}
        >
          答えてからお手本を見る
        </button>
      ) : (
        <div ref={ref} className="compareCall">
          <div className="modelLine">
            <div className="row">
              <b>返事の例</b>
              <div className="fieldAudio">
                <Play t={t} label="聞く" />
                <Play t={t} slow />
              </div>
            </div>
            <div>
              <JP text={t.reply} />
            </div>
            <Help text={t.zh} />
          </div>
          <div className="callCheck">
            <small>自己評価 ・ 意味が伝わればOK</small>
            <p>{t.check}</p>
          </div>
          <div className="selfChoice">
            <button className="secondary" onClick={() => reply(false)}>
              難しかった
            </button>
            <button className="primary" onClick={() => reply(true)}>
              <Check size={19} />
              言えた
            </button>
          </div>
          <p className="selfNote">自己評価に応じて会話が変わります。</p>
        </div>
      )}
    </div>
  )
}

function CallReport({ who, c, result, repeat }) {
  const { answers, xp } = result
  const side = callEnd(answers)
  const successes = answers.filter(Boolean).length
  const [line, zh] = c.ends[side]
  const next = Object.keys(calls)[(Object.keys(calls).indexOf(who) + 1) % Object.keys(calls).length]
  return (
    <div className="callReport">
      <h2>{side === 0 ? '伝わりました！' : 'お疲れさま！'}</h2>
      <div className="closingLine">
        <div className="row">
          <b>{people[who].name}</b>
          <Play id={'phone-' + who + '-end' + side} label="最後の一言" />
        </div>
        <JP text={line} />
        <Help text={zh} />
      </div>
      <div className="tally">
        <div>
          言えた<b>{successes} / 3</b>
        </div>
        <div>
          要復習<b>{3 - successes}</b>
        </div>
        <div>
          獲得 XP<b>+{xp}</b>
        </div>
      </div>
      {!xp && <p className="selfNote">この電話の本日のボーナスは獲得済みです。</p>}
      <h3>やり取りの振り返り</h3>
      {answers.map((ok, i) => {
        const t = callTurn(who, answers.slice(0, i))
        return (
          <details key={t.id} className="callReview">
            <summary>
              {i + 1} ・ {ok ? '言えた' : '要復習'}　{t.check}
            </summary>
            <div className="speech">
              <Play part="q" t={t} />
              <div>
                <JP text={t.prompt} />
              </div>
            </div>
            <div className="speech">
              <Play t={t} />
              <div>
                <JP text={t.reply} />
              </div>
            </div>
            <Help text={[t.meaning, t.zh]} />
          </details>
        )
      })}
      <div className="gradeActions">
        <a className="primary" href={'#call/' + next}>
          {people[next].name}と話す <ChevronRight size={18} />
        </a>
        <button className="secondary" onClick={repeat}>
          <RefreshCcw size={17} />
          もう一度
        </button>
        <a href={'#cases/' + c.arc} className="link">
          {arcs[c.arc].badge}に戻る <ChevronRight size={17} />
        </a>
      </div>
    </div>
  )
}

export function PhoneSession({ who }) {
  const { p, today, update } = useStudy()
  const c = calls[who]
  const previous = p.callProgress?.[who] || []
  const [result, setResult] = useState(null)
  const [show, setShow] = useState(false)
  const t = callTurn(who, previous)
  function respond(spoke) {
    stopSound()
    const answers = [...previous, spoke]
    const callProgress = { ...p.callProgress }
    if (answers.length === 3) {
      delete callProgress[who]
      const next = completeCall({ ...p, callProgress }, who, answers, today)
      setResult({ answers, xp: next.xp - p.xp })
      update(next)
    } else {
      callProgress[who] = answers
      update({ ...p, callProgress })
    }
    window.scrollTo(0, 0)
  }
  return (
    <main className={'practice callSession world-' + c.arc}>
      <div className="row callTop">
        <a href="#cases/phone">
          <ChevronLeft size={18} />
          電話一覧
        </a>
        <SpeedButton />
        {!result && (
          <button
            className="docButton"
            onClick={() => {
              stopSound()
              setShow(true)
            }}
          >
            <FileText size={17} />
            状況メモ
          </button>
        )}
      </div>
      <section className="panel phoneBody">
        <div className="phoneScene">
          <Art id={c.arc} className="caseView" />
          <div>
            <span>
              <Phone size={15} />
              {result ? '通話終了' : '電話練習　' + (previous.length + 1) + ' / 3'}
            </span>
            <h1>{people[who].name}</h1>
            <p>{c.title}</p>
          </div>
          <Art id={who} className="caller" />
        </div>
        {result ? (
          <CallReport
            {...{ who, c, result }}
            repeat={() => {
              stopSound()
              setResult(null)
              window.scrollTo(0, 0)
            }}
          />
        ) : (
          <>
            {!previous.length && (
              <div className="firstBrief">
                <p>{c.brief}</p>
                <Help text={c.zh} />
              </div>
            )}
            <CallStep key={t.id} t={t} reply={respond} />
          </>
        )}
      </section>
      {!result && (
        <p className="selfNote">
          発話は自己評価です。
          {p.calls?.[who]?.day === today ? '本日のボーナス獲得済み' : '今日の初回クリア +10 XP'}
        </p>
      )}
      {show && (
        <Modal title="状況メモ" close={() => setShow(false)}>
          <div className="firstBrief">
            <h3>{c.title}</h3>
            <p>{c.brief}</p>
            <Help text={c.zh} />
          </div>
          <p>
            相手の声を聞き、自分の言葉で返事をしましょう。録音は任意です。お手本と比べて自己評価すると、次の質問が変わります。
          </p>
          <button className="secondary closeDoc" onClick={() => setShow(false)}>
            戻る
          </button>
        </Modal>
      )}
    </main>
  )
}
