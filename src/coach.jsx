import React, { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  CircleAlert,
  Lightbulb,
  LoaderCircle,
  LockKeyhole,
  MoveRight,
  PenLine,
  RefreshCcw,
  Send,
  ShieldCheck,
  Undo2,
} from 'lucide-react'
import { Help, useStudy } from './ui'
import { memberClient } from './memberClient'
import { Auth, Paused } from './aiContext'
import { activeCoach, CoachError, messages, send, states, submission, verifiedReply } from './coachClient'
import { createMeter } from './spend'
import { Cost } from './spendView'
import './coach.css'

const config = __COACH__
const demo = config.mode === 'mock'
const enabled = activeCoach(config, window.location, window.HIYORI)
export const members = enabled ? memberClient(config) : null
export { AiHub, AiLink, AskAi, SpeakCheck } from './studio'
export { TeamEntry } from './spendView'
const revoke = (token) =>
  send(config, 'logout', { token, controller: new AbortController(), keepalive: true })

// The owner is remounted when the local learner changes. No credential, draft,
// response or request history belongs in the game profile.
export function CoachSession({ children }) {
  const { notify, account, lock } = useStudy()
  const member = account?.kind === 'cloud'
  const current = useRef(account?.ticket || null)
  const [session, setSession] = useState(current.current)
  const [expired, setExpired] = useState(false)
  const [generation, reset] = useState(0)
  // Consent, unfinished conversations and generated speech last for one sign-in.
  const [agreed, setAgreed] = useState(false)
  const kept = useRef(new Map())
  const clients = useRef(new Map())
  const [meter, renew] = useState(() => createMeter(account?.ticket?.spending))
  useLayoutEffect(
    () => () => {
      for (const client of clients.current.values()) client.close()
    },
    [],
  )
  function clear() {
    const token = current.current?.token
    current.current = null
    if (token && !member) revoke(token).catch(() => notify(messages.logout_failed))
  }
  function logout(expired = false) {
    if (member) {
      lock(expired)
      return
    }
    clear()
    kept.current.clear()
    renew(() => createMeter())
    setAgreed(false)
    setSession(null)
    setExpired(expired)
  }
  async function demoLogin() {
    try {
      login(await send(config, 'demo', { controller: new AbortController(), data: {} }))
    } catch {
      notify(messages.unavailable)
    }
  }
  function login({ token, expires_at, remaining_today }) {
    current.current = { token, expires_at, remaining_today }
    setSession(current.current)
    setExpired(false)
  }
  function balance(remaining_today) {
    if (!current.current) return
    current.current = { ...current.current, remaining_today }
    setSession(current.current)
  }
  useLayoutEffect(() => {
    if (!enabled || member) return
    function hide() {
      logout()
      reset((n) => n + 1)
    }
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      clear()
    }
  }, [])
  useLayoutEffect(() => {
    if (!session || member) return
    const wait = Date.parse(session.expires_at) - Date.now()
    const timer = setTimeout(() => logout(true), Math.max(0, wait))
    return () => clearTimeout(timer)
  }, [session?.expires_at])
  const paused = member && !session?.coach_enabled
  if (!enabled || (!member && !demo) || (paused && !session?.spending?.viewer)) return children
  const leave = useRef(logout)
  leave.current = logout
  const value = {
    leave,
    session,
    login,
    logout,
    balance,
    expired,
    generation,
    member,
    agreed,
    agree: () => setAgreed(true),
    kept,
    clients: clients.current,
    meter,
    demoLogin,
  }
  return (
    <Paused.Provider value={paused ? value : null}>
      <Auth.Provider value={paused ? null : value}>{children}</Auth.Provider>
    </Paused.Provider>
  )
}

export function Coach(props) {
  const auth = useContext(Auth)
  if (!auth) return null
  return <Panel key={auth.generation} {...props} {...auth} />
}

const demos = [
  ['normal', '例文で試す'],
  ['slow', '待機・取消'],
  ['timeout', 'タイムアウト'],
  ['quota', '上限到達'],
  ['expired', '期限切れ'],
  ['invalid', '不正な出力'],
  ['duplicate', '送信済み'],
  ['version', '教材の更新'],
  ['unavailable', '利用停止'],
]

