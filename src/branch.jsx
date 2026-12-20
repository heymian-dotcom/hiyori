import React, { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Lock,
  MessagesSquare,
  Users,
  Award,
  Play as Triangle,
  BriefcaseBusiness,
  BadgeCheck,
} from 'lucide-react'
import { WorldLink } from './world'
import Recorder from './recorder'
import { Coach } from 'virtual:hiyori-coach'
import { cast, followUps, proposals } from './holding'
import { lessons } from './course'
import { dailyCase, meetings, completeProposal, pad, startRound } from './study'
import { useStudy, Art, Star, Play, Help, Modal, JP, stopSound } from './ui'

function Trio() {
  return (
    <div className="trio" aria-hidden="true">
      {['one', 'president', 'two'].map((id) => (
        <Art key={id} id={id} />
      ))}
    </div>
  )
}
export function HoldingLink() {
  const { p, today } = useStudy()
  return (
    <a className="holdingLink" href="#courses/holding">
      <Trio />
      <div>
        <h2>地域統括の役員会議</h2>
        <span>{p.dailyCases?.includes(today) ? '本日のボーナス獲得！' : '日替わり会議 +15 XP'} ・ 雑談</span>
      </div>
      <ChevronRight size={21} />
    </a>
  )
}

export function Rating({ n }) {
  return (
    <span className="rating" aria-label={'星' + n + 'つ'}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i > n ? 'dim' : ''}>
          <Star size={18} />
        </span>
      ))}
    </span>
  )
}
export function Message({ number }) {
  const [id, , line, zh] = followUps[number]
  return (
    <div className="letter">
      <div>
        <Art id={id} />
        <b>{cast[id].name}からの伝言</b>
      </div>
      <p lang="ja">{line}</p>
      <Play id={'thanks' + number} label="伝言を聞く" />
      <Help text={zh} />
    </div>
  )
}
export function Stamps() {
  const { p } = useStudy()
  const [open, set] = useState(null)
  const count = meetings.filter((l) => p.marks?.[l.number] >= 2).length
  return (
    <section className="stamps">
      <h2>
        会議スタンプ <small>{count} / 6</small>
      </h2>
      <p>星を2つ集めた会議には、役員からの音声メッセージが届きます。</p>
      <div className="stampList panel">
        {meetings.map(({ number, title }, i) => {
          const [id, name] = followUps[number]
          const unlocked = p.marks?.[number] >= 2
          return (
            <button
              key={number}
              disabled={!unlocked}
              onClick={() => set(number)}
              aria-label={title + (unlocked ? 'の伝言' : ' 未獲得')}
            >
              <span className="seal">
                {unlocked ? <Art id={id} /> : <Lock size={23} />}
                <span>{name}</span>
              </span>
              <small>会議 {pad(i + 1)}</small>
            </button>
          )
        })}
      </div>
      {open && (
        <Modal title={lessons[open - 1].title} close={() => set(null)}>
          <Message number={open} />
        </Modal>
      )}
    </section>
  )
}
function Profiles() {
  const { p, start } = useStudy()
  return (
    <section className="people">
      <h2>役員と雑談してみよう</h2>
      <p>
        「1号」「2号」は物語の中だけの呼び名です。本人には「神田社長」「森さん」「秋山取締役」と呼びかけましょう。
      </p>
      <Help text="「1號」「2號」係故事入面嘅代號。當面用職銜或者姓氏，例如「社長」「秋山取締役」「森さん」。每人有兩段閒聊可以練。" />
      <div className="profiles">
        {Object.entries(cast).map(([id, c]) => (
          <article className={'panel dossier ' + id} key={id}>
            <div>
              <Art id={id} />
              <section>
                <small>
                  {c.label} · {c.origin}
                </small>
                <h3>{c.name}</h3>
                <p>{c.role}</p>
              </section>
            </div>
            <p>{c.profile}</p>
            <p className="habit">{c.habit}</p>
            <Help text={c.zh} />
            <div className="talkButtons">
              {lessons
                .filter((l) => l.holding && !l.meeting && l.turns[0].speaker === id)
                .map((l) => (
                  <button key={l.number} onClick={() => start(startRound('lesson', l.turns, l.number))}>
                    <span className={'level ' + l.level}>{l.level}</span>
                    {l.title}
                    {p.done.includes(l.number) ? (
                      <Check color="#278568" size={19} />
                    ) : (
                      <ChevronRight size={19} />
                    )}
                  </button>
                ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
const tabs = [
  ['会議', BriefcaseBusiness],
  ['人物と雑談', Users],
  ['スタンプ', Award],
]
export function Holding() {
  const { p, start, today } = useStudy()
  const [tab, setTab] = useState(0)
  const [hard, setHard] = useState(!!p.record?.hard)
  const daily = dailyCase(today)
  const claimed = p.dailyCases?.includes(today)
  const launch = (l) => start(startRound('lesson', l.turns, l.number, hard))
  const resume = lessons[p.record?.lesson - 1]
  return (
    <div className="holding">
      <div className="row returnBar">
        <a className="link" href="#courses">
          <ChevronLeft size={16} />
          レッスン一覧
        </a>
        <span>獲得した星　{Object.values(p.marks || {}).reduce((a, b) => a + b, 0)} / 18</span>
      </div>
      <section className="holdingHero">
        <div className="skyline" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <Trio />
        <div className="holdingIntro">
          <span>
            <BriefcaseBusiness size={15} /> ひよりAPACホールディングス
          </span>
          <h1>役員会議で腕試し</h1>
          <p>
            慎重な神田社長と、決断を急ぐ秋山取締役。
            <br className="desktopBreak" />
            二人の話を聞き、納得してもらえる案を出そう。
          </p>
          <Help text="你喺日和亞太區控股公司做內審，負責同日本總部及區內子公司溝通。社長做事審慎，想接任嘅2號就想快啲拍板，兩人成日意見不合。先聽清楚各自要求，再提折衷方案，最後同1號確認負責人同限期。" />
        </div>
      </section>
      <WorldLink compact />
      <div className="holdingTabs" role="group" aria-label="役員会議">
        {tabs.map(([name, Icon], i) => (
          <button key={name} onClick={() => setTab(i)} aria-pressed={tab === i}>
            <Icon size={18} />
            {name}
          </button>
        ))}
      </div>
      {resume?.holding && (
        <button className="resumeHolding row" onClick={() => start(p.record)}>
          <span>続きから　{resume.title}</span>
          <b>
            {p.record.at + 1} / {p.record.steps.length} <ChevronRight size={17} />
          </b>
        </button>
      )}
      {tab === 1 ? (
        <Profiles />
      ) : tab === 2 ? (
        <Stamps />
      ) : (
        <>
          <div className="boardHead">
            <h2>
              <MessagesSquare size={22} color="#248270" />
              会議に参加する
            </h2>
            <div className="switch">
              {['練習', '実戦'].map((name, i) => (
                <button key={name} onClick={() => setHard(!!i)} aria-pressed={hard === !!i}>
                  {name}
                </button>
              ))}
            </div>
          </div>
          <p className="gameHint">
            {hard
              ? '原文なしで聞き、選択肢を見る前に自分で話します。星3つで金メダル！'
              : '聞き取り → 返答を選ぶ → 自分で話す。3人と順番に話しましょう。'}
          </p>
          <section className="featured">
            <Art id={claimed ? 'medal' : 'treasure'} />
            <div>
              <b>
                {claimed ? (
                  <>
                    <BadgeCheck size={16} /> 本日 +15 XP 獲得
                  </>
                ) : (
                  '日替わり会議　★2で +15 XP'
                )}
              </b>
              <h3>{daily.title}</h3>
            </div>
            <button className="primary" onClick={() => launch(daily)}>
              <Triangle size={15} fill="currentColor" />
              {hard ? '実戦に挑戦' : '今日の会議へ'}
            </button>
          </section>
          <a href="#courses/bridge" className="bridgeLink">
            <div>
              <Art id="president" />
              <Art id="two" />
            </div>
            <section>
              <h3>二人をつなぐ一言</h3>
              <p>続けて聞いて、30秒で提案</p>
            </section>
            <ChevronRight size={20} />
          </a>
          <div className="meetings">
            {meetings.map((l, i) => (
              <button className="panel case" key={l.number} onClick={() => launch(l)}>
                <div>
                  <span className={'level ' + l.level}>{l.level}</span>
                  <b>会議 {pad(i + 1)}</b>
                  {p.gold?.includes(l.number) && <Art id="medal" />}
                  <Rating n={p.marks?.[l.number] || 0} />
                </div>
                <h3>
                  {l.title}
                  <ChevronRight size={20} />
                </h3>
                <p>{l.scene}</p>
              </button>
            ))}
          </div>
          <details className="rules panel">
            <summary>星・スタンプ・ボーナスの集め方</summary>
            <p>
              ★1　最後まで参加する。
              <br />
              ★2　選択問題で6問中5問以上正解。スタンプと伝言を獲得！
              <br />
              ★3　6問全問正解し、3回とも自分で「言えた」を選ぶ。
            </p>
            <p>
              新しい星1つにつき +5 XP。実戦で星3つを獲得すると、各会議で初回のみ金メダルと +10
              XP。日替わり会議の +15 XP は1日1回です。
            </p>
            <Help text="練習模式先揀答案再開口。實戰模式收起聽力原文，先開口，再揀回應。完成有一星，六題答啱五題有兩星同會後語音。六題全啱兼三次自評都講到就有三星。每粒新星加5 XP。每場首次實戰三星有金牌同10 XP。每日指定會議兩星加15 XP，每日一次。" />
          </details>
        </>
      )}
      <small className="fiction">この物語の会社と登場人物は架空の設定です。</small>
    </div>
  )
}

export function Bridge({ number }) {
  const { p } = useStudy()
  const l = meetings.find((item) => item.number === number)
  if (l) return <Proposal l={l} />
  return (
    <section className="holding">
      <div className="row returnBar">
        <a className="link" href="#courses/holding">
          <ChevronLeft size={16} />
          役員会議
        </a>
        <span>達成　{Object.keys(p.proposals || {}).length} / 6</span>
      </div>
      <div className="bridgeLink intro">
        <div>
          <Art id="president" />
          <Art id="two" />
        </div>
        <section>
          <h1>二人をつなぐ一言</h1>
          <p>二人の発言を続けて聞いて、双方の希望に応える案を30秒で伝えましょう。</p>
        </section>
      </div>
      <p className="gameHint">
        選択肢はありません。話した後、お手本と比べて自己評価します。各場面で1日1回 +10 XP。
      </p>
      <Help text="聽完社長同2號嘅要求，試吓用30秒講一個兼顧雙方嘅方案。可以錄低自己把聲，再同示範比較。自評兩項都做到，每個場景每日可獲10 XP。" />
      <div className="meetings">
        {meetings.map((m, i) => (
          <a key={m.number} className="panel case" href={'#courses/bridge/' + m.number}>
            <div>
              <span className={'level ' + m.level}>{m.level}</span>
              <b>会議 {pad(i + 1)}</b>
              {p.proposals?.[m.number] && <Check size={18} color="#278568" />}
            </div>
            <h3>
              {m.title}
              <ChevronRight size={19} />
            </h3>
            <p>{m.scene}</p>
          </a>
        ))}
      </div>
    </section>
  )
}
function Proposal({ l }) {
  const { p, today, update, go } = useStudy()
  const n = l.number
  const example = proposals[n]
  const speakers = l.turns.slice(0, 2)
  const [reveal, setReveal] = useState(false)
  const [checks, setChecks] = useState([false, false])
  const [finished, setFinished] = useState(false)
  const claimed = p.proposals?.[n] === today
  const next = meetings[(meetings.indexOf(l) + 1) % meetings.length]
  return (
    <section className="proposal">
      <div className="row returnBar">
        <a className="link" href="#courses/bridge">
          <ChevronLeft size={16} />
          二人をつなぐ一言
        </a>
        <span>{claimed ? '本日達成！' : '+10 XP'}</span>
      </div>
      <div className="panel exercise">
        <span className={'level ' + l.level}>{l.level}</span>
        <h1>{l.title}</h1>
        <p>{l.scene}</p>
        <div className="listenBox">
          <div className="twoPeople">
            {speakers.map((t) => (
              <div key={t.id}>
                <Art id={t.speaker} />
                <b>{t.role}</b>
              </div>
            ))}
          </div>
          <div className="listenButtons">
            <Play sequence={speakers} promptsOnly label="二人の話を聞く" />
            <Play sequence={speakers} promptsOnly slow label="0.75×" />
          </div>
          <details className="spoken">
            <summary>原文を見る</summary>
            {speakers.map((t) => (
              <div key={t.id}>
                <Play part="q" t={t} />
                <div>
                  <small>{t.role}</small>
                  <br />
                  <JP text={t.prompt} />
                </div>
              </div>
            ))}
            <Help text={speakers.map((t) => t.meaning)} />
          </details>
        </div>
        <h3>30秒でどう提案しますか？</h3>
        <p>どちらにも肩入れせず、二人が納得できる案を一つ伝えましょう。</p>
        <details className="pattern">
          <summary>言い出し方のヒント</summary>
          <p>{example.phrase}</p>
        </details>
        <Recorder />
        <Coach key={n} id={'bridge-' + n} goals={example.goals} onRetry={() => setReveal(false)} />
        <button
          className="secondary compareBtn"
          onClick={() => {
            stopSound()
            setReveal(!reveal)
          }}
          aria-expanded={reveal}
        >
          {reveal ? 'お手本を隠す' : 'お手本と比べる'}
        </button>
        {reveal && (
          <>
            <div className="answer">
              <div className="jpLine">
                <JP text={example.line} />
              </div>
              <div className="audioGroup">
                <Play id={'bridge' + n} label="お手本を聞く" />
                <Play id={'bridge' + n} slow label="0.75×" />
              </div>
              <div className="note">
                <section>
                  <b>職場のことば</b>
                  <p>{example.culture}</p>
                </section>
              </div>
              <Help text={[example.zh, example.note]} />
            </div>
            <div className="selfCheck">
              <h3>二つとも伝えられましたか？</h3>
              <p>表現が違っても大丈夫。言えた内容を選んでください。</p>
              {example.goals.map((goal, i) => (
                <label key={goal}>
                  <input
                    type="checkbox"
                    disabled={finished}
                    checked={checks[i]}
                    onChange={() => setChecks(checks.map((v, k) => (k === i ? !v : v)))}
                  />
                  {goal}
                </label>
              ))}
              {!claimed && (
                <button
                  className="primary"
                  disabled={!checks.every(Boolean)}
                  onClick={() => {
                    update(completeProposal(p, today, n))
                    setFinished(true)
                  }}
                >
                  達成する +10 XP
                </button>
              )}
              {claimed && (
                <p className="good">
                  <Check size={20} />{' '}
                  {finished ? '二人の要望に応えました！ +10 XP' : '本日のボーナス獲得済み'}
                </p>
              )}
              <button className="link" onClick={() => go('courses/bridge/' + next.number)}>
                次の場面へ <ChevronRight size={16} />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
