import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  LockKeyhole,
  Play,
  RotateCcw,
  Stamp,
  Star,
  Sun,
  Trophy,
  BookOpen,
  Route,
  Plane,
  MapPin,
} from 'lucide-react'
import { cities, levels, plain, routeList } from './content'
import { bonusPhrase, completed, due, names, nextStop, streak, unlocked, xp, plus } from './game'
import { CheckMark, Dialog, Phrase, Stars, Sticker, two, useApp } from './ui'

export function Filters() {
  const { profile: p, update } = useApp()
  return (
    <div className="levels" aria-label="レベル">
      {levels.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === p.level}
          onClick={() => update({ ...p, level: l })}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
export function CityChoice({ below = false }) {
  const { profile: p, update } = useApp()
  return (
    <div className={'cities ' + (below ? 'below' : '')} aria-label="行き先">
      {Object.entries(cities).map(([id, label]) => (
        <button key={id} aria-pressed={p.city === id} onClick={() => update({ ...p, city: id })}>
          {p.city === id && <MapPin size={16} fill="currentColor" strokeWidth="1.8" />}
          {label}
        </button>
      ))}
    </div>
  )
}
function Hero() {
  const { profile: p, open } = useApp()
  const to = nextStop(p)
  return (
    <section className={'hero ' + p.city} aria-label="旅先を選ぶ">
      <img alt="" className="scenery" src={'./images/' + p.city + '.webp'} fetchPriority="high" />
      <div className="heroCopy">
        <CityChoice />
        <h1>
          {cities[p.city]}
          <span>の</span>旅
          <span className="trail" aria-hidden="true">
            <svg viewBox="0 0 86 48">
              <path
                d="M 1 37 C 23 49 54 27 40 19 C 26 11 19 42 50 32 Q 60 29 69 17"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeDasharray="4 5"
                strokeLinecap="round"
              />
            </svg>
            <Plane size={26} fill="currentColor" />
          </span>
        </h1>
        <p>
          {to.station === 1 && !p.runs[to.id] && !p.stamps[to.id]
            ? '話して、集めて、旅をしよう！'
            : plain(to.location) + ' ・ ' + to.title}
        </p>
        <button className="bigStart" onClick={() => open(to)}>
          {p.runs[to.id]
            ? '続きから'
            : p.stamps[to.id]
              ? 'もう一度挑戦'
              : to.station === 1
                ? '旅をはじめる'
                : '次の駅へ'}{' '}
          <ArrowRight size={21} strokeWidth={2.6} />
        </button>
      </div>
    </section>
  )
}
function Station({ s, active }) {
  const { profile: p, open, go } = useApp()
  const badge = p.stamps[s.id],
    can = unlocked(p, s),
    running = p.runs[s.id]
  const [locked, show] = useState(false)
  const prev = routeList(s.city, s.level)[s.station - 2]
  return (
    <li className={'station ' + (active ? 'active ' : '') + (badge ? 'passed ' : !can ? 'locked ' : '')}>
      <span className="node">{badge ? <Check size={17} strokeWidth={3} /> : two(s.station)}</span>
      <button type="button" className="stopCard" onClick={() => (can ? open(s) : show(true))}>
        <Sticker n={s.icon} />
        <span className="stopText">
          <span className="stopTitle">
            {plain(s.location)} {running && <span className="running">途中</span>}
          </span>
          <span className="stopSub">{s.title}</span>
        </span>
        <span className="endStop">
          {badge ? <Stars n={badge.stars} /> : active ? <span className="now">ここから</span> : null}
          <span className="circleControl">
            {active ? (
              <Play fill="currentColor" size={18} />
            ) : can ? (
              <ChevronRight size={24} />
            ) : (
              <LockKeyhole size={19} />
            )}
          </span>
        </span>
      </button>
      {locked && (
        <Dialog title={plain(s.location) + 'へ'} close={() => show(false)}>
          <div className="lockedInfo">
            <Sticker n={s.icon} size={106} />
            <h3>{s.title}</h3>
            <p lang="zh-HK">{s.goal}</p>
            <p>
              <LockKeyhole size={16} /> {plain(prev.location)}をクリアすると解放されます。
            </p>
            <button
              className="primary"
              onClick={() => {
                show(false)
                open(routeList(p.city, p.level).find((v) => !p.stamps[v.id]))
              }}
            >
              今の駅へ <ArrowRight size={17} />
            </button>
            <button className="linkBtn" onClick={() => go('book/' + s.id)}>
              会話だけ見る <ChevronRight size={16} />
            </button>
          </div>
        </Dialog>
      )}
    </li>
  )
}
function RouteList() {
  const { profile: p } = useApp()
  const list = routeList(p.city, p.level)
  const progress = completed(p, p.city, p.level)
  const to = nextStop(p)
  return (
    <section className="routeArea">
      <div className="sectionHead">
        <h2>
          <Route />
          旅のルート
        </h2>
        <Filters />
      </div>
      <div className="routeSummary">
        <span>
          {p.level}・{names[p.level]}
        </span>
        <progress max="5" value={progress} aria-label="ルートの進み具合" />
        <span>{progress} / 5 駅</span>
      </div>
      <ol className="rail">
        {list.map((s) => (
          <Station key={s.id} s={s} active={to.id === s.id} />
        ))}
      </ol>
    </section>
  )
}
export function Seal({ s, empty = false }) {
  return (
    <span className={'seal ' + (empty ? 'empty ' : '') + s.city}>
      {empty ? (
        <Stamp size={25} strokeWidth={1.5} />
      ) : (
        <>
          <Sticker n={s.icon} />
          <span>{two(s.station)}</span>
        </>
      )}
    </span>
  )
}
function PassportWindow() {
  const { profile: p, go } = useApp()
  const list = routeList(p.city, p.level)
  return (
    <section className="paper passportWindow">
      <div className="sectionHead">
        <h3>
          <Stamp />
          旅のスタンプ
        </h3>
        <button className="textButton" onClick={() => go('passport')}>
          すべて <ChevronRight size={14} />
        </button>
      </div>
      <div className="seals">
        {list.map((s) => (
          <Seal s={s} key={s.id} empty={!p.stamps[s.id]} />
        ))}
      </div>
      <small>
        {completed(p, p.city, p.level) === 5
          ? '全駅クリア！次の旅へ進みましょう。'
          : '駅をクリアしてスタンプを集めよう。'}
      </small>
    </section>
  )
}
export function TodayCard() {
  const { profile: p, day, go } = useApp()
  const d = p.days[day],
    count = d?.stops || 0
  const targets = due(p, day).length
  return (
    <section className="paper todayCard">
      <div className="sectionHead">
        <h3>
          <Sun />
          今日のミッション
        </h3>
        <span className="xpLabel">
          <Star size={15} fill="currentColor" />
          +10 XP
        </span>
      </div>
      <div className="dailyRow">
        <CheckMark yes={count > 0} />
        {count > 0 ? '今日の目標を達成！' : 'ひと駅クリアしよう'}
        <b>{Math.min(1, count)} / 1</b>
      </div>
      <progress max="1" value={Math.min(1, count)} aria-label="今日のミッション" />
      <div className="dash" />
      <button className="reviewLink" onClick={() => go('review')}>
        <RotateCcw size={17} />
        <span>今日の復習</span>
        <b>{targets} 件</b>
        <ChevronRight size={17} />
      </button>
    </section>
  )
}
function DailyCard() {
  const { day, go } = useApp(),
    item = bonusPhrase(day)
  return (
    <section className="paper phraseDay">
      <div className="sectionHead">
        <h3>
          <BookOpen />
          旅のひとこと
        </h3>
        <button aria-label="フレーズ帳へ" className="textButton" onClick={() => go('book')}>
          <ArrowUpRight size={19} />
        </button>
      </div>
      <Phrase line={item} translation saved={false} />
    </section>
  )
}
export function MapPage() {
  const { go } = useApp()
  return (
    <>
      <Hero />
      <div className="dashboard">
        <RouteList />
        <aside className="sidebar">
          <TodayCard />
          <PassportWindow />
          <DailyCard />
          <button className="kanaLink" onClick={() => go('kana')}>
            <span className="kanaTile">あ</span>
            <span>
              五十音から練習<small>ひらがな・カタカナ</small>
            </span>
            <ChevronRight />
          </button>
        </aside>
      </div>
    </>
  )
}
export function ProgressPage() {
  const { profile: p, day, go, open, sound } = useApp()
  const [sel, set] = useState(null)
  const count = Object.keys(p.stamps).length
  const total = Object.values(p.stamps).filter((b) => b.bonus).length
  return (
    <div className="standard">
      <div className="sectionHead">
        <h1>旅のパスポート</h1>
        <button className="outline" onClick={() => go('review')}>
          <RotateCcw size={16} /> 復習 {due(p, day).length}
        </button>
      </div>
      <section className="passportCover">
        <div className="pStats">
          {[
            [count + ' / 50', 'スタンプ'],
            [total, '豆知識'],
            [xp(p), '総合 XP'],
            [streak(p.days, day) + '日', '連続日数'],
          ].map(([num, lab]) => (
            <div key={lab}>
              <strong>{num}</strong>
              <span>{lab}</span>
            </div>
          ))}
        </div>
        <div className="week">
          {Array.from({ length: 7 }, (_, i) => plus(day, i - 6)).map((d) => (
            <span className={d === day ? 'today' : ''} key={d}>
              <small>{d.slice(5).replace('-', '/')}</small>
              <CheckMark yes={!!p.days[d]} />
            </span>
          ))}
        </div>
      </section>
      <section className="paper album">
        <div className="sectionHead">
          <h2>
            <Stamp />
            スタンプ帳
          </h2>
          <CityChoice below />
        </div>
        <p lang="zh-HK">每站通關可蓋印。答啱豆知識加金星，五站集齊就有路線獎章。</p>
        {levels.map((level) => (
          <div className="albumRow" key={level}>
            <div className="row">
              <b>{level}</b>
              {names[level]} <small>{completed(p, p.city, level)} / 5 駅</small>
              {completed(p, p.city, level) === 5 && (
                <strong>
                  <Trophy size={19} />
                  制覇
                </strong>
              )}
            </div>
            <div className="stamps">
              {routeList(p.city, level).map((s) => (
                <button key={s.id} onClick={() => set(s)}>
                  <Seal s={s} empty={!p.stamps[s.id]} />
                  {p.stamps[s.id]?.bonus && <Star className="gilt" size={17} fill="#ffbd38" />}
                  <span>{plain(s.location)}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
      {sel && (
        <Dialog
          title={plain(sel.location)}
          close={() => {
            sound.stop()
            set(null)
          }}
        >
          <div className="lockedInfo">
            <Sticker n={sel.icon} size={106} />
            <h3>{sel.title}</h3>
            {p.stamps[sel.id] ? (
              <>
                <Stars n={p.stamps[sel.id].stars} />
                <small>
                  {p.stamps[sel.id].day} ・ {p.stamps[sel.id].hard ? '実戦クリア' : 'クリア'}
                </small>
                <div className="fact">
                  <b>旅の豆知識</b>
                  <p lang="zh-HK">{sel.fact}</p>
                  <Phrase line={sel.keepsake} full translation />
                </div>
              </>
            ) : (
              <p lang="zh-HK">{sel.goal}</p>
            )}
            {unlocked(p, sel) ? (
              <button className="primary" onClick={() => open(sel)}>
                {p.stamps[sel.id] ? 'もう一度挑戦' : 'この駅へ'} <ArrowRight size={17} />
              </button>
            ) : (
              <p>
                <LockKeyhole size={16} /> {plain(routeList(sel.city, sel.level)[sel.station - 2].location)}
                をクリアして解放
              </p>
            )}
            <button className="linkBtn" onClick={() => go('book/' + sel.id)}>
              会話を見る <ChevronRight size={16} />
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
