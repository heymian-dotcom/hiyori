import { useEffect, useRef, useState } from 'react'
import { Headphones, Pause, Play, SkipBack, SkipForward, Mic, RotateCcw } from 'lucide-react'
import { Dialog, JP, Speed, Gloss, useApp } from '../ui'
import { Keep } from './common'
import { task } from './questions'

// Freeze the selection while the player is open. Removing a bookmark during
// playback must not move the playhead or make the current sentence disappear.
export function Playlist({ list, words }) {
  const { sound } = useApp()
  const [queue, set] = useState(null)
  return (
    <>
      <button
        className="outline playBank"
        disabled={!list.length}
        onClick={() => {
          sound.stop()
          set(list.slice())
        }}
      >
        <Headphones size={17} /> 連続再生
      </button>
      {queue && (
        <Dialog title="聞き流し" close={() => set(null)}>
          <Player queue={queue} words={words} close={() => set(null)} />
        </Dialog>
      )}
    </>
  )
}
function Player({ queue, words, close }) {
  const { train, sound } = useApp()
  const timer = useRef(null),
    serial = useRef(0)
  const [at, jump] = useState(0),
    [part, select] = useState(0),
    [status, show] = useState('ready')
  const [repeat, shadow] = useState(false),
    [cover, hide] = useState(false),
    [only, shorten] = useState(false)
  const running = status === 'playing' || status === 'gap'
  const item = queue[at]
  function cancel() {
    serial.current++
    clearTimeout(timer.current)
    sound.stop()
  }
  function stop() {
    cancel()
    show('ready')
  }
  useEffect(() => {
    function blur() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', blur)
    return () => {
      document.removeEventListener('visibilitychange', blur)
      cancel()
    }
  }, [])
  function run(i, h = only ? 1 : 0) {
    cancel()
    const token = serial.current
    const c = queue[i]
    jump(i)
    select(h)
    show('playing')
    const line = words ? (h ? c.example : c) : h ? c : c.prompt
    sound.play(line, {
      onError: () => show('error'),
      onEnd: () => {
        if (serial.current !== token) return
        if (h === 1 && i === queue.length - 1) {
          show('done')
          return
        }
        show('gap')
        timer.current = setTimeout(
          () => {
            if (serial.current !== token || document.hidden) return
            if (h === 0) run(i, 1)
            else run(i + 1)
          },
          repeat ? 3500 : 450,
        )
      },
    })
  }
  function row(line, j) {
    const title = words ? (j ? '例文' : '単語') : j ? 'B' : 'A'
    return (
      <div key={line.key} className={'playRow ' + (part === j ? 'currentClip' : '')}>
        <b>{title}</b>
        <div>
          {cover ? (
            <span className="maskedLine">・・・・・</span>
          ) : (
            <>
              <JP text={line.jp} id={line.key} mini={j === 1 || !words} />
              <Gloss>{line.zh}</Gloss>
            </>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="bankPlayer">
      <div className="row spread">
        <b>
          {item.level} ・ {at + 1} / {queue.length}
        </b>
        <Speed compact />
        <Keep c={item} />
      </div>
      <progress value={at * 2 + part + 1} max={queue.length * 2} />
      <div className="playSheet">
        {!only && row(words ? item : item.prompt, 0)}
        {row(words ? item.example : item, 1)}
      </div>
      <div className="playTransport">
        <button className="round" aria-label="前へ" disabled={at === 0} onClick={() => run(at - 1)}>
          <SkipBack size={20} />
        </button>
        <button
          className="primary playAudio"
          onClick={() => (running ? stop() : status === 'done' ? run(0) : run(at, part))}
        >
          {running ? (
            <>
              <Pause size={19} /> 停止
            </>
          ) : status === 'done' ? (
            <>
              <RotateCcw size={18} />
              最初から
            </>
          ) : (
            <>
              <Play size={19} />
              再生
            </>
          )}
        </button>
        <button
          className="round"
          aria-label="次へ"
          disabled={at === queue.length - 1}
          onClick={() => run(at + 1)}
        >
          <SkipForward size={20} />
        </button>
      </div>
      {status === 'error' ? (
        <p className="sHint" role="alert" lang="zh-HK">
          未能自動播放，請再撳「再生」繼續。
        </p>
      ) : (
        <p className="sHint listMessage" aria-live="polite">
          {status === 'gap' && repeat
            ? '今、声に出してみよう！'
            : status === 'done'
              ? '最後まで聞きました'
              : '連續播放目前清單，離開視窗會停止。'}
        </p>
      )}
      <div className="playOptions">
        <button
          aria-pressed={repeat}
          onClick={() => {
            stop()
            shadow(!repeat)
          }}
        >
          跟讀停頓
        </button>
        <button
          aria-pressed={only}
          onClick={() => {
            stop()
            select(only ? 0 : 1)
            shorten(!only)
          }}
        >
          {words ? '例文だけ' : '返事だけ'}
        </button>
        <button aria-pressed={cover} onClick={() => hide(!cover)}>
          字幕オフ
        </button>
      </div>
      <button
        className="sPlain ownTurn"
        onClick={() => {
          stop()
          close()
          train(words ? 'speak' : 'echo', item.level, [task(words ? 'recite' : 'talk', item.key)])
        }}
      >
        <Mic size={17} />
        この文を話してみる
      </button>
    </div>
  )
}
