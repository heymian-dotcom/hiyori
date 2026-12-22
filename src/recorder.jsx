import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { Play, stopSound } from './ui'

// With onClip, the learner may choose to send a finished recording. Without it
// nothing leaves the page.
export default function Recorder({ onClip, action, busy }) {
  const [state, set] = useState('idle')
  const [clip, setClip] = useState(null)
  const [blob, keep] = useState(null)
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
  useEffect(() => {
    function pauseOnHide() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', pauseOnHide)
    return () => document.removeEventListener('visibilitychange', pauseOnHide)
  }, [])
  async function begin() {
    stopSound()
    set('pending')
    warn('')
    let stream
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('unsupp')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current || document.hidden) {
        if (alive.current) set('idle')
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
        if (data.length) {
          const recorded = new Blob(data, { type: r.mimeType })
          keep(recorded)
          setClip(URL.createObjectURL(recorded))
        } else warn('録音できませんでした。もう一度試すか、そのまま声に出しましょう。')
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
        warn('マイクが使えません。録音を許可するか、そのまま声に出して自己評価しましょう。')
      }
    }
  }
  return (
    <div className="recorder">
      <div className="recControls">
        {clip && <Play src={clip} label="録音を聞く" />}
        {state === 'recording' ? (
          <button className="mic recording" onClick={stop}>
            <Square fill="currentColor" size={16} />
            録音を止める · {time}s
          </button>
        ) : (
          <button className="mic" disabled={state === 'pending'} onClick={begin}>
            <Mic size={20} />
            {state === 'pending' ? 'マイクの許可を確認中…' : clip ? '録り直す' : '録音する'}
          </button>
        )}
        {onClip && clip && state === 'idle' && (
          <button className="primary compact" disabled={busy} onClick={() => onClip(blob)}>
            {action}
          </button>
        )}
      </div>
      <small>
        {error ||
          (clip
            ? '録音とお手本の間やイントネーションを比べましょう。'
            : state === 'recording'
              ? '録音は30秒まで'
              : onClip
                ? '録音は任意です。ボタンを押した時だけAIに送ります。'
                : '声に出してみましょう。録音は任意で、送信されません。')}
      </small>
    </div>
  )
}
