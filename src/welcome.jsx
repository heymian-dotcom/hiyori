import React, { useEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Check,
  Cloud,
  FileUp,
  LockKeyhole,
  UserRoundPlus,
  ShieldCheck,
  KeyRound,
  LoaderCircle,
  Smartphone,
  LogIn,
} from 'lucide-react'
import { Art, Help } from './ui'

import { members } from 'virtual:hiyori-coach'
import { emptyProfile } from './study'
import { cleanName, validName, validPassword, availableLegacy, legacySnapshot, speakers } from './progress'
import { loginLocal, signupLocal, restoreFile, hasLocal } from './privateSave'
import { messages, LevelSelect, Plan, Portraits } from './profiles'

const base = 'https://heymian-dotcom.github.io/hiyori/#play'

export function ShareLink({ advanced = false }) {
  const url = advanced ? base + '/N1' : base
  const [copied, setCopied] = useState(false)
  const [fallback, show] = useState(false)
  const input = useRef(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      show(true)
      requestAnimationFrame(() => input.current?.select())
    }
  }
  return (
    <div className="shareLink">
      <button onClick={copy} className="link">
        {copied ? <Check size={17} /> : <Copy size={17} />}
        {copied ? 'コピーしました' : advanced ? 'N1の共有リンクをコピー' : '共有リンクをコピー'}
      </button>
      {fallback && (
        <input
          type="text"
          readOnly
          aria-label="共有リンク"
          ref={input}
          value={url}
          onFocus={(e) => e.target.select()}
        />
      )}
    </div>
  )
}

