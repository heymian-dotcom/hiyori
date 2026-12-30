import { useState, useEffect, useRef } from 'react'
import { Check, CloudDownload, Share2, Trash2, WifiOff } from 'lucide-react'
import { available, currentPack, downloadPack, clearPack } from './offline'
export function Offline({ refresh }) {
  const [installed, set] = useState(null)
  const [busy, status] = useState(null)
  const [error, warn] = useState('')
  const [confirm, ask] = useState(false)
  const job = useRef(null)
  const supported = available()
  useEffect(() => {
    let active = true
    currentPack()
      .then((value) => {
        if (active) set(value)
      })
      .catch(() => {})
    return () => {
      active = false
      job.current?.abort()
    }
  }, [])
  if (!supported) return null
  async function press() {
    if (job.current) return
    ask(false)
    warn('')
    const controller = new AbortController()
    job.current = controller
    status({ count: 0, total: 0 })
    try {
      const value = await downloadPack(controller.signal, status)
      set(value)
      refresh?.(value)
    } catch (e) {
      warn(
        controller.signal.aborted
          ? '已暫停。再撳下載會沿用已經儲存嘅檔案。'
          : e.message === 'other tab'
            ? '另一個分頁正下載緊，請稍後再試。'
            : '未完成離線下載。請確認網絡、可用空間同瀏覽器權限，再試一次。',
      )
    } finally {
      job.current = null
      status(null)
    }
  }
  async function remove() {
    warn('')
    ask(false)
    try {
      await clearPack()
      set(null)
      refresh?.(null)
    } catch {
      warn('暫時未能移除，請稍後再試。')
    }
  }
  return (
    <details className="help offline">
      <summary>オフライン・離線下載 {installed && <Check color="var(--teal)" size={18} />}</summary>
      <p lang="zh-HK">
        約 52 MB。先連 Wi-Fi，保持呢個視窗開啟至完成。用同一個瀏覽器開返遊戲，冇網絡都可以過關同聽發音。
      </p>
      {installed && (
        <p className="ready" lang="zh-HK">
          <WifiOff size={16} />{' '}
          {installed.entries?.['audio/s501w0.mp3']
            ? '已可離線使用'
            : '淨係下載咗舊旅遊教材，請撳「檢查更新」'}{' '}
          · {new Date(installed.when).toLocaleDateString('zh-HK')}
        </p>
      )}
      {busy ? (
        <div className="transfer" role="status">
          <progress max={busy.total || 1} value={busy.count} />
          <div className="row spread">
            <b>{busy.total ? busy.count + ' / ' + busy.total : '準備中…'}</b>
            <button className="tiny" onClick={() => job.current?.abort()}>
              暫停
            </button>
          </div>
        </div>
      ) : (
        <div className="row wrap">
          <button className="outline" onClick={press}>
            <CloudDownload size={17} />
            {installed ? '檢查更新' : '下載教材同語音'}
          </button>
          {(installed || error) && (
            <button className="tiny" onClick={() => ask(!confirm)}>
              <Trash2 size={16} />
              移除教材
            </button>
          )}
        </div>
      )}
      {confirm && (
        <div className="fact">
          <p lang="zh-HK">移除呢部機嘅離線教材同語音？遊戲進度、收藏同工作篇會保留。</p>
          <div className="row wrap">
            <button onClick={() => ask(false)} className="outline">
              取消
            </button>
            <button onClick={remove} className="outline">
              確定移除
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="status" lang="zh-HK">
          {error}
        </p>
      )}
      <p className="footnote" lang="zh-HK">
        瀏覽器清理空間後可能要再下載。出發前可以開飛行模式試播一句。
      </p>
    </details>
  )
}
export function Share() {
  const [message, set] = useState('')
  const link = new URL('./', location.href).href
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({
          title: '旅びより',
          text: '一齊跟柴犬背單詞、練口講、玩日文推理，仲有 N5 至 N1 模試！',
          url: link,
        })
        return
      }
      await navigator.clipboard.writeText(link)
      set('已複製遊戲網址')
    } catch (e) {
      if (e.name !== 'AbortError') set(link)
    }
  }
  return (
    <>
      <button className="optionLink row" onClick={share}>
        <Share2 size={19} />
        旅びよりをシェア
      </button>
      {message && (
        <p role="status" className="copyUrl" lang="zh-HK">
          {message}
        </p>
      )}
    </>
  )
}