function Privacy({ priced }) {
  return (
    <div className="coachPrivacy">
      <p>
        <LockKeyhole size={15} aria-hidden="true" />
        {demo ? 'デモは端末内で例文と照合します。' : ''}
        {demo ? '接続版では' : ''}
        送信時に回答とこの問題の情報をOpenAIに渡します。実在の顧客名・契約内容・社外秘は入力しないでください。
      </p>
      <Help
        quiet
        text={
          (demo ? '示範版只會喺本機對照指定例句，唔會連接 OpenAI。' : '') +
          '連線版只會喺你確認同撳掣後，將今次答案同呢題嘅虛構資料交畀 OpenAI。唔好輸入真實客戶、合約或公司機密。唔會傳錄音或存檔，亦唔會改分。' +
          (priced ? '使費計入團隊預算。你嘅登入名同金額會存入資料庫，管理員同佢指定嘅帳戶見到每人用咗幾多，睇唔到內容。' : '')
        }
      />
    </div>
  )
}

function Notes({ feedback: f, goals, answer, retry, titleRef }) {
  return (
    <div className="coachNotes">
      <div className="coachLabel" tabIndex={-1} ref={titleRef} role="heading" aria-level={4}>
        あなたの回答
      </div>
      <p className="coachAnswer" lang="ja">
        {answer}
      </p>
      <ul className="coachGoals">
        {f.checks.map(({ goal_id, state, quote }, index) => (
          <li key={goal_id}>
            <div className={'coachState ' + state}>
              {state === 'met' ? <Check size={15} /> : <CircleAlert size={15} />}
              {states[state]}
            </div>
            <span>{goals[index].replace(/た。$/, 'たか')}</span>
            {quote && <p className="coachQuote">「{quote}」</p>}
          </li>
        ))}
      </ul>
      <p className="coachGood">{f.good_ja}</p>
      <div className="coachFocus">
        <b>
          <Lightbulb size={17} />
          今回のポイント
        </b>
        <p>{f.focus_ja}</p>
      </div>
      <div className="coachLabel">言い方の例</div>
      <p className="coachRewrite" lang="ja">
        {f.rewrite_ja}
      </p>
      <Help text={f.why_yue} literal quiet />
      <p className="coachRetry">
        <MoveRight size={17} />
        {f.retry_ja}
      </p>
      <button className="coachAction" onClick={retry}>
        <Undo2 size={17} />
        もう一度
      </button>
      <small>
        {demo ? 'デモの例です。' : 'AIの提案は誤ることがあります。'}自己評価は自分で選びましょう。
      </small>
    </div>
  )
}

// Keep the answer and the submit control in the same scrollable document when
// the software keyboard resizes the visual viewport.
function useKeyboard(editor, block, writing) {
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const adjust = () => {
      if (!viewport || document.activeElement !== editor.current || !block.current) return
      const box = block.current.getBoundingClientRect()
      const nav = document.querySelector('header nav')
      const footer = nav && getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0
      const top = viewport.offsetTop
      const bottom = Math.min(top + viewport.height, window.innerHeight - footer)
      const offset = Math.min(box.top - top - 8, box.bottom - bottom + 12)
      if (offset > 0) window.scrollBy(0, offset)
    }
    const node = block.current
    const focus = () => requestAnimationFrame(adjust)
    node?.addEventListener('focusin', focus)
    viewport?.addEventListener('resize', adjust)
    return () => {
      node?.removeEventListener('focusin', focus)
      viewport?.removeEventListener('resize', adjust)
    }
  }, [writing])
}

