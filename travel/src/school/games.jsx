import { DetectiveLink } from './detective'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Gamepad2,
  Lightbulb,
  LockKeyhole,
  Pause,
  Play,
  RotateCcw,
  Swords,
  Trophy,
  Undo2,
} from 'lucide-react'
import { useApp, Dialog, JP, Sound, Stars, two } from '../ui'
import { xp } from '../game'
import { cards, units } from './course'
import { Art, Cheer, CoinsText, LevelRow, LinkBox, Prize, Return, Resume, SchoolPage } from './common'
import { guardian, district, bossIcon, series, task } from './questions'
import { bossOpen, pair, cleared, record, finishBoard, dayStats } from './engine'
import { newMatch, newHunt, newBoard, trace, tracedText, boardHit } from './boards'
import { FestivalLinks, SweetLink } from './festival'
import { TheaterLink } from './theater'
import { DojoLink } from './dojo-page'

const games = [
  ['match', 1, 'ことばペア', '日文配意思', '60 秒 / 自由'],
  ['hunt', 13, 'かな探し', '連假名砌讀音', '5 × 5'],
  ['karuta', 4, '音かるた', '聽日文搶牌', '10 問'],
  ['puzzle', 3, '文のパズル', '聽完砌成句', '5 問'],
  ['dictation', 8, 'かな道場', '聽寫單詞', '6 問'],
]
const gameVoice = [
  '二つの教室のことば、全部覚えたかな？',
  '聞き落とすと、ねこの手でも助けられないよ。',
  'よく似たことばには、気をつけてね。',
  '最後まで落ち着いて、耳を澄ませてみよう。',
  'この町で覚えたことを、全部見せて！',
]
export function Games() {
  const { profile: p, go, train, day } = useApp(),
    s = p.school
  const zones = units.filter((u) => u.level === s.grade && u.number % 2 === 0)
  const next = zones.find((u) => !s.stars[u.id + '.boss']) || zones[4]
  const completed = zones.filter((u) => s.stars[u.id + '.boss']).length
  const [open, set] = useState(null)
  const ready = open !== null && bossOpen(p, zones[open].id)
  const daily = dayStats(p, day)
  return (
    <SchoolPage className="studyWide">
      <div className="arcadeHero">
        <img src="./images/festival.webp" alt="" />
        <div className="row">
          <Gamepad2 size={20} /> {s.grade} ・ きょう {daily.games} 勝
        </div>
        <h1>ゲーム横丁</h1>
        <button onClick={() => go('collection')}>
          <CoinsText n={s.coins} />
          着せ替え <ChevronRight size={15} />
        </button>
      </div>
      <Resume />
      <LevelRow />
      <FestivalLinks />
      <div className="arcadeGrid">
        {games.map(([k, art, title, sub, amount]) => {
          const best = s.scores[s.grade + '.' + k] || 0
          return (
            <button
              className={'sPanel arcadeCard board' + k}
              key={k}
              onClick={() => (k === 'match' || k === 'hunt' ? go(k) : train(k))}
            >
              <div className="row spread">
                <small>{amount}</small>
                <Play size={15} fill="currentColor" />
              </div>
              <Art n={art} />
              <b>{title}</b>
              {p.prefs.zh && <span lang="zh-HK">{sub}</span>}
              <em>
                <Trophy size={15} />
                {best || '—'} {k === 'match' ? ' ・ 60秒' : ' pt'}
              </em>
            </button>
          )
        })}
        <button className="sPanel arcadeCard boardboss" onClick={() => set(zones.indexOf(next))}>
          <div className="row spread">
            <small>VS ・ 8 問</small>
            <Swords size={17} />
          </div>
          <Art n={bossIcon[zones.indexOf(next)]} face />
          <b>門番バトル</b>
          {p.prefs.zh && <span lang="zh-HK">三粒心打關主</span>}
          <em>
            <Trophy size={15} />
            {completed} / 5 クリア
          </em>
        </button>
      </div>
      <TheaterLink />
      <DetectiveLink />
      <DojoLink />
      <SweetLink />
      <div className="sTitle">
        <h2>
          <Swords />
          町の門番
        </h2>
        <span>
          {s.grade} ・ {completed} / 5
        </span>
      </div>
      <div className="schoolStack zoneList">
        {zones.map((u, i) => {
          const ok = bossOpen(p, u.id)
          const progress = pair(u.id).reduce(
            (total, v) => total + series.filter((k) => s.stars[v.id + '.' + k]).length,
            0,
          )
          const stars = s.stars[u.id + '.boss']
          return (
            <LinkBox
              key={u.id}
              title={guardian[i]}
              className={'bossLink ' + (ok ? 'bossReady' : '')}
              face
              art={bossIcon[i]}
              sub={
                district[i] +
                ' ・ ' +
                (ok ? 'ベスト ' + (s.scores[u.id + '.boss'] || 0) + ' pt' : progress + ' / 8 ステージ')
              }
              side={stars ? <Stars n={stars} /> : ok ? <Swords size={20} /> : <LockKeyhole size={18} />}
              onClick={() => set(i)}
            />
          )
        })}
      </div>
      {open !== null && (
        <Dialog title={district[open]} close={() => set(null)}>
          <div className="gateInfo">
            <Art face n={bossIcon[open]} size={112} />
            <h3>{guardian[open]}</h3>
            <p>「{gameVoice[open]}」</p>
          </div>
          <p lang="zh-HK" className="sHint">
            每課四關，兩課過晒就可以挑戰。每次有三粒心，答錯扣一粒。完成八題仲有心就過關。
          </p>
          {pair(zones[open].id).map((u) => (
            <LinkBox
              key={u.id}
              title={'第 ' + two(u.number) + ' 課 ・ ' + u.name}
              icon={cleared(p, u.id) ? <Check /> : <BookOpen />}
              sub={series.filter((k) => s.stars[u.id + '.' + k]).length + ' / 4 ステージ'}
              onClick={() => go('lesson/' + u.id)}
            />
          ))}
          <button
            className="primary gatePlay"
            disabled={!ready}
            onClick={() => {
              set(null)
              train('boss', zones[open].id)
            }}
          >
            {ready ? (
              <>
                <Swords size={18} />
                バトル開始
              </>
            ) : (
              <>
                <LockKeyhole size={16} />
                レッスンで解放
              </>
            )}
          </button>
        </Dialog>
      )}
    </SchoolPage>
  )
}

