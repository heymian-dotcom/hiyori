import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Download,
  Flame,
  Gamepad2,
  GraduationCap,
  House,
  Languages,
  Map,
  MessageCircle,
  Settings as Gear,
  Stamp,
  Star,
  NotebookPen,
  Upload,
} from 'lucide-react'
import { index } from './content'
import { xp, streak, skills, today, readProgress, keyPrefix, fresh, unlocked, due } from './game'
import { AppCtx, Dialog, Shiba, Speed, useApp, useAudio } from './ui'
import { MapPage, ProgressPage } from './map'
import { Visit, Mission, Result, Reviews } from './play'
import { Book, Kana } from './book'
import { Offline, Share } from './tools'
import { currentPack } from './offline'
import { Membership, Chat, memberEnabled, watchMember } from 'virtual:trip-members'
import { School } from './school/school'
import { Art } from './school/common'
import { begin, dueList } from './school/engine'
import { activities, arcade } from './school/questions'
import './style.css'
import './school/school.css'

const trip = ['map', 'book', 'passport', 'review', 'visit', 'game', 'result', 'chat', 'kana']
function Top({ section, settings }) {
  const { profile: p, go, day } = useApp()
  const isTrip = trip.includes(section)
  const nav = isTrip
    ? [
        ['map', Map, '旅のマップ'],
        ['book', BookOpen, 'フレーズ帳'],
        ['passport', Stamp, 'パスポート'],
        ['home', House, 'ホーム'],
      ]
    : [
        ['home', House, 'ホーム'],
        ['learn', BookOpen, '学ぶ'],
        ['games', Gamepad2, 'ゲーム'],
        ['jlpt', GraduationCap, 'JLPT'],
        ['map', Map, '旅する'],
      ]
  if (memberEnabled && isTrip) nav.push(['chat', MessageCircle, 'AI 会話'])
  const active = !isTrip
    ? ['exam', 'score', 'jlpt'].includes(section) ||
      (section === 'session' && p.school.work?.kind === 'focus')
      ? 'jlpt'
      : ['games', 'match', 'hunt', 'duel', 'cafe', 'sweets', 'dojo', 'detective', 'theater'].includes(
            section,
          ) ||
          (section === 'session' && arcade.includes(p.school.work?.kind))
        ? 'games'
        : ['home', 'collection'].includes(section)
          ? 'home'
          : 'learn'
    : section === 'review'
      ? 'passport'
      : section === 'kana'
        ? 'book'
        : nav.some(([id]) => id === section)
          ? section
          : 'map'
  return (
    <header>
      <div className="container header">
        <button className="brand" aria-label="旅びより ホーム" onClick={() => go('home')}>
          {!isTrip && p.school.wear ? <Art n={p.school.wear} face className="equipped" /> : <Shiba />}
          旅びより<span className="hanko">日本語</span>
        </button>
        <nav className={isTrip ? 'tripMenu' : 'schoolMenu'} aria-label="メインメニュー">
          {nav.map(([id, Icon, title]) => (
            <button
              key={id}
              aria-current={id === active ? 'page' : undefined}
              className={id === active ? 'chosen' : ''}
              onClick={() => go(id)}
            >
              <Icon size={20} strokeWidth={2.2} />
              <span>{title}</span>
              {id === 'passport' && due(p, day).length > 0 && <i className="dot" />}
              {id === 'learn' && dueList(p, day).length > 0 && <i className="dot" />}
            </button>
          ))}
        </nav>
        <div className="row headerControls">
          <button
            className="stats"
            onClick={() => go(isTrip ? 'passport' : 'collection')}
            aria-label="連続日数と経験値"
          >
            <span>
              <Flame size={21} className="flame" fill="currentColor" />
              {streak(p.days, day)}
              <small>日</small>
            </span>
            <span>
              <Star size={20} className="gold" fill="currentColor" />
              {xp(p)}
              <small>XP</small>
            </span>
          </button>
          <button className="round settings" aria-label="設定" onClick={settings}>
            <Gear size={21} />
          </button>
        </div>
      </div>
    </header>
  )
}
function Settings({ close, refresh }) {
  const { profile: p, pref, replace, member, go } = useApp()
  const [pending, set] = useState(null)
  const [trouble, error] = useState('')
  const [erase, ask] = useState(false)
  const input = useRef()
  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'tabibiyori-' + today() + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  async function choose(e) {
    const f = e.target.files?.[0]
    if (!f) return
    error('')
    set(null)
    ask(false)
    try {
      if (f.size > 5000000) throw Error()
      set(readProgress(JSON.parse(await f.text())))
    } catch {
      error('呢份檔案唔係有效嘅旅びより備份，原有記錄已保留。')
    }
    e.target.value = ''
  }
  return (
    <Dialog title="設定・学習と旅" close={close}>
      <Membership close={close} />
      {memberEnabled && (
        <button
          className="optionLink row"
          onClick={() => {
            close()
            go('chat')
          }}
        >
          <MessageCircle size={19} />
          AI 会話
        </button>
      )}
      <button
        className="optionLink row"
        onClick={() => {
          close()
          go('notes')
        }}
      >
        <NotebookPen size={19} /> 授業のマイカード・自訂溫習卡
      </button>
      <div className="prefs">
        <div className="row spread">
          <b>音声の速さ</b>
          <Speed />
        </div>
        {Object.entries({
          ruby: 'ふりがな',
          zh: '廣東話提示',
          latin: 'ローマ字（音声付きの例文）',
          hard: '実戦モードを優先',
        }).map(([k, label]) => (
          <label key={k} className="row spread">
            <b>{label}</b>
            <input
              type="checkbox"
              role="switch"
              checked={p.prefs[k]}
              onChange={(e) => pref({ [k]: e.target.checked })}
            />
          </label>
        ))}
      </div>
      <button
        className="row spread optionLink"
        onClick={() => {
          close()
          go('kana')
        }}
      >
        <Languages size={20} />
        五十音と小テスト
        <ChevronRight size={18} />
      </button>
      <Offline refresh={refresh} />
      <details className="help">
        <summary>遊び方・玩法</summary>
        <a href="./guide.pdf" target="_blank" rel="noreferrer">
          手機圖解玩法 PDF ↗
        </a>
        <p lang="zh-HK">
          先喺首頁揀 N5 至
          N1。每日冒險會混合新字、口講同到期重溫。「学ぶ」可以自己揀課或加入上堂生字，「ゲーム」有配對、聽音、砌句同打關主。「JLPT」可以限時或自由練習，交卷後先睇答案。
        </p>
        <p lang="zh-HK">
          新題或到期技能首次答啱有 3 XP 同 1 枚金幣。記憶會相隔 1、3、7、14
          日再考，答錯即日重溫。口講靠自己對照示範評分。金幣可以喺「コレクション」換柴犬造型。
        </p>
        <p lang="zh-HK">
          試吓「しば探偵」聽線索搵房號、「おやつ屋さん」接單，或者撳「みんなの十問」約朋友玩同一組題。分享只會帶挑戰連結同畫面列明嘅分數，唔包括你嘅課堂卡。
        </p>
        <p lang="zh-HK">
          東京同大阪各有五條路線。自由揀級別，每條由第一站開始。回應、聽力、砌句同口講四項，首次全對三星，兩至三項啱有兩星，完成至少一星。每站首次完成有
          25 XP，每粒最佳星值 5 XP，首次答啱豆知識再加 10 XP。
        </p>
        <p lang="zh-HK">
          每日完成第一站額外有 10 XP。需要重溫嘅項目會分開排期，每個到期項目每日首次補啱有 5
          XP。實戰模式先試講再揀答案，錄音唔會上傳。
        </p>
        <p lang="zh-HK">
          級別係學習難度參考，唔代表正式日語能力試成績。對話係模擬情境。交通班次、入場資格、過敏原及服務條款以現場或官方資料為準。
        </p>
        <div className="row wrap">
          <a href="https://www.gotokyo.org/tc/" target="_blank" rel="noreferrer">
            東京觀光官方網站 ↗
          </a>
          <a href="https://osaka-info.jp/" target="_blank" rel="noreferrer">
            大阪觀光官方網站 ↗
          </a>
        </div>
      </details>
      <details className="help">
        <summary>学習と旅の記録・備份與還原</summary>
        <p lang="zh-HK">
          進度只存喺呢部機嘅瀏覽器，唔會自動跨機同步。清除網站資料前記得下載。備份係可讀嘅
          JSON，包括自訂卡、遊戲進度、測驗答案同設定，唔包括錄音。請自己妥善保存。
        </p>
        <div className="row wrap">
          <button className="outline" onClick={save}>
            <Download size={17} />
            下載備份
          </button>
          <button className="outline" onClick={() => input.current.click()}>
            <Upload size={17} />
            讀取備份
          </button>
          <input ref={input} type="file" accept="application/json,.json" hidden onChange={choose} />
        </div>
        {trouble && <p role="alert">{trouble}</p>}
        {pending && (
          <div className="fact" lang="zh-HK">
            <p>
              備份有 {Object.keys(pending.stamps).length} 個印章同 {xp(pending)} XP、
              {pending.school.notes.length} 張自訂卡。還原會取代目前嘅學習同旅遊記錄，工作篇不受影響。
            </p>
            <div className="row">
              <button className="outline" onClick={() => set(null)}>
                取消
              </button>
              <button className="primary" onClick={() => error(replace(pending))}>
                確定還原
              </button>
            </div>
          </div>
        )}
        {!pending && !erase && (
          <button
            className="tiny"
            onClick={() => {
              ask(true)
              error('')
            }}
          >
            清除呢份學習同旅遊記錄
          </button>
        )}
        {erase && (
          <div className="fact" lang="zh-HK">
            <p>
              清除呢個瀏覽器嘅{member ? '目前會員' : '訪客'}
              學習同旅遊記錄？自訂卡、印章、經驗值、收藏、練習進度同設定會一併刪除，冇備份就無法還原。其他記錄同離線教材會保留。
            </p>
            <div className="row wrap">
              <button className="outline" onClick={() => ask(false)}>
                取消
              </button>
              <button className="outline" onClick={() => error(replace(null))}>
                確定清除學習同旅遊記錄
              </button>
            </div>
          </div>
        )}
      </details>
      <details className="help">
        <summary>その他の教材・クレジット</summary>
        <a className="otherCourse" href="../#play">
          仕事編を開く <ArrowUpRight size={17} />
        </a>
        <p lang="zh-HK">工作篇同旅遊篇帳戶及記錄分開。語音使用 VOICEVOX Nemo 合成。</p>
        <a href="./NOTICE.txt" target="_blank" rel="noreferrer">
          ライセンス
        </a>{' '}
        ・{' '}
        <a href="./OFL.txt" target="_blank" rel="noreferrer">
          Noto
        </a>{' '}
        ・{' '}
        <a href="./OFL-ZenMaru.txt" target="_blank" rel="noreferrer">
          Zen
        </a>
      </details>
      <Share />
    </Dialog>
  )
}
function load(key) {
  let raw
  try {
    raw = localStorage.getItem(key)
    return { p: raw === null ? fresh() : readProgress(JSON.parse(raw)), raw, error: '' }
  } catch {
    return {
      p: fresh(),
      raw,
      error: raw
        ? '舊記錄暫時讀唔到，已保留原檔。今次進度請另存備份。'
        : '瀏覽器未能儲存進度，離開前請下載備份。',
    }
  }
}
function current() {
  return location.hash.slice(1) || 'home'
}
function Game({ member }) {
  const key = keyPrefix + (member?.scope || 'guest')
  const [initial] = useState(() => load(key))
  const [problem, warn] = useState(initial.error)
  const stored = useRef(initial.raw)
  const protectedSave = useRef(!!initial.error)
  const [p, set] = useState(initial.p)
  const [path, route] = useState(current)
  const [day, date] = useState(today)
  const [result, award] = useState(null)
  const [settings, show] = useState(false)
  const [oldPack, setOldPack] = useState(false)
  const refresh = (value) => setOldPack(!!value && !value.entries?.['audio/s501w0.mp3'])
  useEffect(() => {
    currentPack()
      .then(refresh)
      .catch(() => {})
  }, [])
  const [message, say] = useState('')
  const [request, ask] = useState(null)
  const timer = useRef(null)
  const [section, id, extra] = path.split('/')
  const s = Object.hasOwn(index, id) ? index[id] : null
  function notify(text) {
    clearTimeout(timer.current)
    say(text)
    timer.current = setTimeout(() => say(''), 2800)
  }
  const sound = useAudio(notify, p.prefs.speed)
  function update(value) {
    set(value)
    if (protectedSave.current) return
    try {
      if (localStorage.getItem(key) !== stored.current) {
        warn('另一個分頁有更新。請先下載備份，再重新載入。')
        return
      }
      const raw = JSON.stringify(value)
      localStorage.setItem(key, raw)
      stored.current = raw
      warn('')
    } catch {
      warn('暫時儲存唔到，請下載備份。')
    }
  }
  // The only way to replace an unreadable save is an explicit confirmation.
  // A later edit from another tab always wins, even when restoring a backup.
  function replace(value) {
    try {
      if (localStorage.getItem(key) !== stored.current) return '另一個分頁有更新，請重新載入後再試。'
      const raw = value === null ? null : JSON.stringify(value)
      if (raw === null) localStorage.removeItem(key)
      else localStorage.setItem(key, raw)
      stored.current = raw
    } catch {
      return '瀏覽器未能更改記錄，請檢查儲存權限同剩餘空間。'
    }
    protectedSave.current = false
    set(value || fresh())
    warn('')
    award(null)
    go(trip.includes(section) ? 'map' : 'home')
    notify(value ? '記録を復元しました' : '記録を消去しました')
    return ''
  }
  const pref = (changes) => update({ ...p, prefs: { ...p.prefs, ...changes } })
  function go(to) {
    sound.stop()
    ask(null)
    show(false)
    if (current() !== to) location.hash = to
    route(to)
    window.scrollTo(0, 0)
  }
  function train(kind, id = p.school.grade, steps, confirmed = false) {
    const old = p.school.work
    if (old && !old.result && !confirmed) {
      if (
        (!steps ||
          (kind === 'duel' && old.challenge === steps) ||
          (kind === 'theater' && old.arc === steps)) &&
        old.id === id &&
        old.kind === kind &&
        !['review', 'wrong', 'favorite', 'notes'].includes(kind)
      )
        return go('session')
      sound.stop()
      ask({ kind, id, steps })
      return
    }
    update(begin(p, kind, id, day, steps))
    go('session')
  }
  function open(scene) {
    if (!unlocked(p, scene)) return
    if (scene.city !== p.city || scene.level !== p.level)
      update({ ...p, city: scene.city, level: scene.level })
    go('visit/' + scene.id)
  }
  useEffect(() => {
    function tick() {
      date(today())
    }
    function change() {
      sound.stop()
      ask(null)
      show(false)
      route(current())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('focus', tick)
    const id = setInterval(tick, 30000)
    return () => {
      clearTimeout(timer.current)
      clearInterval(id)
      window.removeEventListener('hashchange', change)
      window.removeEventListener('focus', tick)
    }
  }, [])
  const main =
    section === 'book' ? (
      <Book filter={id} />
    ) : section === 'passport' ? (
      <ProgressPage />
    ) : section === 'kana' ? (
      <Kana />
    ) : section === 'review' ? (
      s && p.stamps[id] && skills.includes(extra) && p.reviews[id + '.' + extra]?.due <= day ? (
        <Mission s={s} only={extra} />
      ) : (
        <Reviews />
      )
    ) : section === 'chat' && memberEnabled ? (
      <Chat />
    ) : section === 'result' && s && p.stamps[id] ? (
      <Result s={s} result={result} />
    ) : section === 'visit' && unlocked(p, s) ? (
      <Visit s={s} />
    ) : section === 'game' && unlocked(p, s) ? (
      <Mission s={s} />
    ) : trip.includes(section) ? (
      <MapPage />
    ) : (
      <School section={section} id={id} extra={extra} />
    )
  return (
    <AppCtx.Provider
      value={{
        profile: p,
        member,
        update,
        day,
        pref,
        sound,
        notify,
        go,
        open,
        award,
        settings,
        replace,
        train,
      }}
    >
      <Top
        section={section}
        settings={() => {
          sound.stop()
          show(true)
        }}
      />
      {problem && (
        <div role="alert" className="warning" lang="zh-HK">
          {problem}
        </div>
      )}
      {oldPack && (
        <div className="warning" lang="zh-HK">
          舊離線包只包旅遊篇。請連網到「設定 → 離線下載 → 檢查更新」，再離線玩新版。
          <button
            className="tiny"
            onClick={() => {
              sound.stop()
              show(true)
            }}
          >
            設定
          </button>
        </div>
      )}
      <main className="container" key={path}>
        {main}
      </main>
      <footer>
        旅びより　·　音声合成　
        <a href="https://voicevox.hiroshiba.jp/nemo/term/" rel="noreferrer" target="_blank">
          VOICEVOX Nemo
        </a>
      </footer>
      {settings && <Settings close={() => show(false)} refresh={refresh} />}
      {request && (
        <Dialog title="練習の途中です" close={() => ask(null)}>
          <p lang="zh-HK">
            「{activities[p.school.work.kind]}
            」仲有題目未完成。轉練習會保留已答題目嘅學習記錄，未過嘅呢一關要重新開始。
          </p>
          <div className="row wrap">
            <button className="primary" onClick={() => go('session')}>
              続きから
            </button>
            <button
              className="outline"
              onClick={() => train(request.kind, request.id, request.steps, true)}
            >
              新しく始める
            </button>
          </div>
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </AppCtx.Provider>
  )
}
function Root() {
  const [member, set] = useState(null)
  useEffect(() => watchMember(set), [])
  return <Game key={member?.scope || 'guest'} member={member} />
}
createRoot(document.getElementById('root')).render(<Root />)
