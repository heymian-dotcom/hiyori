// A push-to-talk recording of up to 30 seconds. The microphone closes as soon
// as the recording stops, the page is hidden or the screen changes.
import { useEffect, useRef, useState } from 'react'

export function useClip(limit = 30) {
  const [recording, set] = useState(false)
  const [seconds, tick] = useState(0)
  const active = useRef(null)
  function end() {
    const now = active.current
    if (!now) return Promise.resolve(null)
    clearInterval(now.timer)
    if (now.recorder.state === 'recording') now.recorder.stop()
    now.stream.getTracks().forEach((t) => t.stop())
    return now.done
  }
  useEffect(() => {
    const hide = () => document.hidden && end()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      end()
      active.current = null
    }
  }, [])
  async function start() {
    if (active.current) return
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error('unsupported')
    active.current = { recorder: { state: 'pending' }, stream: { getTracks: () => [] }, done: Promise.resolve(null) }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (err) {
      active.current = null
      throw err
    }
    if (!active.current || document.hidden) {
      active.current = null
      return stream.getTracks().forEach((t) => t.stop())
    }
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 })
    const data = []
    recorder.ondataavailable = (e) => e.data.size && data.push(e.data)
    const done = new Promise((resolve) => {
      recorder.onstop = () => resolve(data.length ? new Blob(data, { type: recorder.mimeType }) : null)
    })
    let count = 0
    const timer = setInterval(() => {
      tick(++count)
      if (count >= limit) end()
    }, 1000)
    active.current = { recorder, stream, timer, done }
    recorder.start()
    tick(0)
    set(true)
  }
  async function stop() {
    const blob = await end()
    active.current = null
    set(false)
    return blob
  }
  return { recording, seconds, start, stop }
}
