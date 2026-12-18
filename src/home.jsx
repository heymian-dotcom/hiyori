import React, { useState } from 'react'
import {
  House,
  Map,
  BookMarked,
  Trophy,
  ChevronDown,
  ChevronRight,
  Flag,
  ChartNoAxesColumnIncreasing,
  Clock3,
  Play as Triangle,
  Zap,
  CalendarDays,
  PawPrint,
  Check,
  Quote,
  Settings2,
} from 'lucide-react'
import { useStudy, Fire, Star, Art, Play, JP, Save, Modal } from './ui'
import { ClassroomLink } from './classroom'
import { lessons, topics, stages, stageLabels, dayNumber } from './course'
import { goal, claim, drills, reviewDeck, recommended, week, startRound } from './study'

export const pages = [
  ['home', '學習首頁', House],
  ['courses', '情境課程', Map],
  ['library', '我的句庫', BookMarked],
  ['achievements', '學習成就', Trophy],
]
export function Header({ page }) {
  const { user, p, streak, go } = useStudy()
  const [show, set] = useState(false)
  return (
    <>
      <header>
        <div className="container headerInner">
          <a href="#home" className="brand">
            <Art id="shiba" />
            日語日和
          </a>
          <nav>
            {pages.map(([id, label, Icon]) => (
              <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}>
                <Icon size={21} strokeWidth={2.3} />
                {label}
              </a>
            ))}
          </nav>
          <div className="rightNav">
            <button className="stat" title="連續學習日數" onClick={() => go('achievements')}>
              <Fire /> {streak} 天
            </button>
            <button className="stat" onClick={() => go('achievements')}>
              <Star size={25} /> {p.xp} XP
            </button>
            <i className="divider" />
            <button
              className="profile"
              aria-label={'切換學員及設定，現時係 ' + user}
              onClick={() => set(true)}
            >
              <Art id={user} className={'avatar ' + user} />
              <span>{user}</span>
              <ChevronDown size={16} strokeWidth={2.6} />
            </button>
          </div>
        </div>
      </header>
      {show && <Profile close={() => set(false)} />}
    </>
  )
}
function Profile({ close }) {
  const { user, switchUser, p, update, notify } = useStudy()
  return (
    <Modal title="切換學員" close={close}>
      <div className="profileOptions">
        {['Amanda', 'Iris'].map((who) => (
          <button
            key={who}
            className={who === user ? 'chosen' : ''}
            onClick={() => {
              if (who !== user) switchUser(who)
              close()
            }}
          >
            <Art id={who} className={'avatar ' + who} />
            {who}
            {who === user && <Check size={18} />}
          </button>
        ))}
      </div>
      <h3>
        <Settings2 size={20} /> {user} 嘅起步程度
      </h3>
      <div className="levels">
        {stages.map((n, i) => (
          <button
            key={n}
            className={p.level === n ? 'chosen' : ''}
            onClick={() => {
              update({ ...p, level: n })
              notify('已按 ' + n + ' 推薦任務')
            }}
          >
            {n}
            <small>{stageLabels[i]}</small>
          </button>
        ))}
      </div>
      <p>完成同級任務就會自動進階。你亦可以隨時去「情境課程」自由揀課。</p>
      <p className="muted">進度只會分開儲存喺呢個瀏覽器。錄音只供即時重聽，唔會上載或儲存。</p>
    </Modal>
  )
}
function Hero() {
  const { p, today, start } = useStudy()
  const resume = p.record?.kind === 'lesson'
  const l = resume ? lessons[p.record.lesson - 1] : recommended(p, today)
  const title = l.number === 1 ? 'はじめまして、よろしくお願いします。' : l.turns[0].reply
  const action = resume ? '繼續挑戰' : p.done.includes(l.number) ? '重溫挑戰' : '開始挑戰'
  return (
    <section className="hero">
      <Art id="tokyo" className="heroArt" />
      <div className="petals" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="heroContent">
        <div className="mission">
          <span>
            <Flag size={16} fill="currentColor" />
            今日任務
          </span>
          <b>{dayNumber(l)}</b>
        </div>
        <h1>{l.title}</h1>
        <div className={'tagline ' + (title.length > 32 ? 'long' : '')}>
          <JP text={title} kana={false} />
          <Play key={l.number} {...(l.number === 1 ? { id: 'intro' } : { t: l.turns[0] })} />
        </div>
        <div className="meta">
          <span>
            <ChartNoAxesColumnIncreasing strokeWidth={3.6} size={19} /> {l.level}{' '}
            {['基礎', '中級', '進階'][stages.indexOf(l.level)]}
          </span>
          <i />
          <span>
            <Clock3 size={17} strokeWidth={2.4} /> 約 5 分鐘
          </span>
          <i />
          <span>
            <Star size={19} /> +30 XP
          </span>
        </div>
        <button className="primary heroBtn" onClick={() => start(startRound('lesson', l.turns, l.number))}>
          <Triangle size={18} fill="currentColor" strokeWidth={2.7} />
          {action}
        </button>
      </div>
    </section>
  )
}
export function LearningCard() {
  const { p, update, today, streak } = useStudy()
  const [open, set] = useState(false)
  const xp = p.days[today] || 0
  const eligible = xp >= goal
  const received = p.rewards.includes(today)
  return (
    <section className="panel tracking">
      <div className="row">
        <h2>
          <Fire size={27} />
          連續學習 <em>{streak}</em> 天
        </h2>
        <CalendarDays size={20} color="#af9c87" />
      </div>
      <div className="week">
        {week(today).map(({ date, label }) => (
          <div
            key={date}
            title={date + ' · ' + (p.days[date] || 0) + ' XP'}
            className={(date === today ? 'today ' : '') + (p.days[date] ? 'studied' : '')}
          >
            <span>{label}</span>
            <div>
              {p.days[date] ? (
                <Check size={19} strokeWidth={3.3} />
              ) : (
                <PawPrint size={16} fill="currentColor" strokeWidth={1.5} />
              )}
            </div>
          </div>
        ))}
      </div>
      <button
        className={'dailyGoal ' + (eligible && !received ? 'ready' : '')}
        onClick={() => set(true)}
        aria-label="每日目標寶箱"
      >
        <div>
          <div className="row">
            <b>每日目標</b>
            <span>
              <strong>{xp}</strong> / {goal} XP
            </span>
          </div>
          <div className="track">
            <div style={{ width: Math.min(100, (100 * xp) / goal) + '%' }} />
          </div>
        </div>
        <Art id="treasure" />
        {received && <Check className="received" size={21} />}
      </button>
      {open && (
        <Modal title="每日目標寶箱" close={() => set(false)}>
          <div className="center">
            <Art className="reward" id={received ? 'star' : 'treasure'} />
            <h2>
              {received
                ? '獎勵已領取！'
                : eligible
                  ? '達成今日目標！'
                  : '仲差 ' + (goal - xp) + ' XP 就開到寶箱'}
            </h2>
            <p>
              {received
                ? '已獲得 10 XP，聽日再嚟挑戰啦！'
                : eligible
                  ? '開寶箱額外獲得 10 XP。'
                  : '完成一課情境課程可獲得 30 XP，每次快速練習可獲得 10 XP。'}
            </p>
            <button
              className="primary"
              onClick={() => {
                if (eligible && !received) update(claim(p, today))
                else set(false)
              }}
            >
              {eligible && !received ? '領取 +10 XP' : '知道喇'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
function Quick() {
  const { p, today, start } = useStudy()
  return (
    <section>
      <h2>
        <Zap size={25} color="#f69a19" strokeWidth={2.1} fill="#ffcb39" />
        快速練習
      </h2>
      <div className="quickList">
        {drills.map((d) => {
          const active = p.record?.kind === d.id
          return (
            <button
              key={d.id}
              className={'quick ' + d.id}
              onClick={() => start(active ? p.record : startRound(d.id, reviewDeck(p, today, d.id)))}
            >
              <span className="quickArrow">
                <ChevronRight size={17} strokeWidth={3} />
              </span>
              <Art id={d.icon} />
              <b>{d.title}</b>
              <span>{active ? '繼續上次練習' : d.desc}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function TopicCard({ topic }) {
  const { p } = useStudy()
  const ls = lessons.filter((l) => l.topic === topic.id)
  const cnt = ls.filter((l) => p.done.includes(l.number)).length
  return (
    <a className="topicCard panel" href={'#courses/' + topic.id}>
      <Art id={topic.id} />
      <div>
        <div className="row">
          <b>{topic.title}</b>
          <ChevronRight size={18} />
        </div>
        <span>
          {cnt} / {ls.length} 課
        </span>
        <div className="track">
          <div style={{ width: (100 * cnt) / ls.length + '%' }} />
        </div>
      </div>
    </a>
  )
}
function Sentence() {
  const { today, p, start } = useStudy()
  const l = recommended(p, today)
  const t = l.turns[1]
  return (
    <section className="panel sentence">
      <div className="row">
        <h2>
          <Quote size={23} color="#f38d54" fill="#f38d54" />
          每日一句
        </h2>
        <Save t={t} />
      </div>
      <div className="phrase">
        <JP text={t.reply} />
      </div>
      <p>{t.zh}</p>
      <div className="row">
        <Play t={t} label="聽示範" />
        <button className="link" onClick={() => start(startRound('speak', [t]))}>
          跟住講 <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}
export default function Home() {
  return (
    <>
      <Hero />
      <ClassroomLink />
      <div className="homeGrid">
        <Quick />
        <LearningCard />
        <section className="explore">
          <div className="row">
            <h2>
              <Map size={24} color="#4b9976" fill="#c3e9d7" />
              情境課程
            </h2>
            <a href="#courses" className="link">
              查看全部 <ChevronRight size={17} />
            </a>
          </div>
          <div className="topics">
            {topics.map((topic) => (
              <TopicCard key={topic.id} topic={topic} />
            ))}
          </div>
        </section>
        <Sentence />
      </div>
    </>
  )
}
