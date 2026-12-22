import React, { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { CloudOff, RotateCw } from 'lucide-react'
import { Context, Modal, stopSound, useStudy } from './ui'
import { Welcome } from './welcome'
import { messages, Backup } from './profiles'
import { emptyProfile } from './study'
import { availableLegacy, guestKey, profileData, saveQueue } from './progress'
import { hasLocal } from './privateSave'
import { groupPrefix } from './groupLink'
import { members } from 'virtual:hiyori-coach'

export const route = () => location.hash.slice(1) || 'play'
const entrance = (path) => path.split('/')[0] === 'play'
function replaceRoute(path) {
  try {
    history.replaceState(null, '', '#' + path)
  } catch {
    location.hash = path
  }
  window.scrollTo(0, 0)
}

function readGuest() {
  try {
    return profileData(JSON.parse(sessionStorage.getItem(guestKey)))
  } catch {
    return null
  }
}
function clearGuest() {
  try {
    sessionStorage.removeItem(guestKey)
  } catch {
    /* Storage may be unavailable in private browsing. */
  }
}
function makeGuest(path) {
  const n1 = path.split('/').some((part) => part.toLowerCase() === 'n1')
  return {
    name: 'ゲスト',
    kind: 'guest',
    profile: readGuest() || { ...emptyProfile(), level: n1 ? 'N1' : 'N5' },
    save(p) {
      try {
        sessionStorage.setItem(guestKey, JSON.stringify(profileData(p)))
      } catch (err) {
        throw Error(err.message === 'invalid_progress' ? 'invalid_progress' : 'storage')
      }
    },
  }
}
function initialSession() {
  const path = route()
  // Public exercise links may open a trial. A fragment never identifies or unlocks a learner.
  if (
    !entrance(path) &&
    (readGuest() || ((!members || members.demo) && !hasLocal() && !availableLegacy().length))
  )
    return makeGuest(path)
  return null
}

export function Entrance({ Game }) {
  const [account, setAccount] = useState(initialSession)
  const [path, setPath] = useState(route)
  const [banner, notice] = useState('')
  const [pendingGuest, hold] = useState(readGuest)
  const owner = useRef(account)
  useLayoutEffect(() => {
    // Read the invitation only into the current entry screen. A reload, generic
    // share or logout must never reproduce a shared registration credential.
    if (!account && path.startsWith(groupPrefix) && route() === path) replaceRoute('play')
  }, [path, account])
  useEffect(() => {
    if (account) return
    const changed = () => setPath(route())
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [account])
  function open(person, message = '') {
    const to = entrance(path)
      ? path.split('/').some((s) => s.toLowerCase() === 'n1')
        ? 'cases/n1'
        : 'home'
      : path
    if (person.kind === 'guest') {
      try {
        person.save(person.profile)
      } catch {
        message = messages.storage
      }
    } else clearGuest()
    hold(null)
    notice(message)
    owner.current = person
    replaceRoute(to)
    setPath(to)
    setAccount(person)
  }
  function leave(reason = '', trial = null) {
    const current = owner.current
    if (!current) return
    owner.current = null
    stopSound()
    if (!trial) clearGuest()
    hold(trial)
    const next = entrance(route()) ? route() : 'play'
    replaceRoute(next)
    setPath(next)
    notice(reason)
    setAccount(null)
    current.close?.().catch(() => {
      if (!owner.current && !reason) notice(messages.logout_failed)
    })
  }
  if (account) return <Game account={account} leave={leave} welcome={banner} />
  return (
    <Context.Provider value={{ user: 'Amanda' }}>
      <Welcome
        key={path}
        {...{ path, open, banner, pendingGuest }}
        guest={() => open(makeGuest(path))}
        ordinary={() => setPath('play')}
      />
    </Context.Provider>
  )
}

export function useLearner(account, leave) {
  const [p, setProfile] = useState(account.profile)
  const latest = useRef(account.profile)
  const [status, report] = useState('saved')
  const [failure, show] = useState(false)
  const [closing, wait] = useState(false)
  const [soon, remind] = useState(false)
  const [queue] = useState(() => saveQueue(account.save, report, account.recovery))
  const ended = useRef(false)
  const expire = () => {
    if (ended.current) return
    ended.current = true
    const pending = queue.dirty()
    queue.close()
    leave(messages.session_expired + (pending ? ' 保存できなかった変更があります。' : ''))
  }
  const lock = async (expired = false, trial = false) => {
    if (ended.current) return
    if (expired) {
      expire()
      return
    }
    wait(true)
    try {
      if (account.kind !== 'guest') await queue.flush()
      if (ended.current) return
      ended.current = true
      queue.close()
      leave('', trial ? p : null)
    } catch {
      wait(false)
      show(true)
    }
  }
  function discard() {
    ended.current = true
    queue.discard()
    leave('保存されている最後の記録から再開できます。')
  }
  useEffect(() => {
    if (status === 'session_expired') expire()
  }, [status])
  useEffect(() => {
    const guest = account.kind === 'guest'
    let timeout, warning
    function timer() {
      clearTimeout(timeout)
      clearTimeout(warning)
      if (guest) return
      const ttl = account.ticket ? Date.parse(account.ticket.expires_at) - Date.now() : 30 * 60 * 1000
      if (account.ticket) warning = setTimeout(() => remind(true), Math.max(0, ttl - 120000))
      timeout = setTimeout(expire, Math.max(0, ttl))
    }
    timer()
    function onUnload(e) {
      if (queue.dirty() && !guest) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    function hide() {
      if (ended.current || guest) return
      ended.current = true
      queue.close()
      leave()
    }
    function resume(e) {
      if (e.persisted && !guest) hide()
    }
    const activity = () => {
      if (!account.ticket) timer()
      else if (Date.parse(account.ticket.expires_at) <= Date.now()) expire()
    }
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', resume)
    window.addEventListener('pointerdown', activity)
    window.addEventListener('keydown', activity)
    window.addEventListener('focus', activity)
    return () => {
      clearTimeout(timeout)
      clearTimeout(warning)
      window.removeEventListener('beforeunload', onUnload)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('pointerdown', activity)
      window.removeEventListener('keydown', activity)
      window.removeEventListener('focus', activity)
      queue.close()
    }
  }, [])
  // A change that follows a slow request is given as a function, so it builds on
  // the record as it is then and not as it was when the request was sent.
  function update(change) {
    if (ended.current || closing) return
    const profile = typeof change === 'function' ? change(latest.current) : change
    latest.current = profile
    setProfile(profile)
    queue.put(profile)
  }
  return {
    p,
    account,
    status,
    update,
    lock,
    flush: queue.flush,
    sync: { failure, show, discard, closing, soon },
  }
}

export function SyncAlert() {
  const {
    status,
    account,
    lock,
    flush,
    sync: { failure, show, closing, soon, discard },
  } = useStudy()
  const unsaved = status !== 'saved' && status !== 'saving'
  const [read, dismiss] = useState(false)
  const message = messages[status] || messages.network
  async function retry() {
    try {
      await flush(true)
      show(false)
    } catch {
      /* Keep the unconfirmed snapshot for another retry. */
    }
  }
  if (closing)
    return (
      <div className="syncNotice" role="status">
        保存しています…
      </div>
    )
  if (failure)
    return (
      <Modal title="まだ保存できていません" close={() => show(false)}>
        <p role="alert">{message}</p>
        {account.kind === 'cloud' && (
          <p>
            {account.recovery?.cached
              ? 'この端末に暗号化した控えがあります。同じブラウザで再ログインすると確認できます。'
              : '画面を閉じずに、保存を再試行するか、暗号化した記録をダウンロードしてください。'}
          </p>
        )}
        {status !== 'progress_changed' && (
          <button className="secondary retrySave" onClick={retry} disabled={status === 'saving'}>
            <RotateCw size={17} /> 保存を再試行
          </button>
        )}
        <Backup force />
        <button className="gateTransfer" onClick={discard}>
          未保存の変更を破棄して終了
        </button>
      </Modal>
    )
  if (unsaved)
    return (
      <div className="syncNotice" role="alert">
        <CloudOff size={18} />
        <span>{message}</span>
        <button onClick={() => show(true)}>確認</button>
      </div>
    )
  if (account.behind && !read)
    return (
      <div className="syncNotice" role="status">
        <CloudOff size={18} />
        <span>
          {account.recovery?.cached
            ? '新しいコースと分野別の復習の記録は、サーバーの更新までこの端末に暗号化して保存します。'
            : '新しいコースと分野別の復習の記録は、まだ保存できていません。画面を閉じる前にバックアップを取ってください。'}
          <small lang="zh-HK">
            {account.recovery?.cached
              ? '新課程同分項溫習嘅進度會等管理員更新伺服器先同步，請用返呢部機同瀏覽器登入。舊有進度照常同步。'
              : '呢部機儲唔到新課程進度。請喺頭像設定下載加密備份。'}
          </small>
        </span>
        <button onClick={() => dismiss(true)}>OK</button>
      </div>
    )
  return soon ? (
    <div className="syncNotice" role="status">
      まもなくログインの有効期限が切れます。<button onClick={() => lock()}>保存して終了</button>
    </div>
  ) : null
}