function BoardSummary({ result, replay }) {
  const { train, go } = useApp()
  const { points, grade, best, newBest, tries, coins, earned, kind, count } = result
  const missed = Object.entries(tries)
    .filter(([, hit]) => !hit)
    .map(([id]) => task(kind === 'hunt' ? 'yomi' : 'word', id))
  const accurate = Object.values(tries).filter(Boolean).length
  const n = kind === 'hunt' ? 4 : 12,
    clear = count === n
  const mode = kind === 'match' ? '60 秒' : kind === 'easy' ? '時間無制限' : 'かな探し'
  return (
    <>
      <div className="sPanel studyResult boardResult">
        {clear && <Cheer />}
        <Art n={clear ? 15 : 6} />
        <small>
          {grade} ・ {mode}
          {newBest ? ' ・ 自己ベスト！' : ''}
        </small>
        <h1>{clear ? (accurate === n ? 'パーフェクト！' : 'クリア！') : 'タイムアップ'}</h1>
        <div className="resultGrid">
          <div>
            <b>
              {count} / {n}
            </b>
            <small>{kind === 'hunt' ? '発見' : 'ペア'}</small>
          </div>
          <div>
            <b>{best}</b>
            <small>最大コンボ</small>
          </div>
          <div>
            <b>{points}</b>
            <small>スコア</small>
          </div>
        </div>
        <Prize xp={earned} coins={coins} />
        <p className="sHint" lang="zh-HK">
          第一次就答中 {accurate} 個。
          {missed.length ? '答錯或者用過提示嘅字，已經加入今日重溫。' : '再挑戰可以刷新最高分。'}
        </p>
        <div className="resultBtns">
          {!!missed.length && (
            <button className="primary" onClick={() => train('wrong', grade, missed)}>
              ミスをやり直す ・ {missed.length} <ArrowRight size={17} />
            </button>
          )}
          <button className={missed.length ? 'outline' : 'primary'} onClick={replay}>
            <RotateCcw size={17} />
            もう一回
          </button>
          <button className="sPlain" onClick={() => go('games')}>
            ゲーム横丁へ
          </button>
        </div>
      </div>
      <div className="sTitle">
        <h2>この回のことば</h2>
        <span>
          初回 {accurate} / {Object.keys(tries).length}
        </span>
      </div>
      <div className="schoolStack">
        {Object.entries(tries).map(([id, ok]) => (
          <div className="sPanel boardWord" key={id}>
            {ok ? <Check className="rightIcon" size={20} /> : <RotateCcw className="wrongIcon" size={18} />}
            <span>
              <JP text={cards[id].jp} ruby mini />
              <small lang="zh-HK">{cards[id].zh}</small>
            </span>
            <Sound line={cards[id]} iconOnly />
          </div>
        ))}
      </div>
    </>
  )
}
export function Board({ hunt = false }) {
  const { profile: p, sound } = useApp()
  const grade = p.school.grade
  const [kind, enter] = useState(null)
  const [result, end] = useState(null)
  const [celebrating, wait] = useState(false)
  const release = useRef(null)
  useEffect(() => () => clearTimeout(release.current), [])
  function finish(award) {
    if (award.kind !== 'hunt') return end(award)
    // Let the last word play out, and keep the board under the player's finger
    // until the end of the gesture. Avoid a second tap through to the score page.
    wait(true)
    release.current = setTimeout(() => {
      end(award)
      wait(false)
    }, 1050)
  }
  const best = (k) => p.school.scores[grade + '.' + k] || 0
  const title = hunt ? 'かな探し' : 'ことばペア'
  function launch(k) {
    sound.stop()
    window.scrollTo(0, 0)
    end(null)
    enter(k)
  }
  const action = (k, label) => (
    <button className={k === 'easy' ? 'outline' : 'primary'} onClick={() => launch(k)}>
      {k === 'match' ? <Clock size={18} /> : <Play size={17} />} {label}{' '}
      <small>{best(k) ? '最高 ' + best(k) : ''}</small>
    </button>
  )
  return (
    <SchoolPage className="studyMid boardPage">
      <div className="row spread boardTop">
        <Return to="games">ゲーム横丁</Return>
        <b>
          {grade} ・ {title}
        </b>
      </div>
      {result ? (
        <BoardSummary result={result} replay={() => launch(kind)} />
      ) : kind ? (
        <BoardRound grade={grade} kind={kind} end={finish} celebrating={celebrating} />
      ) : (
        <>
          <div className="sPanel boardIntro">
            <Art n={hunt ? 13 : 1} size={94} />
            <h1>{title}</h1>
            <p lang="zh-HK">
              {hunt
                ? '由漢字諗讀音，喺方格搵返對應假名。上下左右逐個撳或拖住行，搵齊四個詞就過關。'
                : '揀一個日文詞，再配對右邊嘅意思。每輪四對，完成三輪過關。連續一次答啱有額外分數。'}
            </p>
            <div className="boardActions">
              {hunt ? (
                action('hunt', 'スタート')
              ) : (
                <>
                  {action('match', '60 秒チャレンジ')}
                  {action('easy', '時間制限なし')}
                </>
              )}
            </div>
            <p className="sHint" lang="zh-HK">
              每個字只計第一次作答。中途離開會保留已做嘅學習記錄，呢局會重新開始。
            </p>
          </div>
          <LevelRow />
        </>
      )}
    </SchoolPage>
  )
}
function BoardRound({ grade, kind, end, celebrating }) {
  const { profile: p, day, update } = useApp()
  const [board, set] = useState(newBoard)
  const [count, mark] = useState(0)
  const [earned, gain] = useState({ xp: 0, coins: 0 })
  const done = useRef(false)
  const hunt = kind === 'hunt'
  function register(id, solved, finished = false, bonus = 0) {
    if (done.current) return
    const first = !Object.hasOwn(board.tries, id)
    const next = boardHit(board, id, solved, hunt ? 200 : 100)
    const after = first ? record(p, task(hunt ? 'yomi' : 'word', id), solved, day) : p
    const prizes = {
      xp: earned.xp + xp(after) - xp(p),
      coins: earned.coins + after.school.coins - p.school.coins,
    }
    const num = count + (solved ? 1 : 0)
    if (finished) {
      mark(num)
      gain(prizes)
      set(next)
      return finish(after, next, num, prizes, bonus)
    }
    if (first) update(after)
    mark(num)
    gain(prizes)
    set(next)
  }
  function finish(after, state, num, prizes, bonus = 0) {
    if (done.current) return
    done.current = true
    const points = state.points + bonus
    const newBest = points > (after.school.scores[grade + '.' + kind] || 0)
    if (Object.keys(state.tries).length) update(finishBoard(after, grade, kind, points, day, num > 0))
    end({ ...state, newBest, points, grade, count: num, kind, earned: prizes.xp, coins: prizes.coins })
    window.scrollTo(0, 0)
  }
  return (
    <>
      <div className="boardScores">
        <b>{celebrating ? 'クリア！' : count + '/' + (hunt ? '4 語' : '12 ペア')}</b>
        <b className={'chain ' + (board.chain > 1 ? 'streakOn' : '')} key={board.chain}>
          <Flame size={17} fill="currentColor" /> {board.chain} 連続
        </b>
        <b>
          <Trophy size={17} /> {board.points} pt
        </b>
      </div>
      {hunt ? (
        <Hunt grade={grade} onHit={register} />
      ) : (
        <Match
          grade={grade}
          timed={kind === 'match'}
          onHit={register}
          timeout={() => finish(p, board, count, earned)}
        />
      )}
    </>
  )
}
function Match({ grade, timed, onHit, timeout }) {
  const { sound, settings } = useApp()
  const [pages] = useState(() => newMatch(grade))
  const [page, advance] = useState(0)
  const [solved, mark] = useState([])
  const [selected, pick] = useState([null, null])
  const [flash, setFlash] = useState(null)
  const [paused, pause] = useState(false)
  const left = useRef(60000)
  const endAt = useRef(Date.now() + 60000)
  const [seconds, show] = useState(60)
  const nextClock = useRef(timeout)
  nextClock.current = timeout
  const delay = useRef(null)
  const frozen = settings || paused
  useEffect(() => () => clearTimeout(delay.current), [])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) pause(true)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    if (!timed || frozen) return
    endAt.current = Date.now() + left.current
    const tick = () => {
      const ms = endAt.current - Date.now()
      if (ms <= 0) {
        nextClock.current()
        return
      }
      show(Math.ceil(ms / 1000))
    }
    const timer = setInterval(tick, 160)
    return () => {
      left.current = Math.max(0, endAt.current - Date.now())
      clearInterval(timer)
    }
  }, [frozen, timed])
  function choose(side, id) {
    if (flash || frozen || solved.includes(id)) return
    if (timed && Date.now() >= endAt.current) return timeout()
    const curr = selected.slice()
    curr[side] = curr[side] === id ? null : id
    pick(curr)
    if (side === 0 && curr[side]) sound.play(cards[id])
    if (!curr.every(Boolean)) return
    const ok = curr[0] === curr[1],
      rowEnd = ok && solved.length === 3,
      final = rowEnd && page === 2
    onHit(
      curr[0],
      ok,
      final,
      final && timed ? Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000)) * 5 : 0,
    )
    if (final) return
    setFlash(ok ? 'nice' : 'oops')
    delay.current = setTimeout(
      () => {
        pick([null, null])
        setFlash(null)
        if (rowEnd) {
          mark([])
          advance(page + 1)
        } else if (ok) mark([...solved, curr[0]])
      },
      ok ? 280 : 520,
    )
  }
  return (
    <>
      <div className="timeBar">
        {timed ? (
          <>
            <Clock size={17} />
            <span className={seconds <= 10 ? 'lastTen' : ''}>{seconds} 秒</span>
            <progress max={60} value={seconds} />
          </>
        ) : (
          <b>時間制限なし</b>
        )}
        <b>{page + 1} / 3</b>
        <button
          className="round"
          aria-label="一時停止"
          onClick={() => {
            sound.stop()
            pause(true)
          }}
        >
          <Pause size={17} />
        </button>
      </div>
      <div className="pairBoard" aria-hidden={frozen}>
        {pages[page].map((side, j) => (
          <div key={j} className={'pairColumn ' + (j ? 'meaningCol' : 'jpCol')}>
            {side.map((id) => {
              const active = selected[j] === id,
                matched = solved.includes(id)
              return (
                <button
                  key={id}
                  lang={j ? 'zh-HK' : 'ja'}
                  className={'matchTile ' + (matched ? 'matched' : active ? flash || 'active' : '')}
                  aria-pressed={active}
                  disabled={matched || !!flash || frozen}
                  onClick={() => choose(j, id)}
                >
                  {matched ? <Check size={26} /> : j ? cards[id].zh : <JP text={cards[id].jp} mini />}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <div className={'pairFeedback ' + (flash || '')} role="status">
        {flash === 'nice' ? (
          <>
            <Check size={18} />
            ぴったり！
          </>
        ) : flash === 'oops' ? (
          <>
            <RotateCcw size={18} />
            もう一度！
          </>
        ) : (
          <span lang="zh-HK">左右各揀一張，配對日文同意思。</span>
        )}
      </div>
      {paused && !settings && (
        <Dialog title="ひとやすみ" close={() => pause(false)}>
          <div className="gateInfo">
            <Art n={5} face size={105} />
            <h3>{timed ? '残り ' + seconds + '秒' : '時間制限なし'}</h3>
          </div>
          <button className="primary" onClick={() => pause(false)}>
            <Play size={16} />
            再開する
          </button>
        </Dialog>
      )}
    </>
  )
}

function Hunt({ grade, onHit }) {
  const { sound } = useApp()
  const [board] = useState(() => newHunt(grade))
  const [round, show] = useState(0)
  const [path, set] = useState([])
  const route = useRef([])
  const [hint, showHint] = useState(false)
  const [flash, signal] = useState(null)
  const drag = useRef(null),
    delay = useRef(null)
  const target = board.targets[round]
  const c = cards[target.id]
  const visited = board.targets.slice(0, round).flatMap((t) => t.cells)
  const text = tracedText(board.tiles, path)
  function choose(next) {
    route.current = next
    set(next)
  }
  useEffect(() => () => clearTimeout(delay.current), [])
  function move(i) {
    if (flash || route.current.length === target.text.length) return
    const seq = trace(route.current, i)
    if (seq === route.current) return
    choose(seq)
    if (seq.length < target.text.length) return
    const ok = tracedText(board.tiles, seq) === target.text
    if (ok) sound.play(c)
    drag.current = null
    onHit(target.id, ok, ok && round === 3)
    signal(ok ? 'nice' : 'oops')
    if (!ok || round < 3) {
      delay.current = setTimeout(
        () => {
          if (ok) {
            show(round + 1)
            showHint(false)
          }
          signal(null)
          choose([])
        },
        ok ? 1000 : 660,
      )
    }
  }
  function start(e, i) {
    if (flash || !e.isPrimary || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointer: e.pointerId, last: i }
  }
  function glide(e) {
    if (!drag.current || e.pointerId !== drag.current.pointer) return
    const tile = document.elementFromPoint(e.clientX, e.clientY)?.closest('.letterCell')
    if (!tile) return
    const index = Number(tile.dataset.spot)
    if (drag.current.last === index) return
    if (!drag.current.traced) {
      drag.current.traced = true
      move(drag.current.last)
      if (!drag.current) return
    }
    drag.current.last = index
    move(index)
  }
  function lift(e) {
    if (drag.current?.pointer === e.pointerId && !drag.current.traced && e.type === 'pointerup')
      move(drag.current.last)
    drag.current = null
  }
  function help() {
    onHit(target.id, false)
    showHint(true)
    choose([target.cells[0]])
  }
  const point = (n) => [(n % 5) * 20 + 10, Math.floor(n / 5) * 20 + 10].join(',')
  return (
    <div className={'huntPlay ' + (flash || '')}>
      <div className="huntHead">
        <div className="huntWord">
          <b>{c.text}</b>
          <span lang="zh-HK">{c.zh}</span>
        </div>
        <div className="answerCells" role="status">
          {[...target.text].map((_, i) => (
            <b key={i}>{text[i] || '　'}</b>
          ))}
        </div>
      </div>
      <div className="letterBoard" onPointerMove={glide} onPointerUp={lift} onPointerCancel={lift}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <polyline points={path.map(point).join(' ')} />
        </svg>
        {board.tiles.map((ch, i) => (
          <button
            key={i}
            data-spot={i}
            className={
              'letterCell ' +
              (path.includes(i) ? 'traced' : visited.includes(i) ? 'found' : '') +
              (hint && target.cells[0] === i ? ' hintOrigin' : '')
            }
            aria-label={ch + ' ・ ' + (Math.floor(i / 5) + 1) + '行 ' + ((i % 5) + 1) + '列'}
            aria-pressed={path.includes(i)}
            onPointerDown={(e) => start(e, i)}
            onClick={(e) => {
              if (e.detail === 0) move(i)
            }}
          >
            {ch}
          </button>
        ))}
      </div>
      <div className="huntActions">
        <button
          className="sPlain"
          onClick={() => choose(path.slice(0, -1))}
          disabled={!!flash || !path.length}
        >
          <Undo2 size={17} />
          一つ戻す
        </button>
        <button className="sPlain" onClick={() => choose([])} disabled={!!flash || !path.length}>
          <RotateCcw size={16} />
          リセット
        </button>
        <button className="sPlain" onClick={help} disabled={!!flash || hint}>
          <Lightbulb size={17} />
          ヒント
        </button>
      </div>
      <p className="huntHint" role="status">
        {flash === 'nice' ? (
          c.text + ' ・ ' + c.reading + '　正解！'
        ) : flash === 'oops' ? (
          'もう一度！'
        ) : (
          <span lang="zh-HK">
            上下左右連字，唔可以打斜。{hint ? '橙色格係起點，呢個字會留低再練。' : '用提示會留低重練。'}
          </span>
        )}
      </p>
    </div>
  )
}
