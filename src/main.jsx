import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Context, Modal, stopSound } from './ui'
import { dayKey, emptyProfile, streak } from './study'
import Home, { Header, pages } from './home'
import { Courses, Library, Achievements } from './pages'
import { Practice, Results } from './practice'
import './style.css'
import './classroom.css'
import './branch.css'
import { lessons } from './course'

const key = 'hiyori-v1'
const initial = { user: 'Amanda', Amanda: emptyProfile(), Iris: emptyProfile() }
function load() {
  try {
    return JSON.parse(localStorage.getItem(key)) || initial
  } catch {
    return initial
  }
}
function route() {
  return location.hash.slice(1) || 'home'
}
function App() {
  const [db, setDB] = useState(load)
  const [path, setPath] = useState(route)
  const [today, setToday] = useState(dayKey)
  const [message, setMessage] = useState('')
  const [pending, ask] = useState(null)
  const [result, setResult] = useState(null)
  const timer = useRef()
  const user = db.user,
    p = db[user]
  const [page, category, number] = path.split('/')
  const inPractice = page === 'practice' && p.record
  const viewingResult = page === 'result' && result
  const notify = (msg) => {
    setMessage(msg)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 2400)
  }
  function go(to) {
    stopSound()
    if (location.hash !== '#' + to) location.hash = to
    setPath(to)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function hash() {
      stopSound()
      ask(null)
      setPath(route())
      window.scrollTo(0, 0)
    }
    const check = () => setToday(dayKey())
    window.addEventListener('hashchange', hash)
    window.addEventListener('focus', check)
    const t = setInterval(check, 20000)
    return () => {
      clearInterval(t)
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('focus', check)
    }
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(db))
    } catch {
      notify('保存できません。ブラウザの保存設定を確認してください。')
    }
  }, [db])
  function update(profile) {
    setDB((current) => ({ ...current, [user]: profile }))
  }
  function switchUser(who) {
    setDB((current) => ({ ...current, user: who }))
    setResult(null)
    if (page !== 'courses') go('home')
    notify('こんにちは、' + who + '！')
  }
  function enter(record) {
    setResult(null)
    update({ ...p, record })
    ask(null)
    go('practice')
  }
  function start(round) {
    if (p.record) {
      if (
        p.record.kind === round.kind &&
        !!p.record.hard === !!round.hard &&
        p.record.lesson === round.lesson &&
        (round.kind === 'grammar' ||
          (round.steps.length === p.record.steps.length &&
            round.steps.every((s, i) => s.id === p.record.steps[i].id)))
      )
        enter(p.record)
      else ask(round)
    } else enter(round)
  }
  const value = { user, p, today, streak: streak(p.days, today), switchUser, update, start, notify, go }
  const regular = pages.some(([id]) => id === page) ? page : 'home'
  return (
    <Context.Provider value={value}>
      {inPractice ? (
        <Practice
          onExit={() => {
            go(
              lessons[p.record.lesson - 1]?.bank
                ? 'courses/bank'
                : p.record.classroom || p.record.kind === 'grammar'
                  ? 'courses/senpai'
                  : 'home',
            )
            notify('途中から再開できます。')
          }}
          onResult={(data) => {
            setResult(data)
            go('result')
          }}
        />
      ) : viewingResult ? (
        <Results result={result} />
      ) : (
        <>
          <Header page={regular} />
          <main className={'container ' + regular} key={user + regular}>
            {regular === 'courses' ? (
              <Courses category={category} number={Number(number)} />
            ) : regular === 'library' ? (
              <Library />
            ) : regular === 'achievements' ? (
              <Achievements />
            ) : (
              <Home />
            )}
          </main>
        </>
      )}
      <footer>
        音声合成　
        <a href="https://voicevox.hiroshiba.jp/nemo/term/" target="_blank" rel="noreferrer">
          VOICEVOX Nemo
        </a>
      </footer>
      {pending && (
        <Modal title="途中の練習があります" close={() => ask(null)}>
          <p>
            前回は {p.record.at + 1} / {p.record.steps.length}{' '}
            問目まで進みました。新しく始めると、途中の練習は上書きされます。
          </p>
          <div className="confirm">
            <button className="secondary" onClick={() => enter(pending)}>
              新しく始める
            </button>
            <button className="primary" onClick={() => enter(p.record)}>
              続きから
            </button>
          </div>
        </Modal>
      )}
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
