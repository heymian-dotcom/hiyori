import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  KeyRound,
  LogIn,
  LogOut,
  MessageCircle,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { watchMember, enter, leave, hasPass, request, forget } from './auth.js'
import { scenes, index, plain, cities } from '../src/content'
import { nextStop, unlocked } from '../src/game'
import { useApp, Back, Gloss, Phrase, Sticker } from '../src/ui'
import './member.css'
export const memberEnabled = true
export { watchMember }

export function Membership({ close }) {
  const { member, go } = useApp()
  const [pending, busy] = useState(false)
  const [failed, error] = useState(false)
  async function activate() {
    if (pending) return
    error(false)
    busy(true)
    try {
      if (member) await leave()
      else await enter()
      close?.()
    } catch {
      error(true)
    } finally {
      busy(false)
    }
  }
  return (
    <section className="membership">
      <div className="row spread wrap">
        <b>
          <ShieldCheck size={19} /> {member ? 'Google でログイン中' : 'Google アカウント'}
        </b>
        <button className="outline" onClick={activate} disabled={pending}>
          {member ? <LogOut size={16} /> : <LogIn size={16} />}
          {pending ? 'しばらくお待ちください' : member ? 'ログアウト' : 'Google でログイン'}
        </button>
      </div>
      {failed && (
        <p role="alert" lang="zh-HK">
          未能完成。請用 Safari 或 Chrome 開啟、允許登入彈窗，再試一次。
        </p>
      )}
      <p lang="zh-HK">
        登入由 Google 同 Firebase Authentication 處理，Firebase
        會保留登入帳戶資料。遊戲唔另存姓名、電郵或對話。進度按帳戶分開留喺呢個瀏覽器，唔會自動搬移或同步。
      </p>
      <p lang="zh-HK">重新載入要再登入。訪客一樣可以玩全部關卡。AI 會話另需個人通行碼。</p>
      {member && close && (
        <button
          className="linkBtn"
          onClick={() => {
            close()
            go('chat')
          }}
        >
          <MessageCircle size={17} />
          AI 会話へ <ChevronRight size={17} />
        </button>
      )}
    </section>
  )
}
function NumberCard({ number }) {
  const [copied, set] = useState(false)
  return (
    <div className="goalBox">
      <b>旅人番号</b>
      <div className="row wrap">
        <code>{number}</code>
        <button
          className="tiny"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(number)
              set(true)
            } catch {
              set(false)
            }
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'コピー済み' : 'コピー'}
        </button>
      </div>
      <p lang="zh-HK">將上面嘅旅人編號私下交畀管理員，換取自己嘅 AI 通行碼。長按編號亦可複製。</p>
    </div>
  )
}
const errors = {
  pass: '呢個通行碼無效，或者屬於另一個帳戶。',
  google: '請先登出再用 Google 登入。',
  retry: '暫時連接唔到教練。請稍後再試。',
}

