import React, { useState } from 'react'
import { Check, CloudCheck, Download, LogOut, ShieldCheck, SlidersHorizontal, UserRound } from 'lucide-react'
import { Art, Help, useStudy } from './ui'
import { dailyTarget, dailyTargets, studyTopics } from './study'
import { stages, stageLabels } from './course'
import { avatars, speakers } from './progress'
import { download, encryptBackup } from './privateSave'

export const messages = {
  invalid_registration: '名前は2〜24文字、パスワードは10文字以上にしてください。',
  invalid_credentials: '名前かパスワードが違うか、この記録を開けません。保存先もご確認ください。',
  invalid_invite: '招待コードが無効、使用済み、または期限切れです。登録後はログインしてください。',
  name_taken: 'この名前は使われています。ログインするか、別の名前を選んでください。',
  mismatch: 'パスワードが一致しません。',
  invalid_backup: 'ファイルまたはバックアップ用パスワードを確認してください。',
  invalid_progress: 'この記録は読み込めません。ページを更新してお試しください。',
  progress_changed: '別の端末で新しい記録が保存されました。この画面の変更はまだ保存されていません。',
  session_expired: 'ログインの有効期限が切れました。もう一度ログインしてください。',
  login_limit: 'ログインが集中しています。1分ほど待ってからお試しください。',
  network: '保存先に接続できません。通信を確認してください。',
  storage: 'このブラウザに保存できません。設定や空き容量を確認してください。',
  unsupported: '暗号化に対応したブラウザで、公式のHTTPSリンクを開いてください。',
  legacy_changed: '移行先には保存しました。移行元が更新されたため、元の記録も残しました。',
  save_first: '登録結果を確認できません。通信を確認して、同じ名前とパスワードでログインしてください。',
  logout_failed:
    'この端末からログアウトしました。通信が切れたため、サーバーの失効処理を確認できませんでした。',
}

export function LevelSelect({ p, update }) {
  return (
    <div className="levels levelSelector" role="group" aria-label="学習レベル">
      {stages.map((level, i) => (
        <button
          type="button"
          key={level}
          className={p.level === level ? 'chosen' : ''}
          aria-pressed={p.level === level}
          onClick={() => update({ ...p, level })}
        >
          {level}
          <small>{stageLabels[i]}</small>
        </button>
      ))}
    </div>
  )
}

export function Plan({ p, update, Heading = 'h3' }) {
  return (
    <div className="myPlan">
      <Heading>
        <SlidersHorizontal size={18} /> 優先するテーマ
      </Heading>
      <div className="planOptions" role="group" aria-label="優先するテーマ">
        {Object.entries(studyTopics).map(([key, title]) => (
          <button
            type="button"
            key={key}
            aria-pressed={(p.studyTopic || 'auto') === key}
            onClick={() => update({ ...p, studyTopic: key })}
          >
            {title}
          </button>
        ))}
      </div>
      <Heading>1日の目標</Heading>
      <div className="planOptions targets" role="group" aria-label="1日の目標">
        {dailyTargets.map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={dailyTarget(p) === value}
            onClick={() => update({ ...p, dailyTarget: value })}
          >
            {value} XP
          </button>
        ))}
      </div>
      <small>ミニ練習は10 XP、1課クリアで30 XP。宝箱は1日1回です。</small>
    </div>
  )
}

export function Portraits({ p, update }) {
  const labels = ['柴犬', '物流', '印刷', '本社', '東京', 'アマンダ', 'アイリス']
  return (
    <div className="portraitList" role="group" aria-label="アイコン">
      {avatars.map((id, i) => (
        <button
          type="button"
          aria-label={labels[i]}
          aria-pressed={(p.avatar || 'shiba') === id}
          key={id}
          onClick={() => update({ ...p, avatar: id })}
        >
          <Art id={id} />
        </button>
      ))}
    </div>
  )
}

