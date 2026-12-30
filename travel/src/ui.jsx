import { createContext, useContext, useRef, useEffect, useState } from 'react'
import {
  Volume2,
  Square,
  Mic,
  Bookmark,
  Pause,
  Turtle,
  X,
  Star,
  Check,
  ChevronLeft,
  Gauge,
} from 'lucide-react'
import { parts, plain } from './content'
import { latin } from './search'
export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)
export const two = (n) => String(n).padStart(2, '0')
export function Sticker({ n, size, className = '' }) {
  return (
    <i
      aria-hidden="true"
      className={'sticker ' + className}
      style={{
        '--size': size ? size + 'px' : undefined,
        backgroundPosition: ((n % 4) * 100) / 3 + '% ' + (Math.floor(n / 4) * 100) / 3 + '%',
      }}
    />
  )
}
export function Shiba() {
  return <img className="shiba" alt="" src="./images/shiba.webp" />
}
export function JP({ text, id, ruby, mini = false }) {
  const { profile: p } = useApp()
  const show = ruby ?? p.prefs.ruby
  const tokens = text.replaceAll('／', '').split(parts)
  return (
    <span lang="ja" className={'jp ' + (mini ? 'mini' : '')}>
      {tokens.map((t, i) =>
        i % 3 === 0 ? (
          t
        ) : i % 3 === 1 ? (
          show ? (
            <ruby key={i}>
              {t}
              <rt>{tokens[i + 1]}</rt>
            </ruby>
          ) : (
            t
          )
        ) : null,
      )}
      {p.prefs.latin && id && latin[id] && (
        <small className="latin" lang="ja-Latn">
          {latin[id]}
        </small>
      )}
    </span>
  )
}
export function Gloss({ children, start, always = false }) {
  const { profile: p } = useApp()
  const [open, set] = useState(false)
  if (!children) return null
  if (always || (start ?? p.prefs.zh))
    return (
      <span lang="zh-HK" className="translation">
        {children}
      </span>
    )
  return (
    <span className="gloss">
      <button type="button" className="tiny" aria-expanded={open} onClick={() => set(!open)}>
        中文 {open ? '−' : '＋'}
      </button>
      {open && (
        <span lang="zh-HK" className="translation">
          {children}
        </span>
      )}
    </span>
  )
}
export function useAudio(notify, speed) {
  const [active, setActive] = useState(''),
    ref = useRef(null),
    speedRef = useRef(speed)
  function stop() {
    const el = ref.current
    ref.current = null
    if (el) {
      el.onended = el.onerror = null
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
    setActive('')
  }
  function play(target, { slow = false, onHeard, onEnd, onError } = {}) {
    const { key, url } = target
    const name = key + (slow ? '-slow' : '')
    const toggle = ref.current?.soundName === name
    stop()
    if (toggle) return
    setActive(name)
    const player = new Audio(url || './audio/' + key + '.mp3')
    ref.current = player
    player.soundName = name
    player.slow = slow
    player.playbackRate = slow ? Math.min(0.75, speedRef.current * 0.8) : speedRef.current
    const fail = () => {
      if (ref.current !== player) return
      ref.current = null
      setActive('')
      onError?.()
      notify(url ? '録音を再生できません。' : '音声を読み込めません。通信を確認してください。')
    }
    player.onerror = fail
    player.onplaying = () => {
      if (player === ref.current) onHeard?.()
    }
    player.onended = () => {
      if (player === ref.current) {
        ref.current = null
        setActive('')
        onEnd?.()
      }
    }
    player.play().catch(fail)
  }
  useEffect(() => {
    speedRef.current = speed
    if (ref.current) ref.current.playbackRate = ref.current.slow ? Math.min(0.75, speed * 0.8) : speed
  }, [speed])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  return { active, play, stop }
}
export function Sound({
  line,
  label,
  slow = false,
  primary = false,
  heard,
  iconOnly = false,
  stopLabel = '再生を停止',
}) {
  const { sound, profile } = useApp()
  const playing = sound.active === line.key + (slow ? '-slow' : '')
  const Icon = playing ? Pause : slow ? Turtle : Volume2
  const rate = Math.round(Math.min(0.75, profile.prefs.speed * 0.8) * 100) / 100
  const title = playing ? stopLabel : label || (slow ? rate + '×' : '聞く')
  return (
    <button
      type="button"
      className={
        'sound ' +
        (primary ? 'audioPrimary ' : '') +
        (playing ? 'playing ' : '') +
        (iconOnly ? 'round' : '')
      }
      aria-label={iconOnly ? title + ' ' + (line.jp ? plain(line.jp) : '') : title}
      onClick={() => sound.play(line, { slow, onHeard: heard })}
    >
      <Icon size={primary ? 23 : 19} strokeWidth={2.4} />
      {!iconOnly && title}
    </button>
  )
}
export function Speed({ compact = false }) {
  const { profile: p, pref } = useApp()
  const range = Array.from({ length: 21 }, (_, i) => (i + 10) / 20)
  return (
    <label className={'speed ' + (compact ? 'compact' : '')}>
      <Gauge size={17} />
      {p.prefs.speed}×
      <select
        aria-label="再生速度"
        value={p.prefs.speed}
        onChange={(e) => pref({ speed: +e.target.value })}
      >
        {range.map((v) => (
          <option key={v} value={v}>
            {v}×
          </option>
        ))}
      </select>
    </label>
  )
}
export function Save({ line }) {
  const { profile: p, update, notify } = useApp(),
    kept = p.saved.includes(line.key)
  return (
    <button
      type="button"
      aria-label={kept ? '保存を取り消す' : 'フレーズを保存'}
      aria-pressed={kept}
      className={'save round ' + (kept ? 'kept' : '')}
      onClick={() => {
        update({ ...p, saved: kept ? p.saved.filter((k) => k !== line.key) : [line.key, ...p.saved] })
        notify(kept ? '保存を取り消しました' : 'フレーズ帳に保存しました')
      }}
    >
      <Bookmark size={20} fill={kept ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Phrase({ line, extra, saved = true, translation, full = false }) {
  return (
    <div className={'phrase ' + (full ? 'full' : '')}>
      <div className="phraseCopy">
        {extra}
        <JP id={line.key} text={line.jp} />
        <Gloss always={translation}>{line.zh}</Gloss>
      </div>
      <div className="row smallGap">
        <Sound line={line} iconOnly />
        {full && <Sound line={line} slow />}
        {saved && <Save line={line} />}
      </div>
    </div>
  )
}
export function Recorder({ phase }) {
  const { sound, settings } = useApp()
  const r = useRef(),
    alive = useRef(true),
    timer = useRef(),
    [status, set] = useState('idle'),
    [clip, setClip] = useState(null),
    [sec, tick] = useState(0)
  // Do not start recording if permission arrives after a dialog, navigation
  // or app switch interrupted the attempt.
  const attempt = useRef(0)
  const stop = () => {
    attempt.current++
    clearInterval(timer.current)
    const rec = r.current
    if (rec?.state === 'recording') rec.stop()
    rec?.stream.getTracks().forEach((t) => t.stop())
  }
  useEffect(() => {
    alive.current = true
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      alive.current = false
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip)
    },
    [clip],
  )
  useEffect(() => {
    if ((settings || sound.active) && (status === 'pending' || status === 'recording')) stop()
  }, [settings, sound.active, status])
  // End a take before showing answer choices or a model. Keep the clip for comparison.
  useEffect(() => {
    if (phase) stop()
  }, [phase])
  async function record() {
    sound.stop()
    const id = ++attempt.current
    set('pending')
    let stream
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error()
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current || document.hidden || attempt.current !== id) {
        stream.getTracks().forEach((t) => t.stop())
        if (alive.current) set('idle')
        return
      }
      const rec = new MediaRecorder(stream),
        chunks = []
      r.current = rec
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      rec.onstop = () => {
        clearInterval(timer.current)
        stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) return
        if (chunks.length) {
          setClip(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })))
          set('idle')
        } else set('error')
      }
      rec.onerror = () => {
        stop()
        set('error')
      }
      rec.start()
      setClip(null)
      set('recording')
      tick(0)
      let elapsed = 0
      timer.current = setInterval(() => {
        tick(++elapsed)
        if (elapsed >= 30) stop()
      }, 1000)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      if (alive.current) set(id === attempt.current ? 'error' : 'idle')
    }
  }
  return (
    <div className="recorder">
      <div className="row wrap">
        {status === 'recording' ? (
          <button type="button" className="recording" onClick={stop}>
            <Square fill="currentColor" size={15} />
            録音を止める {sec}s
          </button>
        ) : (
          <button type="button" className="outline" onClick={record} disabled={status === 'pending'}>
            <Mic size={17} />
            {status === 'pending' ? 'マイクの確認中…' : clip ? '録り直す' : '録音する'}
          </button>
        )}
        {clip && <Sound line={{ key: clip, url: clip }} label="自分の声" />}
      </div>
      <small>
        {status === 'error'
          ? 'マイクが使えません。録音せずに続けられます。'
          : '録音は任意・最長30秒。この画面だけで再生できます。'}
      </small>
    </div>
  )
}
export function Stars({ n = 0 }) {
  return (
    <span className="stars" aria-label={n + ' / 3'}>
      {[1, 2, 3].map((i) => (
        <Star
          size={16}
          key={i}
          strokeWidth="1.8"
          stroke={i <= n ? '#cf8316' : '#b9b4a9'}
          fill={i <= n ? '#ffbf43' : '#f3efe8'}
        />
      ))}
    </span>
  )
}
export function Dialog({ children, close, title }) {
  const el = useRef()
  useEffect(() => {
    const d = el.current
    d.showModal()
    document.body.classList.add('blocked')
    return () => {
      d.close()
      document.body.classList.remove('blocked')
    }
  }, [])
  return (
    <dialog
      ref={el}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="sheet">
        <div className="dialogTop">
          <h2>{title}</h2>
          <button type="button" className="round" aria-label="閉じる" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Back({ onClick, label = '旅のマップに戻る' }) {
  return (
    <button type="button" className="back" onClick={onClick}>
      <ChevronLeft size={19} />
      {label}
    </button>
  )
}
export function CheckMark({ yes }) {
  return <i className={'tick ' + (yes ? 'on' : '')}>{yes && <Check size={13} strokeWidth={3.5} />}</i>
}