export function Welcome({ path, open, guest, banner, pendingGuest }) {
  const [, player, suffix] = path.split('/')
  const advanced = [player, suffix].some((part) => part?.toLowerCase() === 'n1')
  const named = speakers.find((name) => name.toLowerCase() === player?.toLowerCase())
  const localProfiles = hasLocal()
  const legacy = availableLegacy()
  const [screen, setScreen] = useState('welcome')
  const [cloud, setCloud] = useState(!!members)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [initial, setInitial] = useState({
    ...emptyProfile(),
    level: advanced ? 'N1' : 'N4',
    avatar: named || 'shiba',
    speaker: named || 'Amanda',
  })
  const [source, select] = useState(pendingGuest ? 'guest' : 'new')
  const [draft, stage] = useState(null)
  const suggested = named || ''
  const inviteField = useRef()
  const title = useRef()
  const active = useRef(true)
  const isNew = screen === 'create'
  const comeBack = screen === 'login'
  const enrolling = isNew || screen === 'setup'
  useEffect(
    () => () => {
      active.current = false
    },
    [],
  )
  useEffect(() => {
    window.scrollTo(0, 0)
    if (screen !== 'welcome') title.current?.focus({ preventScroll: true })
  }, [screen])
  function change(to, online = !!members) {
    warn('')
    setCloud(online)
    setScreen(to)
    if (to === 'welcome') {
      draft?.close?.().catch(() => {})
      stage(null)
      select(pendingGuest ? 'guest' : 'new')
    }
  }
  async function getDemo() {
    if (busy) return
    wait(true)
    warn('')
    try {
      inviteField.current.value = await members.invite()
    } catch {
      warn(messages.network)
    } finally {
      wait(false)
    }
  }
  async function saveFirst(person, profile, moved) {
    if (!person.profile) {
      try {
        await person.save(profile)
        person.profile = profile
      } catch (err) {
        stage(person)
        setScreen('setup')
        throw err
      }
    }
    let message = ''
    if (moved) {
      try {
        moved.finish()
      } catch {
        message = messages.legacy_changed
      }
    }
    if (active.current) open(person, message)
    else person.close?.().catch(() => {})
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const fields = e.currentTarget.elements
    warn('')
    wait(true)
    const name = cleanName(fields.userName?.value || '')
    const pass = fields.secret?.value
    let registering = false
    try {
      if (screen !== 'setup') {
        if (!validName(name) || !validPassword(pass)) throw Error('invalid_registration')
        if (isNew && fields.again.value !== pass) throw Error('mismatch')
      }
      if (comeBack) {
        const person = cloud ? await members.enter(name, pass) : await loginLocal(name, pass)
        if (!active.current) {
          person.close?.().catch(() => {})
          return
        }
        if (person.profile) {
          open(person)
          return
        }
        stage(person)
        change('setup', true)
        return
      }
      let moved = null
      let profile = initial
      if (speakers.includes(source)) {
        moved = legacySnapshot(source)
        profile = moved.profile
      } else if (source === 'guest') profile = pendingGuest
      else if (source === 'file') {
        const file = fields.backup.files[0]
        if (!file || file.size > 1_000_000) throw Error('invalid_backup')
        const decoded = await restoreFile(await file.text(), fields.unlock.value)
        profile = decoded.profile
      } else if (source === 'device') {
        profile = (await loginLocal(fields.localName.value, fields.unlock.value)).profile
      }
      if (!active.current) return
      let person = draft
      if (screen !== 'setup') {
        const invite = cloud ? inviteField.current.value.trim() : ''
        if (cloud && !/^[\w-]{24}$/.test(invite)) throw Error('invalid_invite')
        registering = cloud
        person = cloud ? await members.enter(name, pass, invite) : await signupLocal(name, pass, profile)
        registering = false
        if (cloud && person.profile) {
          // An operator-authorized password reset always retains existing progress.
          if (active.current) open(person, 'パスワードを更新しました。前の記録から再開します。')
          else person.close?.().catch(() => {})
          return
        }
      }
      await saveFirst(person, profile, moved)
    } catch (err) {
      const kind = registering && err.message === 'network' ? 'save_first' : err.message
      warn(messages[kind] || messages.network)
    } finally {
      if (active.current) wait(false)
    }
  }
  const privateMode = cloud ? 'チームアカウント' : 'この端末だけの記録'
  const returning = localProfiles || !!members
  const subtitle = cloud
    ? '招待コードは初回だけ。次からは名前とパスワードで、別の端末からも続けられます。'
    : 'このブラウザに暗号化して保存します。機種変更の前にバックアップを取ってください。'
  const mainButton = returning ? 'ログイン' : '自分の記録を作る'
  return (
    <main className="welcome accountWelcome">
      <section className={'panel startScreen ' + (screen === 'welcome' ? '' : 'accountSetup')}>
        {screen === 'welcome' ? (
          <>
            <img
              className="cover"
              src={window.HIYORI?.cover || './hiyori-apac.jpg'}
              width="1200"
              height="628"
              alt="日本語日和　海外監査ファイル"
            />
            <div className="gateBody">
              <div className="gateMeta">
                <span>{advanced ? 'N1 本社への提言' : 'N4 〜 N1'}</span> <i /> {advanced ? '12話' : '24話'}{' '}
                <i /> 電話練習 {members?.demo && <b>デモ</b>}
              </div>
              <h1 ref={title}>{advanced ? '本社への提言に挑戦' : '自分のペースで、今日も一歩。'}</h1>
              {banner && (
                <p className="formProblem" role="status">
                  {banner}
                </p>
              )}
              <div className="playerSelect memberSelect">
                <button className="loginChoice" onClick={() => change(returning ? 'login' : 'create')}>
                  {returning ? <LockKeyhole size={21} /> : <UserRoundPlus size={23} />}
                  <span>{mainButton}</span>
                  <ChevronRight size={19} />
                </button>
                <button className="newChoice" onClick={() => change(returning ? 'create' : 'login')}>
                  {returning ? <UserRoundPlus size={21} /> : <LogIn size={22} />}
                  <span>
                    {returning ? (members ? '招待コードで新規登録' : '新しい記録を作る') : 'ログイン'}
                  </span>
                  <ChevronRight size={19} />
                </button>
              </div>
              {legacy.length > 0 && (
                <button
                  className="gateTransfer"
                  onClick={() => {
                    change('create')
                    select(named && legacy.includes(named) ? named : legacy[0])
                  }}
                >
                  <FileUp size={18} /> 以前の記録を引き継ぐ
                </button>
              )}
              {members && localProfiles && (
                <button className="gateTransfer" onClick={() => change('login', false)}>
                  <Smartphone size={17} /> 端末に保存した記録を開く
                </button>
              )}
              <div className="gatePrivacy">
                {cloud ? <Cloud size={19} /> : <ShieldCheck size={19} />}
                <p>
                  {cloud
                    ? members.demo
                      ? 'デモ用の記録です。サーバーを止めると消えます。'
                      : '学習記録は一人ずつ保存。電話や会議の練習を別の端末からも続けられます。'
                    : '記録はこの端末だけに保存されます。名前とパスワードで開いてください。'}
                </p>
              </div>
              <Help
                text={
                  cloud
                    ? '每人只需用自己嘅邀請碼登記一次。之後用自己嘅帳戶登入，分數、課堂、收藏、重溫同電話都會分開儲存。AI 只會收到你確認送出嘅文字同今題資料。'
                    : '揀「自分の記録を作る」或者「新しい記録を作る」，自己定一個登入名同密碼。進度加密儲喺呢個瀏覽器，換手機前記得匯出備份。舊用戶可以揀「以前の記録を引き継ぐ」。'
                }
              />
              <button className="tryGuest" onClick={guest}>
                ログインせずに体験する <ChevronRight size={16} />
              </button>
              <small>体験の記録はこのタブだけに残ります。</small>
            </div>
          </>
        ) : (
          <div className="gateBody gateForm">
            <div className="gateTop">
              <button type="button" aria-label="戻る" disabled={busy} onClick={() => change('welcome')}>
                <ArrowLeft size={21} />
              </button>
              <span>
                {cloud ? <Cloud size={17} /> : <Smartphone size={17} />} {privateMode}
              </span>
              <Art id="shiba" />
            </div>
            <h1 tabIndex={-1} ref={title}>
              {comeBack
                ? 'おかえりなさい'
                : screen === 'setup'
                  ? '最初の記録を選びましょう'
                  : cloud
                    ? '招待コードで登録'
                    : '自分の記録を作る'}
            </h1>
            <p>
              {comeBack
                ? cloud
                  ? 'チームの名前とパスワードで、前回の続きから。'
                  : 'このブラウザで作った名前とパスワードを入力してください。'
                : subtitle}
            </p>
            <Help
              text={
                cloud
                  ? '首次登記要用管理員私下俾你嘅一次性邀請碼。之後淨係要登入名同密碼。如果忘記密碼，請搵管理員申請重設碼，再用原有登入名登記。'
                  : '呢份係本機存檔。唔好用公司電郵密碼。忘記密碼就無法解鎖，清除瀏覽器資料前請先備份。'
              }
            />
            <form onSubmit={submit} key={screen} autoComplete="off">
              <fieldset disabled={busy}>
                {isNew && cloud && (
                  <label>
                    招待コード
                    <div className="invitation">
                      <KeyRound size={17} />
                      <input
                        type="password"
                        autoComplete="off"
                        ref={inviteField}
                        name="invite"
                        spellCheck={false}
                        autoCapitalize="off"
                        required
                        maxLength={40}
                        placeholder="一人につき1つ・初回のみ"
                      />
                    </div>
                    {members.demo && (
                      <button type="button" className="link demoIssue" onClick={getDemo}>
                        デモ招待コードを発行
                      </button>
                    )}
                  </label>
                )}
                {screen !== 'setup' && (
                  <>
                    <label>
                      ログイン名
                      <input
                        name="userName"
                        defaultValue={suggested}
                        required
                        maxLength={48}
                        spellCheck={false}
                        autoComplete="username"
                        autoCapitalize="off"
                        placeholder="2〜24文字のニックネーム"
                      />
                    </label>
                    <label>
                      パスワード
                      <input
                        name="secret"
                        type="password"
                        maxLength={128}
                        required
                        autoComplete={comeBack ? 'current-password' : 'new-password'}
                        placeholder="10文字以上"
                      />
                    </label>
                    {isNew && (
                      <label>
                        パスワードをもう一度
                        <input
                          type="password"
                          maxLength={128}
                          name="again"
                          required
                          autoComplete="new-password"
                        />
                      </label>
                    )}
                  </>
                )}
                {enrolling && (
                  <>
                    <label>
                      始め方
                      <select value={source} onChange={(e) => select(e.target.value)}>
                        <option value="new">新しい記録で始める</option>
                        {pendingGuest && <option value="guest">いまの体験から続ける</option>}
                        {legacy.map((s) => (
                          <option key={s} value={s}>
                            以前の記録を移す ・ {s}
                          </option>
                        ))}
                        {cloud && localProfiles && <option value="device">この端末の個人記録をコピー</option>}
                        <option value="file">暗号化バックアップから復元</option>
                      </select>
                    </label>
                    {speakers.includes(source) && (
                      <label className="gateConsent">
                        <input type="checkbox" required key={source} />
                        <span>
                          {source}{' '}
                          は自分の記録です。新しい保存先への移行後、以前の共有データからこの記録だけを削除します。
                        </span>
                      </label>
                    )}
                    {source === 'file' && (
                      <>
                        <label>
                          記録ファイル
                          <input type="file" name="backup" required accept=".hiyori,application/json" />
                        </label>
                        <label>
                          バックアップ用パスワード
                          <input type="password" name="unlock" autoComplete="off" required />
                        </label>
                      </>
                    )}
                    {source === 'device' && (
                      <>
                        <label>
                          端末のログイン名
                          <input name="localName" required autoComplete="off" />
                        </label>
                        <label>
                          端末のパスワード
                          <input type="password" name="unlock" autoComplete="off" required />
                        </label>
                      </>
                    )}
                    {source === 'new' && (
                      <>
                        <h2>アイコン</h2>
                        <Portraits p={initial} update={setInitial} />
                        <h2>学習レベル</h2>
                        <LevelSelect p={initial} update={setInitial} />
                        <Plan Heading="h2" p={initial} update={setInitial} />
                      </>
                    )}
                    <p className="gateNote">
                      {cloud
                        ? '登録すると、レベル・学習設定・成績・途中の練習を個人別にクラウドに保存します。録音や添削の文章は保存しません。'
                        : 'パスワードは再発行できません。会社のパスワードは使わず、安全に保管してください。'}
                    </p>
                  </>
                )}
                {error && (
                  <p role="alert" className="formProblem">
                    {error}
                  </p>
                )}
                <button type="submit" className="memberSubmit">
                  {busy ? (
                    <>
                      <LoaderCircle size={18} /> 確認中…
                    </>
                  ) : comeBack ? (
                    'ログイン'
                  ) : screen === 'setup' ? (
                    '保存して始める'
                  ) : cloud ? (
                    '登録して始める'
                  ) : (
                    '保存して始める'
                  )}
                  <ChevronRight size={19} />
                </button>
              </fieldset>
            </form>
            {screen !== 'setup' && (
              <button
                className="gateTransfer"
                type="button"
                disabled={busy}
                onClick={() => change(comeBack ? 'create' : 'login', cloud)}
              >
                {comeBack
                  ? cloud
                    ? '新規登録・パスワードの再設定'
                    : '新しい記録を作る'
                  : '登録済みの方はログイン'}
              </button>
            )}
            {cloud && comeBack && (
              <small>
                パスワードを忘れたら、管理者から再設定コードを受け取り、同じ名前で登録してください。
              </small>
            )}
          </div>
        )}
      </section>
    </main>
  )
}
