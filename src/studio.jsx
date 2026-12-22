// AI practice hub and the pieces shared by every activity.
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpenText,
  Camera,
  ChevronLeft,
  ChevronRight,
  Dices,
  Drama,
  Dumbbell,
  GraduationCap,
  LoaderCircle,
  LockKeyhole,
  MessageCircleQuestion,
  Mic,
  PenLine,
  Search,
  Send,
  Sparkles,
} from 'lucide-react'
import { Bilingual, JP, Modal, Play, Star, resolve, simple, useStudy } from './ui'
import { Auth, Paused, useAuth } from './aiContext'
import { StudioError, compareSpeech, studioClient, studioMessages } from './studioClient'
import { completeStudio, streak } from './study'
import Recorder from './recorder'
import { Cost, MySpending, TeamEntry, TeamSpending } from './spendView'
import { Talk } from './studioTalk'
import { Ask, Drills, Games, Lessons, Photos, Shadowing, Stories, Writing } from './studioRooms'
import './studio.css'

const config = __COACH__
export const demo = config.mode === 'mock'

// Null when the learner has no AI access. Everything else in the game works without it.
export function useAi() {
  const auth = useAuth()
  const { p } = useStudy()
  const token = auth?.session?.token
  const level = p.level || 'N5'
  // Stable while the learner stays signed in: speech that is playing must not
  // stop because a toast or a save status caused another render.
  const { clients, leave, meter } = auth || {}
  return useMemo(() => {
    if (!token) return null
    if (!clients.has(token)) clients.set(token, studioClient(config, token, meter))
    return { ...clients.get(token), logout: (expired) => leave.current(expired), level }
  }, [token, clients, leave, meter, level])
}
// Memory only, so stepping out to check a word does not lose a conversation.
export function useKept(key, initial) {
  const { kept } = useAuth()
  const [value, set] = useState(() => {
    if (!kept.current.has(key)) kept.current.set(key, initial)
    return kept.current.get(key)
  })
  return [
    value,
    (next) => {
      kept.current.set(key, next)
      set(next)
    },
  ]
}

// A photo or a recording can still be stopped on its way. Anything else is answered and
// booked by the service in any case, so the request goes on and brings its amount.
const uploads = ['photo', 'listen', 'check']
export function useTask() {
  const { meter } = useAuth()
  const ai = useAi()
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const active = useRef(null)
  const round = useRef(null)
  useEffect(() => () => active.current?.abort(), [])
  async function run(name, work) {
    if (active.current || !ai) return null
    const controller = new AbortController()
    const { signal } = controller
    active.current = controller
    round.current = meter.begin(name)
    wait(name)
    warn('')
    const stopped = new Promise((_, end) => {
      signal.addEventListener('abort', () => end(new StudioError('cancelled')))
    })
    try {
      const result = await Promise.race([work(uploads.includes(name) ? { signal } : {}), stopped])
      return active.current === controller ? result : null
    } catch (err) {
      const code = err instanceof StudioError ? err.message : 'unavailable'
      if (code === 'session_expired') ai.logout(true)
      if (active.current === controller && code !== 'cancelled') warn(code)
      return null
    } finally {
      if (active.current === controller) {
        active.current = null
        wait('')
      }
    }
  }
  function stop() {
    active.current?.abort()
    active.current = null
    wait('')
    warn('')
  }
  return {
    ai,
    busy,
    error,
    warn,
    run,
    round,
    ask: (kind, data, level = ai?.level) => run(kind, (options) => ai.ask(kind, level, data, options)),
    stop,
    // Asked for by the learner, who should know that it is not free.
    cancel: () => {
      stop()
      warn('cancelled')
    },
  }
}