export function MyProfile({ close }) {
  const { p, account, lock, update, status } = useStudy()
  const local = account.kind === 'device',
    guest = account.kind === 'guest'
  return (
    <>
      <div className="memberId">
        <Art id={p.avatar || 'shiba'} className="avatar" />
        <div>
          <b>{account.name}</b>
          <small>
            {guest ? (
              <>
                <UserRound size={14} /> このタブで体験中
              </>
            ) : local ? (
              <>
                <ShieldCheck size={15} /> この端末のみ
              </>
            ) : (
              <>
                <CloudCheck size={15} /> クラウド
              </>
            )}
            {!guest &&
              (status === 'saved' ? ' ・ 保存済み' : status === 'saving' ? ' ・ 保存中' : ' ・ 未保存')}
          </small>
        </div>
        <button
          type="button"
          onClick={() => {
            close()
            lock()
          }}
        >
          <LogOut size={16} />
          {guest ? '終了' : 'ログアウト'}
        </button>
      </div>
      {guest && (
        <button
          type="button"
          className="gateTransfer"
          onClick={() => {
            close()
            lock(false, true)
          }}
        >
          体験の記録を引き継いで登録
        </button>
      )}
      <Portraits p={p} update={update} />
      <p className="myHint">
        {guest
          ? '体験中の記録は、終了時やタブを閉じた時に消えます。'
          : local
            ? '端末を変える前に、下のボタンで暗号化した記録を保存してください。'
            : account.ticket.coach_enabled
              ? 'ログイン中は電話練習と協調提案で回答の添削が使えます。'
              : '添削は現在お休みです。学習記録は引き続き保存されます。'}
      </p>
    </>
  )
}

export function SampleSpeaker() {
  const { p, update } = useStudy()
  return (
    <div className="speakerSettings">
      <h3>自己紹介のお手本</h3>
      <div className="planOptions" role="group" aria-label="自己紹介のお手本">
        {speakers.map((role) => (
          <button
            type="button"
            key={role}
            aria-pressed={(p.speaker || 'Amanda') === role}
            onClick={() => update({ ...p, speaker: role })}
          >
            <Art id={role} />
            {role === 'Amanda' ? 'アマンダ' : 'アイリス'}
          </button>
        ))}
      </div>
      <small>第1課と第4課の録音用の役名です。自分で話すときはご自身の名前に替えましょう。</small>
    </div>
  )
}

export function Backup({ force = false }) {
  const { p, account, flush } = useStudy()
  const [show, set] = useState(false)
  const [warn, error] = useState('')
  const [done, mark] = useState(false)
  const [busy, wait] = useState(false)
  if (account.kind === 'guest') return null
  const locked = !force && account.kind === 'device'
  async function run(e) {
    e.preventDefault()
    if (busy) return
    error('')
    mark(false)
    wait(true)
    const form = e.currentTarget
    try {
      if (locked) {
        await flush()
        download(account.backup())
      } else {
        const first = form.elements.first.value
        if (first !== form.elements.second.value) throw Error('mismatch')
        download(await encryptBackup(account.name, first, p))
        form.reset()
      }
      mark(true)
    } catch (err) {
      error(messages[err.message] || messages.storage)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="backupBox">
      <button
        type="button"
        className="link"
        aria-expanded={show}
        onClick={() => {
          set(!show)
          mark(false)
        }}
      >
        <Download size={17} /> 暗号化した記録を保存
      </button>
      {show && (
        <form onSubmit={run}>
          <p>
            {locked
              ? '復元には、この端末で設定したパスワードが必要です。'
              : 'ファイルを開くためのパスワードを決めてください。ログイン用とは別に設定できます。'}{' '}
            ファイルは自分だけで保管してください。
          </p>
          {!locked && (
            <>
              <label>
                バックアップ用パスワード
                <input
                  type="password"
                  name="first"
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                  placeholder="10文字以上"
                />
              </label>
              <label>
                もう一度入力
                <input
                  type="password"
                  name="second"
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
              </label>
            </>
          )}
          <button type="submit" className="secondary" disabled={busy}>
            ファイルをダウンロード
          </button>
          {warn && (
            <p className="formProblem" role="alert">
              {warn}
            </p>
          )}
          {done && (
            <small role="status">
              <Check size={15} /> ダウンロード先をご確認ください。
            </small>
          )}
        </form>
      )}
      <Help text="備份只包含你自己嘅遊戲同學習進度。請將檔案同密碼分開保管。如果冇密碼，備份就開唔返。" />
    </div>
  )
}
