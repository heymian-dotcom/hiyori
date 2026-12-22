import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Volume2, Bookmark, Square, X, Gauge, Minus, Plus } from 'lucide-react'
import {
  getPrefs,
  roundSpeed,
  setPrefs,
  slowSpeed,
  speedLabel,
  speedPresets,
  speedRange,
  usePrefs,
  wantsChinese,
  watchPrefs,
} from './prefs'
import { readings } from './readings'
import { romaji } from './romaji'

export const Context = createContext(null)
export const useStudy = () => useContext(Context)
export const art = (id) => window.HIYORI?.[id + '.webp'] || './art/' + id + '.webp'
export const audioUrl = (id) => window.HIYORI?.[id + '.mp3'] || './voice/' + id + '.mp3?v=3'
export const resolve = (text, user) => text.replace('{name}', user === 'Amanda' ? 'アマンダ' : 'アイリス')
export function Art({ id, ...rest }) {
  return <img src={art(id)} alt="" draggable="false" {...rest} />
}
export function Fire({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 30" fill="none" aria-hidden="true">
      <path
        d="M13.3 1.7c.1-.9 1-1.3 1.8-.8 3.4 2.1 6.3 7.3 5.8 11.1 1.3-.7 2.1-1.8 2.5-2.7.2-.5.9-.4 1.2 0 5.5 9.2.4 19.2-10.6 19.2C3.6 28.5-1.8 18.3 4 9.1c.4-.6 1.1-.5 1.4.1.6 1.2 1.3 2.1 2.5 2.7C8 7.1 13.2 5.6 13.3 1.7Z"
        fill="#ff6537"
      />
      <path
        d="M13 11c.4-.6 1.1-.7 1.6-.1 1.9 2 5.9 5.7 5.9 10.1 0 4.2-2.9 7-6.6 7S7 25.3 7 21.6c0-2.4 1.2-5.1 1.9-5.4.7-.3 1.3 1.7 2 1.1.8-.7 1-4.7 2.1-6.3Z"
        fill="#ffbe36"
      />
      <path
        d="M14 19s3.3 3.1 3.3 5.3c0 2-1.3 3.5-3.4 3.5-2 0-3.2-1.4-3.2-3.4 0-2.1 3.3-5.4 3.3-5.4Z"
        fill="#fff5a2"
      />
    </svg>
  )
}
export function Star({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M10.1 2.6q1.9-3.1 3.8 0l2.2 4.6 5.2.8q3.3.5 1.1 3.2l-3.8 3.7.9 5.2q.4 3.6-2.8 2L12 19.7l-4.7 2.4q-3.2 1.6-2.8-2l.9-5.2-3.8-3.7Q-.6 8.5 2.7 8l5.2-.8Z"
        fill="#ffcd35"
        stroke="#ffa423"
        strokeWidth="1.1"
      />
      <path d="M8 10l1.6-.3 2-4.2" stroke="#fff4a0" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  )
}
// Chinese and readings are on by default for beginners, one tap away for others.
export function useSupport() {
  const { p } = useStudy()
  return wantsChinese(usePrefs().support, p?.level)
}
export function Bilingual({ ja, zh }) {
  const support = useSupport()
  return (
    <>
      {ja}
      {support && zh && (
        <span className="zhSub" lang="zh-HK">
          {zh}
        </span>
      )}
    </>
  )
}
// Text written without readings borrows them from the generated list when the
// learner wants support. An explicit choice in the notebook always wins.
export function JP({ text, kana = true, strict = false, lang = 'ja' }) {
  const { user } = useStudy()
  const support = useSupport()
  const show = kana || (support && !strict)
  return (
    <span lang={lang}>
      {resolve((support && !strict && readings[text]) || text, user)
        .split(/([一-龥々]+\([ぁ-んー]+\))/g)
        .map((w, i) => {
          if (!w.includes('(')) return w
          const [k, reading] = w.slice(0, -1).split('(')
          return show ? (
            <ruby key={i}>
              {k}
              <rt>{reading}</rt>
            </ruby>
          ) : (
            k
          )
        })}
    </span>
  )
}
export function Romaji({ id }) {
  return usePrefs().romaji && romaji[id] ? (
    <span className="romaji" lang="ja-Latn">
      {romaji[id]}
    </span>
  ) : null
}
export const simple = (txt) => txt.replace(/\([^)]+\)/g, '')
export function Save({ t }) {
  const { p, update, notify } = useStudy()
  const on = p.saved.includes(t.id)
  return (
    <button
      className={'save iconBtn ' + (on ? 'active' : '')}
      aria-label={on ? '保存を解除' : 'フレーズを保存'}
      aria-pressed={on}
      onClick={() => {
        update({ ...p, saved: on ? p.saved.filter((x) => x !== t.id) : [...p.saved, t.id] })
        notify(on ? '保存を解除しました' : 'フレーズ帳に保存しました')
      }}
    >
      <Bookmark size={21} fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}

let player = null
const silence = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
const pace = (audio, rate) => {
  // Both values: loading the next clip resets the rate to the default one.
  audio.defaultPlaybackRate = audio.playbackRate = rate
  audio.preservesPitch = audio.webkitPreservesPitch = true
}
// Moving the speed control changes the sentence that is already playing.
watchPrefs(() => {
  if (player?.rate) pace(player.audio, player.rate())
})
let told = false
// The phone's own Japanese voice, for when a made-to-order recording is missing.
// Returns false where there is none.
function sayOnDevice(text, rate, done, notify) {
  const synth = window.speechSynthesis
  if (!synth || !window.SpeechSynthesisUtterance) return false
  const voices = synth.getVoices()
  const voice = voices.find((v) => /^ja/i.test(v.lang))
  if (voices.length && !voice) return false
  const line = new SpeechSynthesisUtterance(simple(text))
  line.lang = 'ja-JP'
  if (voice) line.voice = voice
  line.rate = rate
  // An iPhone stays silent when speech starts too long after the tap.
  const timer = setTimeout(() => {
    if (player !== own) return
    stopSound()
    notify?.('もう一度タップすると、端末の音声で読みます。 再撳一次，就會用手機把聲讀。')
  }, 1500)
  const own = {
    done,
    audio: {
      pause() {
        clearTimeout(timer)
        synth.cancel()
      },
    },
  }
  line.onstart = () => {
    clearTimeout(timer)
    if (player === own && !told && notify) {
      told = true
      notify('端末の音声で読んでいます。 AI 把聲暫時用唔到，而家係手機把聲。')
    }
  }
  line.onend = line.onerror = () => {
    clearTimeout(timer)
    if (player !== own) return
    player = null
    done()
  }
  player = own
  synth.cancel()
  synth.speak(line)
  return true
}
export function stopSound() {
  // Let go first. An iPhone reports the end of speech while it is being cancelled.
  const now = player
  player = null
  now?.audio.pause()
  now?.done()
}
// Call inside a tap, then hand over the clip once it is ready.
export function reserveSound(fallback = 1, notify) {
  stopSound()
  const audio = new Audio(silence)
  const rate = () => getPrefs().speed ?? fallback
  const own = { audio, rate, done() {} }
  player = own
  audio.play().catch(() => {})
  const play = (url) => {
    if (player !== own) return
    audio.src = url
    pace(audio, rate())
    audio.onended = () => {
      if (player === own) player = null
    }
    audio.play().catch(() => {})
  }
  play.instead = (err) => {
    if (player !== own) return
    stopSound()
    if (err?.text) sayOnDevice(err.text, rate(), own.done, notify)
  }
  return play
}
export function Play({
  t,
  sequence,
  promptsOnly = false,
  withReactions = false,
  part = 'a',
  slow = false,
  id,
  src,
  label,
  large,
  className = '',
  disabled = false,
  onStart,
  playOnMount = false,
}) {
  const { user, notify, p } = useStudy()
  const { speed } = usePrefs()
  const own = speed ?? p.speed ?? 1
  const [active, set] = useState(false)
  if (slow) label = speedLabel(slowSpeed(own))
  // Speech made on request arrives after the tap that asked for it.
  const lazy = t?.sound && !src ? () => t.sound(part) : null
  const voiceKey = (line, side) =>
    line.id + side + (side === 'a' && line.reply.includes('{name}') ? user : '')
  const keys = sequence
    ? sequence.flatMap((line) =>
        promptsOnly
          ? [voiceKey(line, 'q')]
          : [
              voiceKey(line, 'q'),
              voiceKey(line, 'a'),
              ...(withReactions && line.arc ? [voiceKey(line, 'r')] : []),
            ],
      )
    : [id || (lazy ? 'made-' + part : t ? voiceKey(t, part) : null)]
  const key = keys[0]
  const setOff = useCallback(() => set(false), [])
  useEffect(() => {
    if (playOnMount) play()
    return () => {
      if (player?.done === setOff) stopSound()
    }
  }, [key, src, t?.sound])

  const play = () => {
    stopSound()
    if (active) return
    const audio = new Audio(src || (lazy ? silence : audioUrl(key)))
    audio.onplaying = () => {
      if (player?.audio === audio) onStart?.()
    }
    // A learner's own recording always plays back as it was said.
    const rate = src
      ? null
      : () => {
          const base = getPrefs().speed ?? p.speed ?? 1
          return slow ? slowSpeed(base) : base
        }
    const spoken = lazy?.()
    // Known to be unavailable: speak right away, while the tap still counts.
    if (spoken?.text && sayOnDevice(spoken.text, rate(), setOff, notify)) return set(true)
    if (rate) pace(audio, rate())
    const finish = () => {
      if (player?.audio === audio) {
        set(false)
        player = null
      }
    }
    player = { audio, done: setOff, rate }
    let index = 0
    audio.onended = () => {
      if (player?.audio !== audio || (lazy && audio.src === silence)) return
      if (++index === keys.length) return finish()
      audio.src = audioUrl(keys[index])
      audio.play().catch(failed)
    }
    function failed() {
      if (player?.audio !== audio) return
      finish()
      notify('音声を再生できません。通信と端末の設定を確認してください。')
    }
    set(true)
    if (!lazy) return audio.play().catch(failed)
    // Starting with silence inside the tap keeps the element unlocked on iPhone.
    audio.play().catch(() => {})
    spoken
      .then((url) => {
        if (player?.audio !== audio) return
        audio.src = url
        pace(audio, rate())
        audio.play().catch(failed)
      })
      .catch((err) => {
        if (player?.audio !== audio) return
        if (err?.text) {
          audio.pause()
          if (sayOnDevice(err.text, rate(), setOff, notify)) return
        }
        if (!t.failed) return failed()
        // The service knows why there is no sound: say that instead.
        finish()
        t.failed(err)
      })
  }
  const Icon = active ? Square : Volume2
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={active ? '再生を停止' : label || (slow ? 'ゆっくり聞く' : '音声を聞く')}
      className={'sound ' + (active ? 'playing ' : '') + className}
      onClick={play}
    >
      <Icon size={large ? 32 : 19} strokeWidth={2.3} />
      {label && <span>{label}</span>}
    </button>
  )
}
export function Modal({ title, close, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const scrolling = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = scrolling
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  function onKeyDown(e) {
    if (e.key === 'Escape') return close()
    if (e.key !== 'Tab') return
    const items = [
      ...dialog.current.querySelectorAll('button:enabled,input:enabled,a[href],select:enabled,summary'),
    ].filter((el) => el.getClientRects().length)
    const first = items[0],
      last = items.at(-1)
    if (!first) return
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        ref={dialog}
        onKeyDown={onKeyDown}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="modal panel"
      >
        <div className="row">
          <h2>{title}</h2>
          <button className="iconBtn" aria-label="閉じる" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function SpeedPanel() {
  const { p } = useStudy()
  const { speed } = usePrefs()
  const value = speed ?? p.speed ?? 1
  const change = (n) => setPrefs({ speed: roundSpeed(n) })
  return (
    <div className="speedPanel">
      <div className="speedSlide">
        <button
          type="button"
          className="iconBtn"
          aria-label="遅くする"
          disabled={value <= speedRange.min}
          onClick={() => change(value - 0.05)}
        >
          <Minus size={20} />
        </button>
        <input
          type="range"
          aria-label="音声の速さ"
          aria-valuetext={speedLabel(value)}
          {...speedRange}
          value={value}
          onChange={(e) => change(Number(e.target.value))}
        />
        <button
          type="button"
          className="iconBtn"
          aria-label="速くする"
          disabled={value >= speedRange.max}
          onClick={() => change(value + 0.05)}
        >
          <Plus size={20} />
        </button>
        <output>{speedLabel(value)}</output>
      </div>
      <div className="speedPresets" role="group" aria-label="速さを選ぶ">
        {speedPresets.map((n) => (
          <button type="button" key={n} aria-pressed={value === n} onClick={() => change(n)}>
            {speedLabel(n)}
          </button>
        ))}
      </div>
      <div className="row">
        <Play id="intro" label="試しに聞く" />
        <small lang="zh-HK">
          播緊都可以即時調。所有課文、電話同 AI 語音一齊跟，設定留喺呢部機。
        </small>
      </div>
    </div>
  )
}
// The same control sits in the header, every exercise and every call.
export function SpeedButton() {
  const { p } = useStudy()
  const { speed } = usePrefs()
  const [open, set] = useState(false)
  const value = speed ?? p.speed ?? 1
  return (
    <>
      <button
        type="button"
        className="speedChip"
        aria-label={'音声の速さ　' + speedLabel(value)}
        onClick={() => set(true)}
      >
        <Gauge size={18} />
        {speedLabel(value)}
      </button>
      {open &&
        createPortal(
          <Modal title="音声の速さ" close={() => set(false)}>
            <SpeedPanel />
          </Modal>,
          document.body,
        )}
    </>
  )
}

// A translation is scoped to one phrase. Closing it leaves the exercise unchanged.
export function Help({ text, literal = false, quiet = false }) {
  const { user } = useStudy()
  const support = useSupport()
  const [chosen, toggle] = useState(null)
  const show = chosen ?? (support && !quiet)
  const lines = [text].flat().filter(Boolean)
  return (
    <div className="help">
      <button type="button" aria-expanded={show} onClick={() => toggle(!show)}>
        中文 {show ? '−' : '＋'}
      </button>
      {show && (
        <div lang="zh-HK">
          {lines.map((line, i) => (
            <p key={i}>{literal ? line : line.replaceAll('{name}', user)}</p>
          ))}
        </div>
      )}
    </div>
  )
}
