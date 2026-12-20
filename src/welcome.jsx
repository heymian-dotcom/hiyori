import React, { useEffect, useState, useRef } from 'react'
import { ChevronRight, Copy, Check, Headphones, Smartphone, Mic } from 'lucide-react'
import { Art, Help } from './ui'

const profiles = ['Amanda', 'Iris']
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

export function Welcome({ profile, onPick, advanced }) {
  const chosen = profiles.find((name) => name.toLowerCase() === profile?.toLowerCase())
  useEffect(() => {
    if (chosen) onPick(chosen)
  }, [chosen])
  if (chosen) return null
  return (
    <main className="welcome">
      <section className="panel startScreen">
        <img
          className="cover"
          src={window.HIYORI?.cover || './hiyori-apac.jpg'}
          width="1200"
          height="628"
          alt="日本語日和　海外監査ファイル"
        />
        <div className="welcomeCopy">
          <div className="welcomeMeta">
            <span>
              <Headphones size={17} />
              {advanced ? 'N1 全12話' : '全24話'}
            </span>
            <span>
              <Mic size={16} />
              {advanced ? '会話・読解' : '電話練習'}
            </span>
            <span>
              <Smartphone size={16} />
              ログイン不要
            </span>
          </div>
          {advanced && (
            <div className="n1Welcome">
              <Art id="pin-n1" /> N1編 ・ 本社への提言
            </div>
          )}
          <h1>どちらで遊びますか？</h1>
          <div className="playerSelect">
            {profiles.map((who) => (
              <button key={who} onClick={() => onPick(who)}>
                <Art id={who} className={'avatar ' + who} />
                <b>{who}</b>
                <ChevronRight size={20} />
              </button>
            ))}
          </div>
          <p>
            名前を選ぶと、
            {advanced ? 'N1編を開きます。設定中のレベルは変わりません。' : '海外監査の物語が始まります。'}
            進み具合はこのブラウザに保存されます。
          </p>
          <Help
            text={
              advanced
                ? '撳自己個名就可以直接玩 N1，唔使先過 N2，亦唔會改你原本設定嘅程度。進度會分開儲喺呢個瀏覽器。'
                : '撳自己個名就可以開始，唔使登入。兩個人嘅進度分開儲喺呢個瀏覽器，用返同一部手機同瀏覽器就可以繼續玩。建議先玩「物流」第一話，想睇廣東話就撳「中文 ＋」。'
            }
          />
        </div>
      </section>
      <a className="link" href="#home">
        ホームへ <ChevronRight size={16} />
      </a>
    </main>
  )
}