export function Problem({ code }) {
  if (!code) return null
  const [ja, zh] = studioMessages[code] || studioMessages.unavailable
  return (
    <p className="studioError" role="alert">
      {ja}
      <small lang="zh-HK">{zh}</small>
    </p>
  )
}
export function Working({ task, ja = 'AIが考えています…', zh = 'AI 諗緊' }) {
  return (
    <div className="studioBusy" role="status">
      <LoaderCircle size={20} />
      <span>
        {ja}
        <small lang="zh-HK">{zh}</small>
      </span>
      <button onClick={task.cancel}>キャンセル</button>
    </div>
  )
}
export function useSoundProblem() {
  const ai = useAi()
  const { notify } = useStudy()
  const say = useRef(notify)
  say.current = notify
  return useCallback(
    (err) => {
      const code = err instanceof StudioError ? err.message : 'unavailable'
      if (code === 'session_expired') return ai?.logout(true)
      say.current((studioMessages[code] || studioMessages.unavailable).join(' '))
    },
    [ai],
  )
}
export function Speak({ text: raw, voice = 'f4', label, slow, large, round }) {
  const ai = useAi()
  const { user } = useStudy()
  const text = resolve(raw, user)
  const failed = useSoundProblem()
  const source = useMemo(
    () => ({ sound: () => ai.speak(text, voice, false, round), failed }),
    [ai, text, voice, round, failed],
  )
  return <Play t={source} part={voice + text} label={label} slow={slow} large={large} />
}
export function PairLine({ pair, voice }) {
  return (
    <div className="pairLine">
      <Speak text={pair.ja} voice={voice} />
      <div>
        <JP text={pair.ja} />
        <small lang="zh-HK">{pair.zh}</small>
      </div>
    </div>
  )
}
// XP once a day for each kind of practice. No text goes into the record.
export function useReward(kind) {
  const { today, update, notify } = useStudy()
  return () => {
    let gained = 0
    update((p) => {
      const next = completeStudio(p, today, kind)
      gained = next.xp - p.xp
      return next
    })
    if (gained) notify('+' + gained + ' XP')
  }
}
export function Room({ title, zh, icon: Icon, children, back = 'ai' }) {
  return (
    <div className="studioRoom">
      <a className="link" href={'#' + back}>
        <ChevronLeft size={16} />
        AI {back === 'ai' ? '練習' : title}
      </a>
      <h1>
        <Icon size={26} />
        <span>
          {title}
          <small lang="zh-HK">{zh}</small>
        </span>
      </h1>
      <Cost />
      {children}
      <small className="studioFoot">
        {demo ? 'デモの固定の返事です。' : 'AIの答えは間違うことがあります。'}
        <span lang="zh-HK">唔好輸入真實客戶、合約或者公司機密。</span>
      </small>
    </div>
  )
}

const rooms = [
  ['talk', '即興会話', '同 32 個角色傾偈、破案', Drama, 'coral', Talk],
  ['lesson', 'マイレッスン', '講個題目，AI 即刻編一課', GraduationCap, 'teal', Lessons],
  ['ask', '何でも質問', '用中文問，AI 老師答', MessageCircleQuestion, 'blue', Ask],
  ['speak', '発音チャレンジ', '跟讀，睇 AI 聽到幾多', Mic, 'pink', Shadowing],
  ['write', '作文ルーム', '日記、電郵、短訊即時批改', PenLine, 'gold', Writing],
  ['story', 'お話メーカー', '你揀主題，AI 寫故事', BookOpenText, 'violet', Stories],
  ['game', 'ことばゲーム', '估詞語、しりとり', Dices, 'green', Games],
  ['photo', '写真で日本語', '影張相，學入面嘅日文', Camera, 'sky', Photos],
  ['drill', '苦手ドリル', '專攻你答錯過嘅句子', Dumbbell, 'rust', Drills],
]
export const missionOf = (today) => rooms[Math.floor(Date.parse(today) / 86400000) % rooms.length]

