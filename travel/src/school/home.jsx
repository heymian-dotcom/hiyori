import { TheaterLink } from './theater'
import { GoalLink } from './planner'
import { useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Check,
  Gift,
  NotebookPen,
  Target,
  CalendarDays,
  MapPinned,
  BookMarked,
  Sparkles,
  Ticket,
  CheckCheck,
  Play,
  ShoppingBag,
  Flame,
  LockKeyhole,
  Star,
} from 'lucide-react'
import { useApp, Dialog, two } from '../ui'
import { xp, streak, due } from '../game'
import { units, words } from './course'
import {
  dailyGoals,
  dayStats,
  dueList,
  claim,
  claimWeek,
  weekDays,
  weeklyReady,
  earnOutfit,
  nextQuest,
  cleared,
  bossOpen,
  unitScore,
} from './engine'
import { prices, outfits, series, bossIcon, district, activities } from './questions'
import { Art, CoinsText, Grade, LinkBox, SchoolPage, Topline, Return, Resume, Cheer } from './common'
import { SweetLink } from './festival'

function MissionBoard() {
  const { profile: p, day, go, train, update, notify } = useApp()
  const list = dailyGoals(p, day),
    done = list.filter((x) => x.done).length
  const d = dayStats(p, day)
  const [shower, set] = useState(false)
  function redeem() {
    if (done !== 3 || d.chest) return
    update(claim(p, day))
    set(true)
    notify('宝箱を開けた！  +15 XP ・ +15 コイン')
  }
  return (
    <section className="sPanel missions">
      {shower && <Cheer />}
      <div className="row spread">
        <h2>
          <Target size={21} />
          今日のミッション
        </h2>
        <span className="missionTotal">{done} / 3</span>
      </div>
      <div className="missionSet">
        {list.map((g, i) => (
          <button
            key={g.link}
            className={g.done ? 'arrived' : ''}
            onClick={() => (g.link === 'echo' ? train('echo') : go(g.link))}
          >
            <i>{g.done ? <Check size={16} strokeWidth={3} /> : i + 1}</i>
            <span>{g.title}</span>
            <b>
              {Math.min(g.now, g.goal)} / {g.goal}
            </b>
            <ChevronRight size={14} />
          </button>
        ))}
      </div>
      <button
        className={'chest ' + (done === 3 ? 'readyChest' : '')}
        disabled={done < 3 || d.chest}
        onClick={redeem}
      >
        <Art n={7} />
        {d.chest ? (
          <>
            <CheckCheck size={17} />
            今日の宝箱を受け取った
          </>
        ) : done === 3 ? (
          '宝箱を開ける'
        ) : (
          <>あと{3 - done}つで宝箱</>
        )}{' '}
        {!d.chest && <CoinsText n="+15" />}
      </button>
    </section>
  )
}

