import React from 'react'
import { ChevronRight, LoaderCircle, LockKeyhole, UsersRound } from 'lucide-react'
import { Help } from './ui'

export function GroupNames({ names, pick, pending, ordinary, retry, device, error }) {
  return (
    <div className="groupEntry">
      <img
        className="cover"
        src={window.HIYORI?.cover || './hiyori-apac.jpg'}
        width="1200"
        height="628"
        alt="日本語日和　海外監査ファイル"
      />
      <div className="gateBody">
        <div className="gateMeta">
          <UsersRound size={18} /> チーム招待 <i /> N5 〜 N1
        </div>
        <h1>自分の名前を選んでください</h1>
        <div className="groupNames" aria-busy={!!pending}>
          {names.map((name) => (
            <button type="button" key={name} disabled={!!pending} onClick={() => pick(name)}>
              <b aria-hidden="true">{name[0].toUpperCase()}</b>
              <span>{name}</span>
              {pending === name ? <LoaderCircle size={16} /> : <ChevronRight size={16} />}
            </button>
          ))}
        </div>
        {pending && (
          <p role="status" className="groupWait">
            招待を確認しています…
          </p>
        )}
        {error && (
          <p role="alert" className="formProblem">
            {error}
          </p>
        )}
        {retry && !pending && (
          <button type="button" className="gateTransfer" onClick={device}>
            この端末だけで続ける
          </button>
        )}
        <div className="gatePrivacy">
          <LockKeyhole size={17} />
          <p>
            登録は一人一回。学習記録は自分のパスワードで開きます。招待リンクはチーム内だけで共有してください。
          </p>
        </div>
        <Help text="撳自己個名，首次設定最少 10 個字嘅密碼，唔使另外攞碼。註冊咗就揀「ログイン」。請勿代其他同事認領，亦唔好轉發到群組以外。" />
        <button type="button" className="tryGuest" disabled={!!pending} onClick={ordinary}>
          通常のログイン画面へ <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}