function Closed() {
  const { account, lock } = useStudy()
  const member = account.kind === 'cloud'
  return (
    <section className="panel studioClosed">
      <Sparkles size={34} />
      <h1>AI 練習</h1>
      <p lang="zh-HK">
        {member
          ? 'AI 暫停緊，等管理員重新開啟就用得。其他課程同練習照常。'
          : '用團隊帳戶登入就用得：即興會話、度身訂造課程、作文批改、發音挑戰、猜詞遊戲同影相學日文。'}
      </p>
      <ul>
        {rooms.map(([id, ja, zh, Icon]) => (
          <li key={id}>
            <Icon size={18} />
            <b>{ja}</b>
            <span lang="zh-HK">{zh}</span>
          </li>
        ))}
      </ul>
      <TeamEntry />
      {!member && (
        <button className="primary" onClick={() => lock(false, account.kind === 'guest')}>
          <Bilingual ja="ログイン画面へ" zh="去登入" />
        </button>
      )}
      <a className="link" href="#courses/step">
        ステップコースで練習 <ChevronRight size={16} />
      </a>
    </section>
  )
}

function Consent({ agree, meter }) {
  return (
    <section className="panel studioConsent">
      <LockKeyhole size={28} />
      <h1>
        <Bilingual ja="AIを使う前に" zh="用 AI 之前" />
      </h1>
      <ul lang="zh-HK">
        <li>你打嘅字，同埋你自己撳掣送出嘅錄音或者相片，會交畀 OpenAI 處理。</li>
        <li>唔好輸入或者影到真實客戶、合約、病歷、證件或者公司機密。</li>
        <li>內容唔會寫入你嘅學習紀錄。關閉或者登出就會清走。你撳「保存」嘅課堂只留喺呢部機。</li>
        <li>AI 會出錯，評語同分數只供練習參考。對方把聲係電腦合成，唔係真人。</li>
        {/* Not yet true while the service is older than the page. */}
        {meter.read().sums && (
          <li>
            每次用 AI 都會計入團隊預算，金額即時顯示。你嘅登入名同金額會存入資料庫，管理員同佢指定嘅帳戶見到每人用咗幾多，睇唔到練習內容。
          </li>
        )}
      </ul>
      <p>
        送信した文字・録音・写真はOpenAIで処理されます。社外秘や個人情報は入れないでください。AIの声は合成音声です。
      </p>
      <button className="primary" onClick={agree}>
        <Bilingual ja="分かりました" zh="明白，開始" />
      </button>
    </section>
  )
}

function Hub() {
  const { p, today } = useStudy()
  const ai = useAi()
  const [budget, show] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    ai.status({ signal: controller.signal })
      .then((r) => show(r.budget))
      .catch(() => {})
    return () => controller.abort()
  }, [ai])
  const [id, ja, zh, Icon] = missionOf(today)
  const done = p.ai?.[id]?.day === today
  const days = Object.fromEntries(Object.values(p.ai || {}).map((x) => [x.day, 1]))
  return (
    <div className="studioHub">
      <div className="pageTitle">
        <h1>
          <Sparkles />
          AI 練習
        </h1>
        <b className="count">
          {Object.values(p.ai || {}).filter((x) => x.day === today).length} / {rooms.length}
        </b>
      </div>
      <a className={'studioMission ' + (done ? 'done' : '')} href={'#ai/' + id}>
        <Icon size={34} />
        <div>
          <small>
            <Bilingual ja="今日のAIミッション" zh="每日唔同" />
          </small>
          <b>{ja}</b>
          <span lang="zh-HK">{zh}</span>
        </div>
        <span>{done ? 'クリア！' : '+10 XP'}</span>
      </a>
      <MySpending />
      <div className="studioGrid">
        {rooms.map(([key, name, hint, Symbol, color]) => (
          <a key={key} className={'panel studioCard ' + color} href={'#ai/' + key}>
            <Symbol size={26} />
            <b>{name}</b>
            <span lang="zh-HK">{hint}</span>
            <small>{p.ai?.[key]?.day === today ? '本日クリア' : '+10 XP'}</small>
          </a>
        ))}
      </div>
      <p className="studioFoot" lang="zh-HK">
        每種練習每日首次完成有 10 XP。課文同故事入面見到「AIに聞く」都可以即場問。
        {streak(days, today) > 1 && ' 你已經連續 ' + streak(days, today) + ' 日用 AI 練習。'}
        {budget && (
          <>
            <br />
            團隊 AI 預算（估算）：已用 US${budget.used_usd.toFixed(2)} / {budget.limit_usd}
            {budget.used_usd >= budget.limit_usd ? '，用完喇' : budget.used_usd >= budget.limit_usd * 0.8 && '，就嚟用完'}
          </>
        )}
      </p>
    </div>
  )
}