export function QuickLinks() {
  const { profile: p, day, go, train } = useApp()
  const n = dueList(p, day).length
  return (
    <div className="quickStudy">
      {[
        [1, '単語帳', 'words'],
        [2, '会話', 'echo'],
        [3, '文法', 'sentence'],
        [0, 'おさらい', 'memory'],
      ].map(([icon, label, k]) => (
        <button
          key={k}
          className={'quick' + icon}
          onClick={() => (['words', 'memory'].includes(k) ? go(k) : train(k))}
        >
          <Art n={icon} />
          <span>{label}</span>
          {k === 'memory' && n > 0 && <small>{n}</small>}
        </button>
      ))}
    </div>
  )
}
function Hero() {
  const { profile: p, go, day, train } = useApp()
  const s = p.school
  const active = s.work && !s.work.result
  const d = dayStats(p, day),
    n = dueList(p, day, s.grade).length
  const done = d.adventure
  return (
    <section className="townHero">
      <img src="./images/town.webp" alt="" fetchPriority="high" />
      <div className="townCopy">
        <Grade />
        <h1>{done ? '今日も大成功！' : '今日の冒険'}</h1>
        <p lang="zh-HK">
          {active
            ? '繼續上次嘅練習'
            : done
              ? '完成咗！去挑戰新一關'
              : n
                ? '新題＋到期重溫 ・ ' + s.goal + ' 題'
                : '單詞、聽力同開口講 ・ ' + s.goal + ' 題'}
        </p>
        <button
          className="primary bigStart todayStart"
          onClick={() => (active ? go('session') : done ? go('learn') : train('today'))}
        >
          {active ? 'つづきから' : done ? '次のレッスン' : '冒険スタート'}
          <ArrowRight size={19} strokeWidth={2.6} />
        </button>
      </div>
    </section>
  )
}
export function Weekly() {
  const { profile: p, day, update, notify } = useApp()
  const dates = weekDays(day),
    n = dates.filter((d) => p.days[d]).length
  const paid = p.school.weeks.includes(dates[0])
  const ready = weeklyReady(p, day)
  return (
    <section className="sPanel weekly">
      <div className="row spread">
        <h2>
          <CalendarDays size={19} />
          今週のきろく
        </h2>
        <b>
          <Flame size={17} className="flame" fill="currentColor" />
          {streak(p.days, day)}日連続
        </b>
      </div>
      <div className="weekRow">
        {dates.map((d, i) => (
          <div key={d} className={(p.days[d] ? 'played ' : '') + (d === day ? 'now' : '')}>
            <span>{'月火水木金土日'[i]}</span>
            <b>{p.days[d] ? <Check size={18} strokeWidth={3} /> : Number(d.slice(-2))}</b>
          </div>
        ))}
      </div>
      <button
        className="weekClaim"
        disabled={!ready}
        onClick={() => {
          update(claimWeek(p, day))
          notify('今週のボーナス！ +30 コイン')
        }}
      >
        <Gift size={18} />
        {paid ? (
          '今週のボーナス獲得'
        ) : ready ? (
          'ボーナスを受け取る'
        ) : (
          <span lang="zh-HK">今週再玩 {4 - n} 日</span>
        )}
        <CoinsText n="+30" />
      </button>
    </section>
  )
}
function Journey() {
  const { profile: p, go, train } = useApp()
  const { u, kind } = nextQuest(p),
    boss = kind === 'boss',
    s = p.school
  const area = Math.floor((u.number - 1) / 2)
  return (
    <div className="journey">
      <div className="row spread">
        <h2>
          <MapPinned size={21} />
          ことばの町
        </h2>
        <button className="sPlain" onClick={() => go('learn')}>
          全10課 <ChevronRight size={17} />
        </button>
      </div>
      <button className="townNext" onClick={() => (boss ? train('boss', u.id) : go('lesson/' + u.id))}>
        <Art n={boss ? bossIcon[area] : [9, 14, 13, 11, 10][area]} face={boss} />
        <span>
          <small>
            {s.grade} ・ {boss ? '門番バトル' : '第 ' + two(u.number) + ' 課'}　{district[area]}
          </small>
          <b>{boss ? '門番に挑戦！' : u.name}</b>
          <span className="partMeter">
            {series.map((k) => (
              <i key={k} className={s.stars[u.id + '.' + k] ? 'full' : ''} />
            ))}
            <em>{boss ? 'BOSS' : kind ? activities[kind] : 'クリア'}</em>
          </span>
        </span>
        <i className="sPlay">
          <Play size={17} fill="currentColor" />
        </i>
      </button>
    </div>
  )
}
function Player() {
  const { profile: p, go } = useApp(),
    s = p.school
  const level = Math.floor(Math.sqrt(xp(p) / 60)) + 1
  return (
    <button className="sPanel homePlayer" onClick={() => go('collection')}>
      <Art face n={s.wear} />
      <span>
        <small>
          Lv.{level}　 {outfits[s.wear]}
        </small>
        <b>しばの着せ替え</b>
      </span>
      <CoinsText n={s.coins} />
      <ChevronRight size={17} />
    </button>
  )
}
export function Home() {
  const { profile: p, day, go } = useApp()
  const travel = due(p, day).length
  return (
    <SchoolPage className="home">
      <Hero />
      <div className="homeQuick">
        <Resume exclude="study" />
        <GoalLink />
        <div className="row spread">
          <h2>
            <Sparkles size={20} />
            さくっと練習
          </h2>
          <button className="sPlain" onClick={() => go('notes')}>
            <NotebookPen size={16} />
            マイカード
          </button>
        </div>
        <QuickLinks />
      </div>
      <MissionBoard />
      <Journey />
      <div className="homeWeek">
        <TheaterLink />
        <Player />
        <Weekly />
        <SweetLink />
      </div>
      <div className="extras">
        <LinkBox
          art={12}
          title="ゲーム横丁"
          sub="ペア合わせ・かな探し・門番バトル"
          onClick={() => go('games')}
        />
        <LinkBox art={5} title="JLPT 模試" sub="N5 〜 N1 ・ 弱点をチェック" onClick={() => go('jlpt')} />
        <LinkBox
          art={11}
          title="東京・大阪の旅"
          sub={travel ? '復習 ' + travel + ' 件' : Object.keys(p.stamps).length + ' / 50 駅 ・ 実践会話'}
          onClick={() => go('map')}
        />
        <LinkBox art={8} title="五十音" sub="ひらがな・カタカナ" onClick={() => go('kana')} />
      </div>
    </SchoolPage>
  )
}
export function Collection() {
  const { profile: p, update, go } = useApp()
  const s = p.school
  const [selected, look] = useState(null),
    [shine, set] = useState(false)
  const money = s.coins,
    owned = s.owned.includes(selected)
  const badges = [
    [
      '単語見習い',
      1,
      words.filter((w) =>
        ['word', 'reverse', 'card', 'hear', 'spell', 'yomi', 'context'].some(
          (k) => s.memory[w.key + '.' + k]?.paid,
        ),
      ).length,
      10,
    ],
    [
      '声の達人',
      2,
      Object.keys(s.memory).filter((k) => /\.(talk|recite)$/.test(k) && s.memory[k].paid).length,
      10,
    ],
    ['読書家', 14, units.filter((u) => s.memory[u.id + 'r.read']?.paid).length, 5],
    ['町の英雄', 15, units.filter((u) => bossOpen(p, u.id) && s.stars[u.id + '.boss']).length, 5],
    ['試験の星', 5, Object.values(s.log).reduce((n, d) => n + d.tests, 0), 3],
    ['文化祭の主役', 2, s.endings.length, 10],
    ['旅の達人', 11, Object.keys(p.stamps).length, 10],
  ]
  return (
    <SchoolPage className="studyWide">
      <Return />
      <Topline title="コレクション" icon={s.wear} face sub="用金幣換造型，陪你一齊過關。">
        <CoinsText n={money} />
      </Topline>
      <SweetLink />
      <div className="row spread sTitle">
        <h2>
          <ShoppingBag size={19} />
          しばの着せ替え
        </h2>
        <b>
          {s.owned.length} / {prices.length}
        </b>
      </div>
      <div className="shopGrid">
        {prices.map((price, i) => (
          <button
            key={i}
            className={'sPanel wardrobe ' + (s.wear === i ? 'wearing' : '')}
            onClick={() => {
              look(i)
              set(false)
            }}
          >
            <Art n={i} face />
            <b>{outfits[i]}</b>
            {s.wear === i ? (
              <small>
                <Check size={15} /> 装備中
              </small>
            ) : s.owned.includes(i) ? (
              <small>着せ替える</small>
            ) : (
              <CoinsText n={price} />
            )}
          </button>
        ))}
      </div>
      {selected !== null && (
        <Dialog title={outfits[selected]} close={() => look(null)}>
          <div className="tryOn">
            {shine && <Cheer />}
            <Art n={selected} face size={158} />
            {s.wear === selected ? (
              <b>
                <Check />
                装備中
              </b>
            ) : (
              <button
                className="primary"
                disabled={!owned && money < prices[selected]}
                onClick={() => {
                  update(earnOutfit(p, selected))
                  set(true)
                }}
              >
                {owned
                  ? '着せ替える'
                  : money >= prices[selected]
                    ? prices[selected] + ' コインで交換して着る'
                    : 'あと ' + (prices[selected] - money) + ' コイン'}
              </button>
            )}
            <button className="sPlain" onClick={() => look(null)}>
              コレクションに戻る
            </button>
          </div>
        </Dialog>
      )}
      <div className="row spread sTitle">
        <h2>
          <Star size={19} />
          バッジ
        </h2>
        <span>
          {badges.filter((b) => b[2] >= b[3]).length} / {badges.length}
        </span>
      </div>
      <div className="grid2">
        {badges.map(([title, art, n, target]) => (
          <div key={title} className={'sPanel badgeRow ' + (n >= target ? '' : 'unearned')}>
            <Art n={art} />
            <div>
              <b>{title}</b>
              <small>{n >= target ? '獲得！' : n + ' / ' + target}</small>
            </div>
            {n >= target ? <Check size={16} /> : <LockKeyhole size={15} />}
          </div>
        ))}
      </div>
      <div className="sTitle">
        <h2>
          <BookMarked size={19} />
          学習の足あと
        </h2>
      </div>
      <div className="grid2">
        <Weekly />
        <div className="schoolStack">
          <LinkBox
            art={9}
            title={'全 ' + units.filter((u) => cleared(p, u.id)).length + ' / 50 課クリア'}
            sub={units.reduce((n, u) => n + unitScore(p, u.id), 0) + ' / 600 レッスンスター'}
            onClick={() => go('learn')}
          />
          <LinkBox
            icon={<Ticket />}
            title="旅のパスポート"
            sub={'累計 ' + xp(p) + ' XP'}
            onClick={() => go('passport')}
          />
        </div>
      </div>
    </SchoolPage>
  )
}