export function Chat() {
  const { member, go, profile: p, sound } = useApp()
  const [access, unlock] = useState(() => hasPass(member?.number))
  const [code, setCode] = useState('')
  const [scene, pick] = useState(() => nextStop(p).id)
  const [input, type] = useState('')
  const [pairs, setPairs] = useState([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const pending = useRef(null),
    tail = useRef(null)
  const s = index[scene]
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (pairs.length) tail.current?.scrollIntoView({ block: 'nearest' })
  }, [pairs])
  function reset() {
    pending.current?.abort()
    pending.current = null
    sound.stop()
    setPairs([])
    type('')
    fail('')
    wait(false)
    setCode('')
  }
  async function submit(e) {
    e.preventDefault()
    if (pending.current || !member) return
    const guest = input.trim(),
      pass = code.trim()
    if (access ? !guest : !pass) return
    const controller = new AbortController()
    pending.current = controller
    fail('')
    wait(true)
    setCode('')
    const timeout = setTimeout(() => controller.abort(), 31500)
    try {
      const turn = access
        ? {
            message: guest,
            scene,
            history: pairs.slice(-4).map(({ guest, reply }) => ({ guest, host: reply })),
          }
        : null
      const answer = await request({
        number: member.number,
        pass: access ? null : pass,
        turn,
        signal: controller.signal,
      })
      if (controller !== pending.current) return
      if (!access) unlock(true)
      else {
        setPairs([...pairs.slice(-15), { ...answer, guest }])
        type('')
      }
    } catch (ex) {
      if (controller !== pending.current) return
      if (!hasPass(member.number)) unlock(false)
      fail(errors[ex.message] || errors.retry)
    } finally {
      clearTimeout(timeout)
      if (controller === pending.current) {
        pending.current = null
        wait(false)
      }
    }
  }
  return (
    <div className="narrow">
      <div className="lessonTop">
        <Back onClick={() => go('map')} />
      </div>
      <section className="paper chat">
        <h1>
          <MessageCircle size={25} /> 旅の AI 会話
        </h1>
        {!member ? (
          <Membership />
        ) : !access ? (
          <>
            <NumberCard number={member.number} />
            <form onSubmit={submit} autoComplete="off">
              <label>
                個人 AI 通行碼
                <input
                  type="password"
                  value={code}
                  placeholder="TB1-…"
                  autoComplete="off"
                  spellCheck="false"
                  maxLength={60}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={busy}
                />
              </label>
              <small lang="zh-HK">
                只限管理員派發嘅旅遊版通行碼。請勿輸入 OpenAI API Key、Google 密碼或公司邀請碼。
              </small>
              <button className="primary wide" disabled={!code.trim() || busy}>
                <KeyRound size={18} />
                {busy ? '確認中…' : 'コードを確認'}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="row chatControls wrap">
              <button className="tiny" onClick={reset}>
                <Trash2 size={16} />
                会話を消す
              </button>
              <button
                className="tiny"
                onClick={() => {
                  reset()
                  forget()
                  unlock(false)
                }}
              >
                コードを忘れる
              </button>
            </div>
            <label>
              解放した場面
              <select
                value={scene}
                onChange={(e) => {
                  reset()
                  pick(e.target.value)
                }}
              >
                {scenes
                  .filter((v) => unlocked(p, v))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {cities[v.city]} ・ {v.level} ・ {plain(v.location)} {v.title}
                    </option>
                  ))}
              </select>
            </label>
            <div className="row">
              <Sticker n={s.icon} size={64} />
              <b lang="zh-HK">{s.goal}</b>
            </div>
            <div className="exchange">
              <div>
                <b>{s.host}</b>
                <Phrase line={s.lines[0]} />
              </div>
              {pairs.map((pair, i) => (
                <React.Fragment key={i}>
                  <div className="myLine">
                    <b>あなた</b>
                    <p>{pair.guest}</p>
                  </div>
                  <div>
                    <b>{s.host} ・ AI</b>
                    <p>{pair.reply}</p>
                    <Gloss>{pair.meaning}</Gloss>
                    <details>
                      <summary>言い方のヒント</summary>
                      <p>{pair.natural}</p>
                      <p lang="zh-HK">{pair.tip}</p>
                    </details>
                  </div>
                </React.Fragment>
              ))}
            </div>
            <form onSubmit={submit} ref={tail}>
              <label>
                日本語で答えてみよう
                <textarea
                  rows={3}
                  value={input}
                  maxLength={320}
                  onChange={(e) => type(e.target.value)}
                  disabled={busy}
                  autoComplete="off"
                />
              </label>
              <small lang="zh-HK">
                只會將場景同最近幾輪對話交畀
                OpenAI。服務商可能按政策保留短期安全紀錄。請勿輸入姓名、訂單號碼或其他私隱。回應係模擬練習，實際安排請向職員確認。
              </small>
              <button className="primary wide" disabled={!input.trim() || busy}>
                {busy ? '返事を待っています…' : '送信する'}
                <Send size={17} />
              </button>
            </form>
          </>
        )}
        {error && (
          <p role="alert" lang="zh-HK">
            {error}
          </p>
        )}
        <button className="linkBtn wide" onClick={() => go('map')}>
          通常の練習へ <ArrowRight size={18} />
        </button>
      </section>
    </div>
  )
}