export function AiHub({ section, item }) {
  const auth = useAuth()
  const paused = useContext(Paused)
  useLayoutEffect(() => void auth?.meter.clear(), [])
  if (paused && section === 'team')
    return (
      <Auth.Provider value={paused}>
        <TeamSpending />
      </Auth.Provider>
    )
  if (!auth) return <Closed />
  if (!auth.session)
    return demo ? (
      <section className="panel studioClosed">
        <Sparkles size={34} />
        <h1>AI 練習（デモ）</h1>
        <p lang="zh-HK">本機示範只會用固定回覆，唔會連接 OpenAI。</p>
        <button className="primary" onClick={auth.demoLogin}>
          デモにログイン
        </button>
      </section>
    ) : (
      <Closed />
    )
  if (section === 'team') return <TeamSpending />
  if (!auth.agreed) return <Consent {...auth} />
  const room = rooms.find(([id]) => id === section)
  if (!room) return <Hub />
  const Screen = room[5]
  return <Screen key={section + (item || '')} item={item} />
}

export function AiLink() {
  const { p, today } = useStudy()
  const [id, ja, zh, Icon] = missionOf(today)
  return (
    <a className="aiLink" href={'#ai/' + id}>
      <Sparkles size={24} />
      <div>
        <small>
          <Bilingual ja="今日のAIミッション" zh="每日唔同玩法" />
        </small>
        <b>
          <Icon size={17} /> {ja}
        </b>
        <span lang="zh-HK">{zh}</span>
      </div>
      <strong>{p.ai?.[id]?.day === today ? 'クリア！' : '+10 XP'}</strong>
      <ChevronRight size={19} />
    </a>
  )
}

export function Explained({ data }) {
  return (
    <div className="explained">
      <p className="explainedZh" lang="zh-HK">
        {data.zh}
      </p>
      <div className="explainedParts">
        {data.parts.map((x, i) => (
          <div key={i}>
            <b>
              <JP text={x.ja} />
            </b>
            <span lang="zh-HK">{x.zh}</span>
            <small lang="zh-HK">{x.role}</small>
          </div>
        ))}
      </div>
      {data.grammar.map((g, i) => (
        <p key={i} className="explainedRule">
          <b>
            <JP text={g.ja} />
          </b>
          <span lang="zh-HK">{g.zh}</span>
        </p>
      ))}
      <h4>
        <Bilingual ja="似ている文" zh="類似句子" />
      </h4>
      {data.similar.map((x) => (
        <PairLine key={x.ja} pair={x} />
      ))}
    </div>
  )
}
export function Answered({ data }) {
  return (
    <div className="answered">
      <p lang="zh-HK">
        <JP lang="zh-HK" text={data.answer} />
      </p>
      {data.examples.map((x) => (
        <PairLine key={x.ja} pair={x} />
      ))}
      <p className="answeredTip" lang="zh-HK">
        💡 <JP lang="zh-HK" text={data.tip} />
      </p>
    </div>
  )
}