function Panel({ id, goals, onRetry, session, login, logout, balance, expired, member, meter }) {
  const { p } = useStudy()
  // These explanations start at N4. Earlier services refuse any other label.
  const level = !p.level || p.level === 'N5' ? 'N4' : p.level
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [answer, edit] = useState('')
  const [checked, confirm] = useState(false)
  const [result, show] = useState(null)
  const [error, warn] = useState('')
  const [submitted, markSubmitted] = useState(false)
  const [pending, wait] = useState('')
  const [scenario, simulate] = useState('normal')
  const editor = useRef()
  const block = useRef()
  const title = useRef()
  const warning = useRef()
  const toggle = useRef()
  const retrying = useRef(false)
  const active = useRef(null)
  const round = useRef(null)
  const outside = useRef(false)
  const size = [...answer].length
  const empty = !answer.replace(/[\s\u200b-\u200f\u2060\ufeff]/gu, '')
  const invalid = empty || size > 400
  const unlimited = session?.remaining_today === 'unlimited'
  const ready = session && checked && !invalid && !pending && session.remaining_today !== 0
  useKeyboard(editor, block, open && !result)

  // The service finishes and books what it has received. Only the wait ends here, so
  // that the amount still arrives.
  function stop() {
    active.current = null
  }
  useLayoutEffect(() => stop, [])
  useLayoutEffect(() => {
    if (!pending) return
    const moved = (event) => {
      if (!toggle.current?.parentElement?.contains(event.target)) outside.current = true
    }
    document.addEventListener('focusin', moved)
    document.addEventListener('pointerdown', moved)
    return () => {
      document.removeEventListener('focusin', moved)
      document.removeEventListener('pointerdown', moved)
    }
  }, [pending])
  useLayoutEffect(() => {
    if (!session && expired) {
      stop()
      wait('')
      confirm(false)
    }
  }, [session, expired])
  useLayoutEffect(() => {
    if (
      result &&
      open &&
      !outside.current &&
      (!document.activeElement ||
        document.activeElement === document.body ||
        block.current?.contains(document.activeElement))
    )
      title.current?.focus()
    if (retrying.current) {
      retrying.current = false
      editor.current?.focus()
    }
  }, [result])

  useLayoutEffect(() => {
    if (error && open && !outside.current && document.activeElement === document.body)
      warning.current?.focus()
  }, [error])

  function cancel() {
    stop()
    wait('')
    confirm(false)
    warn('cancelled')
    toggle.current?.focus({ preventScroll: true })
  }
  function leave() {
    stop()
    logout()
    edit('')
    warn('')
    show(null)
    confirm(false)
    wait('')
    toggle.current?.focus({ preventScroll: true })
  }
  async function run(endpoint) {
    if (active.current || (endpoint === 'coach' && !ready)) return
    const controller = new AbortController()
    active.current = controller
    outside.current = false
    const grading = endpoint === 'coach'
    markSubmitted(grading)
    wait(endpoint)
    warn('')
    confirm(false)
    try {
      let data
      if (grading) {
        data = submission(id, level, answer)
        round.current = meter.begin('coach')
        // An interrupted request may still count. Never show a stale balance
        // on the next exercise if this panel unmounts before the reply.
        if (!unlimited) balance(null)
      }
      if (endpoint === 'demo') data = {}
      const response = await send(config, endpoint, {
        controller,
        token: session?.token,
        data,
        scenario: grading ? scenario : null,
        paid: grading ? meter.open(round.current) : null,
      })
      if (active.current !== controller) return
      if (grading) {
        verifiedReply(response, data, goals)
        balance(response.remaining_today)
        show(response.feedback)
      } else if (endpoint === 'session') balance(response.remaining_today)
      else {
        login(response)
        if (!outside.current) editor.current?.focus()
      }
    } catch (err) {
      if (active.current !== controller) return
      const message = err instanceof CoachError ? err.message : 'unavailable'
      if (message === 'session_expired') logout(true)
      if (message === 'daily_limit') balance(0)
      else if (err.remaining !== undefined) balance(err.remaining)
      else if (
        grading &&
        ['offline', 'catalog_changed', 'request_expired', 'invalid_request', 'minute_limit'].includes(message)
      )
        balance(session.remaining_today)
      warn(message)
    } finally {
      if (active.current === controller) {
        active.current = null
        wait('')
      }
    }
  }
  const issue = error || (expired ? 'session_expired' : '')
  const uncertain = [
    'cancelled',
    'network',
    'timeout',
    'duplicate',
    'invalid_feedback',
    'refused',
    'incomplete',
    'unavailable',
  ].includes(issue)
  const logged = session ? 'ログイン中' : '未ログイン'
  return (
    <section className="coach" aria-label="AI添削" data-exercise={id}>
      <button
        type="button"
        ref={toggle}
        className="coachToggle"
        aria-expanded={open}
        aria-controls={uid}
        onClick={() => setOpen(!open)}
      >
        <PenLine size={19} />
        <strong>AI添削</strong>
        <span>{demo ? 'デモ' : '任意'}</span>
        <small aria-live="polite">{pending ? '待機中' : result ? '添削結果' : '文字で練習'}</small>
        <ChevronDown size={17} />
      </button>
      <div id={uid} hidden={!open} className="coachBody">
        <div className="coachAccount">
          <span role="status">
            <ShieldCheck size={16} />
            {logged}
            {session &&
              (pending === 'coach'
                ? '・添削中'
                : unlimited
                  ? '・添削回数の制限なし'
                  : session.remaining_today == null
                    ? '・残り未確認'
                    : '・本日あと' + session.remaining_today + '回')}
          </span>
          {session && !member && (
            <button type="button" onClick={leave}>
              ログアウト
            </button>
          )}
        </div>
        {session &&
          pending !== 'coach' &&
          (session.remaining_today == null || session.remaining_today === 0) && (
            <div className="coachBalance">
              {session.remaining_today === 0 && <p>{messages.daily_limit}</p>}
              <button disabled={!!pending} onClick={() => run('session')}>
                <RefreshCcw size={15} />
                残り回数を確認
              </button>
            </div>
          )}
        {!result && <Privacy priced={!!meter.read().sums} />}
        {!session && demo && (
          <div className="coachLogin">
            <button type="button" disabled={!!pending} onClick={() => run('demo')}>
              デモにログイン
            </button>
            <small>ログインだけでは回答は送信されません。</small>
          </div>
        )}
        {issue && issue !== 'daily_limit' && (
          <div role="alert" ref={warning} tabIndex={-1} className="coachWarning">
            {messages[issue]}
            {submitted &&
              uncertain &&
              !demo &&
              (unlimited
                ? ' すでに送信されている場合、再送すると追加料金が発生することがあります。'
                : ' 送信済みの場合、再送すると別の1回として数えられます。')}
          </div>
        )}
        {result ? (
          <Notes
            titleRef={title}
            feedback={result}
            goals={goals}
            answer={answer}
            retry={() => {
              onRetry()
              retrying.current = true
              show(null)
              edit('')
              warn('')
              confirm(false)
            }}
          />
        ) : (
          <>
            {demo && (
              <label className="coachScenario">
                デモの動作
                <select disabled={!!pending} value={scenario} onChange={(e) => simulate(e.target.value)}>
                  {demos.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="coachWrite" ref={block}>
              <div className="coachCount">
                <label htmlFor={uid + '-text'}>
                  自分の返事 <small>解説 {level}</small>
                </label>
                <small id={uid + '-count'} className={size > 400 ? 'over' : ''}>
                  {size} / 400 字
                </small>
              </div>
              <textarea
                ref={editor}
                id={uid + '-text'}
                lang="ja"
                rows={3}
                aria-describedby={uid + '-count'}
                aria-invalid={size > 400}
                value={answer}
                readOnly={pending === 'coach'}
                onChange={(e) => {
                  edit(e.target.value)
                  confirm(false)
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="日本語で入力・キーボードで音声入力"
              />
              {size > 400 && (
                <small role="alert" className="over">
                  400字以内にしてください。
                </small>
              )}
              {pending ? (
                <div className="coachWaiting">
                  <span role="status">
                    <LoaderCircle size={18} />
                    {pending === 'coach' ? '添削中…' : '確認中…'}
                  </span>
                  <button onClick={cancel}>キャンセル</button>
                </div>
              ) : (
                <>
                  <label className="coachConfirm">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!session || invalid}
                      onChange={(e) => confirm(e.target.checked)}
                    />
                    {demo || unlimited ? '送る内容を確認しました' : '送信内容を確認（1回分）'}
                  </label>
                  <button
                    type="button"
                    className="coachAction"
                    disabled={!ready}
                    onClick={() => run('coach')}
                  >
                    <Send size={16} />
                    AIに添削を頼む
                  </button>
                </>
              )}
            </div>
            <small className="coachFoot">録音は送りません。添削を使わずに自己評価もできます。</small>
          </>
        )}
        {submitted && !pending && <Cost round={round.current} place="inline" />}
      </div>
    </section>
  )
}
