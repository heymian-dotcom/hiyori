// Free conversation with a scene, by text or voice.
import React, { useEffect, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Circle,
  Drama,
  Flag,
  Lightbulb,
  Mic,
  RefreshCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  Art,
  Bilingual,
  JP,
  SpeedButton,
  reserveSound,
  simple,
  stopSound,
  useStudy,
  useSupport,
} from './ui'
import { Rating } from './branch'
import { scenes } from './scenes'
import { stages } from './course'
import { useAuth } from './aiContext'
import { Cost, Paid } from './spendView'
import { PairLine, Problem, Room, Speak, Working, useKept, useReward, useTask } from './studio'
import { useClip } from './useClip'

const kinds = [
  ['', 'すべて', '全部'],
  ['daily', '毎日の生活', '日常'],
  ['work', '仕事', '返工'],
  ['mystery', 'なぞ解き', '破案'],
]

function Picker({ choose }) {
  const { p } = useStudy()
  const [kind, setKind] = useState('')
  const [level, setLevel] = useState(p.level === 'N1' ? 'N1' : p.level)
  const [idea, type] = useState('')
  const task = useTask()
  const list = scenes.filter((s) => (!kind || s.kind === kind) && (!level || s.level === level))
  async function invent(e) {
    e.preventDefault()
    if (!idea.trim()) return
    const made = await task.ask('scene', { idea: idea.trim() })
    if (made)
      choose({
        id: 'made-' + Date.now(),
        made: {
          name: made.name.slice(0, 24),
          persona: made.persona.slice(0, 600),
          goals: made.goals.map((g) => simple(g.ja).slice(0, 100)),
        },
        level: p.level,
        kind: 'daily',
        art: 'talk',
        voice: made.voice,
        name: made.name,
        title: made.title,
        titleZh: made.title,
        briefZh: made.brief,
        goals: made.goals,
        opening: made.opening,
        starters: made.starters,
        paid: task.round.current,
      })
  }
  return (
    <Room title="即興会話" zh="揀個場景，想講咩就講咩" icon={Drama}>
      <form className="studioAsk" onSubmit={invent}>
        <label htmlFor="scene-idea" lang="zh-HK">
          想練自己嘅情況？講畀 AI 知，即刻整個場景。
        </label>
        <div>
          <input
            id="scene-idea"
            type="text"
            maxLength={160}
            value={idea}
            placeholder="例如：下星期同日本上司去食燒肉"
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary" disabled={!!task.busy || !idea.trim()}>
            <Sparkles size={17} /> 作る
          </button>
        </div>
      </form>
      {task.busy && <Working task={task} ja="場面を作っています…" zh="設計緊場景" />}
      <Problem code={task.error} />
      <div className="pills">
        {kinds.map(([id, ja, zh]) => (
          <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
            <Bilingual ja={ja} zh={zh} />
          </button>
        ))}
        <select aria-label="レベル" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">全レベル</option>
          {stages.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div className="sceneGrid">
        {list.map((s) => (
          <button key={s.id} className="panel sceneCard" onClick={() => choose(s)}>
            <Art id={s.art} />
            <div>
              <small>
                <span className={'level ' + s.level}>{s.level}</span>
                {s.kind === 'mystery' && (
                  <>
                    <Search size={14} /> なぞ解き
                  </>
                )}
              </small>
              <b>{s.title}</b>
              <span lang="zh-HK">{s.titleZh}</span>
            </div>
          </button>
        ))}
        {!list.length && <p lang="zh-HK">呢級暫時冇呢類場景，試吓揀「全レベル」，或者上面自己整一個。</p>}
      </div>
    </Room>
  )
}

function Bubble({ turn, scene, voice }) {
  const support = useSupport()
  const [show, toggle] = useState(null)
  const open = show ?? support
  if (turn.who === 'me')
    return (
      <div className="bubble mine">
        <p lang="ja">{turn.text}</p>
        {turn.fix && turn.fix.state !== 'good' && turn.fix.ja && (
          <div className="bubbleFix">
            <Lightbulb size={16} />
            <div>
              <JP text={turn.fix.ja} />
              <small lang="zh-HK">{turn.fix.zh}</small>
            </div>
            <Speak text={turn.fix.ja} round={turn.paid} />
          </div>
        )}
        {turn.fix && (turn.fix.state === 'good' || !turn.fix.ja) && (
          <small className="bubbleGood" lang="zh-HK">
            {turn.fix.state === 'good' && <Check size={14} />} {turn.fix.zh}
          </small>
        )}
      </div>
    )
  return (
    <div className="bubble theirs">
      <Art id={scene.art} />
      <div>
        <small>
          {scene.name}
          <Paid round={turn.paid} />
        </small>
        <p>
          <JP text={turn.text} />
        </p>
        {open && <small lang="zh-HK">{turn.zh}</small>}
        <div className="bubbleTools">
          <Speak text={turn.text} voice={voice} round={turn.paid} label="聞く" />
          <Speak text={turn.text} voice={voice} round={turn.paid} slow />
          <button type="button" onClick={() => toggle(!open)}>
            中文 {open ? '−' : '＋'}
          </button>
        </div>
      </div>
    </div>
  )
}

// paid marks what one reply cost, and bill the whole conversation. The conversation
// begins with what making its scene has cost.
const fresh = (s) => ({
  bill: s.paid || {},
  turns: [{ who: 'you', text: s.opening.ja, zh: s.opening.zh, paid: {} }],
  hints: s.starters,
  goals: [false, false, false],
  ending: false,
  review: null,
})

function Conversation({ scene, leave }) {
  const { p, notify } = useStudy()
  const { meter } = useAuth()
  const task = useTask()
  const reward = useReward('talk')
  const [chat, setChat] = useKept('talk:' + scene.id, fresh(scene))
  const [text, type] = useKept('draft:' + scene.id, '')
  const [aloud, setAloud] = useKept('aloud', true)
  const [hints, showHints] = useState(false)
  const end = useRef(null)
  const clip = useClip()
  const spoken = chat.turns.filter((t) => t.who === 'me').length
  const cast = ['president', 'one', 'two', 'kurosawa', 'aoki', 'lin', 'wasureta']
  const voice = cast.includes(scene.art) ? scene.art : scene.voice
  const full = chat.turns.length >= 39
  useEffect(() => {
    meter.enter(chat.bill)
    return () => meter.enter(null)
  }, [meter, chat.bill])
  // A new scene opens at its description, a reply above the input and a review at its beginning.
  useEffect(() => {
    if (chat.turns.length === 1) window.scrollTo(0, 0)
  }, [chat])
  useEffect(() => {
    if (chat.turns.length === 1 && !task.busy && !task.error) return
    end.current?.scrollIntoView({ block: chat.review ? 'start' : 'nearest', behavior: 'smooth' })
  }, [chat, task.busy, task.error])
  const history = (turns) => ({
    ...(scene.made ? { made: scene.made } : { scene: scene.id }),
    turns: turns.map(({ who, text }) => ({ who, text: simple(text) })),
  })
  async function say(line) {
    line = line.trim()
    if (!line || task.busy || full) return
    clip.stop()
    const play = aloud ? reserveSound(p.speed, notify) : stopSound
    const turns = [...chat.turns, { who: 'me', text: line }]
    showHints(false)
    const reply = await task.ask('talk', history(turns), scene.level)
    if (!reply) return type(line)
    type('')
    const paid = task.round.current
    setChat({
      bill: chat.bill,
      turns: [
        ...chat.turns,
        { who: 'me', text: line, fix: reply.fix, paid },
        { who: 'you', text: reply.reply.ja, zh: reply.reply.zh, paid },
      ],
      hints: reply.hints,
      goals: reply.goals.map((done, i) => done || chat.goals[i]),
      ending: reply.ending,
      review: null,
    })
    if (aloud) task.ai.speak(reply.reply.ja, voice, false, paid).then(play).catch(play.instead)
  }
  async function talk() {
    if (clip.recording) {
      const blob = await clip.stop()
      if (!blob) return
      const heard = await task.run('listen', (options) => task.ai.listen(blob, options))
      if (heard) type(heard.slice(0, 240))
      return
    }
    stopSound()
    task.warn('')
    clip.start().catch(() => task.warn('microphone'))
  }
  async function finish() {
    stopSound()
    clip.stop()
    const review = await task.ask('review', history(chat.turns), scene.level)
    if (!review) return
    setChat({ ...chat, review })
    reward()
  }
  return (
    <div className="studioRoom talkRoom">
      <div className="row returnBar">
        <button className="link" onClick={leave}>
          ← 場面を選ぶ
        </button>
        <SpeedButton />
        <button
          className="iconBtn"
          aria-pressed={aloud}
          aria-label={aloud ? '自動再生をオフ' : '自動再生をオン'}
          onClick={() => setAloud(!aloud)}
        >
          {aloud ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
      </div>
      <section className="panel talkBrief">
        <h1>
          {scene.title} <span className={'level ' + scene.level}>{scene.level}</span>
        </h1>
        <p lang="zh-HK">{scene.briefZh}</p>
        <ul>
          {scene.goals.map((g, i) => (
            <li key={g.ja} className={chat.goals[i] ? 'done' : ''}>
              {chat.goals[i] ? <CheckCircle2 size={17} /> : <Circle size={17} />}
              <JP text={g.ja} />
              <small lang="zh-HK">{g.zh}</small>
            </li>
          ))}
        </ul>
      </section>
      <div className="talkLog" aria-live="polite">
        {chat.turns.map((t, i) => (
          <Bubble key={i} turn={t} scene={scene} voice={voice} />
        ))}
        {task.busy && (
          <Working
            task={task}
            ja={task.busy === 'listen' ? '聞き取っています…' : task.busy === 'review' ? '振り返りを書いています…' : '返事を考えています…'}
            zh={task.busy === 'listen' ? '聽緊你講咩' : task.busy === 'review' ? '寫緊評語' : '諗緊點答你'}
          />
        )}
        <Problem code={task.error} />
      </div>
      {chat.review ? (
        <section className="panel talkReview" ref={end}>
          <h2>
            <Bilingual ja="会話の振り返り" zh="今次傾成點" /> <Rating n={chat.review.stars} />
          </h2>
          <p lang="zh-HK">{chat.review.praise}</p>
          {chat.review.points.map((x, i) => (
            <div className="reviewPoint" key={i}>
              <s lang="ja">{x.said}</s>
              <PairLine pair={{ ja: x.better, zh: x.zh }} />
            </div>
          ))}
          <h3>
            <Bilingual ja="次に使いたい言い方" zh="下次用得着" />
          </h3>
          {chat.review.phrases.map((x) => (
            <PairLine key={x.ja} pair={x} />
          ))}
          <p lang="zh-HK">👉 {chat.review.next}</p>
          <button className="primary" onClick={() => setChat(fresh({ ...scene, paid: null }))}>
            <RefreshCcw size={17} /> もう一度話す
          </button>
          <button className="link" onClick={leave}>
            別の場面へ
          </button>
          <Cost talk={chat.bill} place="ofTalk" />
        </section>
      ) : (
        <form
          className="talkInput"
          onSubmit={(e) => {
            e.preventDefault()
            say(text)
          }}
        >
          <Cost talk={chat.bill} place="ofTalk" />
          {(chat.ending || full) && (
            <p lang="zh-HK">{full ? '傾咗好多喇，睇吓評語先啦。' : '任務差唔多完成，可以繼續傾，或者睇評語。'}</p>
          )}
          {hints && (
            <div className="talkHints">
              {chat.hints.map((h) => (
                <button type="button" key={h.ja} onClick={() => type(h.ja.replace(/\([^)]*\)/g, ''))}>
                  <JP text={h.ja} />
                  <small lang="zh-HK">{h.zh}</small>
                </button>
              ))}
            </div>
          )}
          <textarea
            lang="ja"
            rows={2}
            maxLength={240}
            value={text}
            disabled={full}
            aria-label="日本語で返事"
            placeholder={clip.recording ? '録音中… もう一度マイクを押すと止まります' : '日本語で返事をしよう（打字或者撳咪講）'}
            onChange={(e) => type(e.target.value)}
          />
          <div className="row">
            <button
              type="button"
              className={'mic ' + (clip.recording ? 'recording' : '')}
              disabled={!!task.busy || full}
              onClick={talk}
            >
              {clip.recording ? <Square size={16} fill="currentColor" /> : <Mic size={19} />}
              {clip.recording ? clip.seconds + 's' : '話す'}
            </button>
            <button type="button" className="hint" aria-expanded={hints} onClick={() => showHints(!hints)}>
              <Lightbulb size={17} />
              <Bilingual ja="ヒント" zh="唔識答" />
            </button>
            {spoken >= 2 && (
              <button type="button" className="hint" disabled={!!task.busy} onClick={finish}>
                <Flag size={17} />
                <Bilingual ja="終わる" zh="睇評語" />
              </button>
            )}
            <button className="primary" disabled={!!task.busy || !text.trim() || full}>
              <Send size={17} />
              送る
            </button>
          </div>
        </form>
      )}
      {!chat.review && <div className="talkEnd" ref={end} />}
    </div>
  )
}

export function Talk({ item }) {
  const [scene, choose] = useKept('scene', null)
  const linked = scenes.find((s) => s.id === item)
  const current = linked || scene
  if (!current) return <Picker choose={choose} />
  return (
    <Conversation
      key={current.id}
      scene={current}
      leave={() => {
        stopSound()
        choose(null)
        if (linked) location.hash = 'ai/talk'
      }}
    />
  )
}