function SentenceHelp({ sentence: raw }) {
  const task = useTask()
  const { meter } = useAuth()
  const { user } = useStudy()
  const sentence = simple(resolve(raw, user))
  const [parts, setParts] = useState(null)
  const [answer, setAnswer] = useState(null)
  const [question, type] = useState('')
  const reward = useReward('ask')
  useLayoutEffect(() => meter.clear(), [meter])
  async function explain() {
    const data = await task.ask('explain', { sentence })
    if (data) setParts(data)
  }
  async function send(e) {
    e.preventDefault()
    if (!question.trim()) return
    const data = await task.ask('ask', { question: question.trim(), sentence })
    if (data) {
      setAnswer(data)
      reward()
    }
  }
  return (
    <div className="sentenceHelp">
      <div className="pairLine">
        <Speak text={raw} />
        <JP text={raw} />
      </div>
      {!parts && (
        <button className="secondary" disabled={!!task.busy} onClick={explain}>
          <Search size={17} />
          <Bilingual ja="文を分解する" zh="逐個字拆開解釋" />
        </button>
      )}
      {parts && <Explained data={parts} />}
      <form onSubmit={send}>
        <input
          type="text"
          maxLength={300}
          value={question}
          aria-label="この文について質問"
          placeholder="例如：點解用「が」唔用「は」？"
          onChange={(e) => type(e.target.value)}
        />
        <button className="iconBtn" aria-label="質問する" disabled={!!task.busy || !question.trim()}>
          <Send size={20} />
        </button>
      </form>
      {task.busy && <Working task={task} />}
      <Problem code={task.error} />
      {answer && <Answered data={answer} />}
      <Cost place="inline" />
    </div>
  )
}
// A small question mark on any model sentence, only for signed-in learners.
export function AskAi({ sentence }) {
  const auth = useAuth()
  const [open, set] = useState(false)
  if (!auth?.session) return null
  return (
    <>
      <button type="button" className="askAi" onClick={() => set(true)}>
        <Sparkles size={16} />
        AIに聞く
      </button>
      {open && (
        <Modal title="AIに聞く" close={() => set(false)}>
          {auth.agreed ? <SentenceHelp sentence={sentence} /> : <Consent {...auth} />}
        </Modal>
      )}
    </>
  )
}

export function SpeechResult({ target, heard, hidden }) {
  const { parts, score } = compareSpeech(target, heard)
  return (
    <div className="speechResult" role="status">
      <div className="row">
        <b>
          {score >= 90 ? 'ばっちり！' : score >= 60 ? 'いい感じ！' : 'もう一度！'}
          <small lang="zh-HK">
            {score >= 90 ? 'AI 聽得好清楚' : score >= 60 ? '大部分聽到，紅色嗰啲再練' : '慢啲、大聲啲再試'}
          </small>
        </b>
        <strong>{score}%</strong>
      </div>
      {hidden ? (
        <small lang="zh-HK">打開示範，就會見到邊幾個字 AI 聽唔到。</small>
      ) : (
        <p>
          {parts.map((x, i) => (
            <span key={i} className={x.ok ? 'heard' : 'unheard'}>
              <JP text={x.text} />
            </span>
          ))}
        </p>
      )}
      <small>
        AIに聞こえた文 ・ <span lang="ja">{heard}</span>
      </small>
      <small lang="zh-HK">呢個係聽寫吻合度，唔係發音分數。</small>
    </div>
  )
}
// Records as before. With AI access a second button checks what was understood.
// hidden keeps the model sentence out of the result until the learner opens it.
export function SpeakCheck({ target: raw, fallback, hidden = false, onScore }) {
  const auth = useAuth()
  const { user } = useStudy()
  if (!auth?.session || !auth.agreed) return fallback
  const target = resolve(raw, user)
  return <Checked key={target} target={target} hidden={hidden} onScore={onScore} />
}
function Checked({ target, hidden, onScore }) {
  const task = useTask()
  const [heard, set] = useState('')
  async function check(blob) {
    const text = await task.run('check', (options) => task.ai.listen(blob, options))
    if (!text) return
    set(text)
    onScore?.(compareSpeech(target, text).score)
  }
  return (
    <>
      <Recorder
        onClip={check}
        busy={!!task.busy}
        action={
          <>
            <Star size={16} /> AIに聞いてもらう
          </>
        }
      />
      {task.busy && <Working task={task} ja="聞き取っています…" zh="聽緊你講咩" />}
      <Problem code={task.error} />
      {heard && <SpeechResult target={target} heard={heard} hidden={hidden} />}
      {(heard || task.error) && !task.busy && <Cost round={task.round.current} place="inline" />}
    </>
  )
}
