import React, { useState } from 'react'
import {
  House,
  BriefcaseBusiness,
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
import { ShareLink } from './welcome'
import { WorldLink } from './world'
import { HoldingLink } from './branch'
import { Help } from './ui'
import { ClassroomLink } from './classroom'
import { lessons, turns, topics, stages, stageLabels, dayNumber } from './course'
import { caseLink } from './field'
import { MyProfile, Plan, LevelSelect, SampleSpeaker, Backup } from './profiles'
import {
  dailyTarget,
  claim,
  drills,
  dueSkills,
  skillNames,
  reviewDeck,
  recommended,
  week,
  startRound,
} from './study'

export const pages = [
  ['home', 'ホーム', House],
  ['courses', 'レッスン', Map],
  ['cases', '海外監査', BriefcaseBusiness],
  ['library', 'フレーズ帳', BookMarked],
  ['achievements', '学習記録', Trophy],
]
export function Header({ page }) {
  const { account, p, streak, go } = useStudy()
  const [show, set] = useState(false)
  return (
    <>
      <header>
        <div className="container headerInner">
          <a href="#home" className="brand">
            <Art id="shiba" />
            日本語日和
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
            <button className="stat" title="連続学習日数" onClick={() => go('achievements')}>
              <Fire /> {streak} 日
            </button>
            <button className="stat" onClick={() => go('achievements')}>
              <Star size={25} /> {p.xp} XP
            </button>
            <i className="divider" />
            <button
              className="profile"
              aria-label={'プロフィールと設定　' + account.name}
              onClick={() => set(true)}
            >
              <Art id={p.avatar || 'shiba'} className={'avatar ' + (p.avatar || 'shiba')} />
              <span>{account.name}</span>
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
  const { p, update, notify, go } = useStudy()
  return (
    <Modal title="プロフィールと設定" close={close}>
      <MyProfile close={close} />
      <h3>
        <Settings2 size={20} /> 学習レベル
      </h3>
      <LevelSelect
        p={p}
        update={(profile) => {
          update(profile)
          notify('おすすめを' + profile.level + 'から表示します')
        }}
      />
      {p.level === 'N1' ? (
        <>
          <p>会議の含み、文書読解、役員への提案を練習する上級編です。</p>
          <button
            className="link n1Go"
            onClick={() => {
              close()
              go('cases/n1')
            }}
          >
            N1編へ <ChevronRight size={17} />
          </button>
        </>
      ) : (
        <p>今のレベルを終えると自動で次へ。「レッスン」から自由に選ぶこともできます。</p>
      )}
      <Plan p={p} update={update} />
      <h3>音声の速さ</h3>
      <div className="levels">
        {[0.9, 1, 1.15].map((speed) => (
          <button
            key={speed}
            className={(p.speed ?? 1) === speed ? 'chosen' : ''}
            aria-pressed={(p.speed ?? 1) === speed}
            onClick={() => update({ ...p, speed })}
          >
            {speed}×
          </button>
        ))}
      </div>
      <SampleSpeaker />
      <p className="muted">録音はその場で聞くだけで、送信も保存もされません。</p>
      <Backup />
      <ShareLink />
    </Modal>
  )
}
function Hero() {
  const { p, today, start, go } = useStudy()
  const resume = p.record?.kind === 'lesson'
  const l = resume ? lessons[p.record.lesson - 1] : recommended(p, today)
  const preview = !resume && l.arc && l.level === 'N4' && !p.done.includes(l.number)
  const question = l.arc || (resume && p.record.hard)
  const title =
    l.number === 1 ? 'はじめまして、よろしくお願いします。' : question ? l.turns[0].prompt : l.turns[0].reply
  const action = resume ? '続きから' : p.done.includes(l.number) ? 'もう一度挑戦' : '挑戦する'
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
            今日の課題
          </span>
          <b>{dayNumber(l)}</b>
        </div>
        <h1>{l.title}</h1>
        <div className={'tagline ' + (title.length > 32 ? 'long' : '')}>
          <JP text={title} kana={false} />
          <Play
            key={l.number}
            {...(l.number === 1 ? { id: 'intro' } : { t: l.turns[0], part: question ? 'q' : 'a' })}
          />
        </div>
        <div className="meta">
          <span>
            <ChartNoAxesColumnIncreasing strokeWidth={3.6} size={19} /> {l.level}{' '}
            {stageLabels[stages.indexOf(l.level)]}
          </span>
          <i />
          <span>
            <Clock3 size={17} strokeWidth={2.4} /> 約 {l.reading ? 10 : l.meeting || l.arc ? 8 : 5} 分
          </span>
          <i />
          <span>
            <Star size={19} /> +30 XP
          </span>
        </div>
        <button
          className="primary heroBtn"
          onClick={() =>
            preview ? go(caseLink(l)) : start(resume ? p.record : startRound('lesson', l.turns, l.number))
          }
        >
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
  const goal = dailyTarget(p)
  const eligible = xp >= goal
  const received = p.rewards.includes(today)
  return (
    <section className="panel tracking">
      <div className="row">
        <h2>
          <Fire size={27} />
          連続学習 <em>{streak}</em> 日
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
        aria-label="今日の宝箱"
      >
        <div>
          <div className="row">
            <b>今日の目標</b>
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
        <Modal title="今日の宝箱" close={() => set(false)}>
          <div className="center">
            <Art className="reward" id={received ? 'star' : 'treasure'} />
            <h2>
              {received
                ? 'ボーナス獲得！'
                : eligible
                  ? '目標達成！'
                  : 'あと ' + (goal - xp) + ' XP で開きます'}
            </h2>
            <p>
              {received
                ? '10 XP を獲得！また明日も挑戦しましょう。'
                : eligible
                  ? '宝箱を開けると、さらに 10 XP！'
                  : 'レッスンを一つ終えると 30 XP、ミニ練習は 1 回 10 XP です。'}
            </p>
            <button
              className="primary"
              onClick={() => {
                if (eligible && !received) update(claim(p, today))
                else set(false)
              }}
            >
              {eligible && !received ? '受け取る +10 XP' : '閉じる'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
function Quick() {
  const { p, today, start } = useStudy()
  const due = turns.filter((t) => dueSkills(p, t, today).length)
  const pending = p.record && ['reply', 'order', 'ending'].includes(p.record.kind)
  return (
    <section>
      <h2>
        <Zap size={25} color="#f69a19" strokeWidth={2.1} fill="#ffcb39" />
        ミニ練習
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
              <span>{active ? '続きから' : d.desc}</span>
            </button>
          )
        })}
      </div>
      {pending && (
        <button className="link" onClick={() => start(p.record)}>
          続きから · {skillNames[p.record.kind]} <ChevronRight size={17} />
        </button>
      )}
      {due.length > 0 && (
        <a className="link" href="#library/due">
          要復習 · {due.length} 会話 <ChevronRight size={17} />
        </a>
      )}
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
  // Don't give away today's challenge in the independent daily phrase.
  const pool = lessons.filter(
    (item) =>
      item.level === l.level && item.topic !== 'travel' && item !== l && item.number !== p.record?.lesson,
  )
  const alternate = pool[Math.floor(Date.parse(today) / 86400000) % pool.length]
  const t = (l.arc || (p.record?.hard && p.record.lesson === l.number) ? alternate : l).turns[1]
  return (
    <section className="panel sentence">
      <div className="row">
        <h2>
          <Quote size={23} color="#f38d54" fill="#f38d54" />
          今日の一言
        </h2>
        <Save t={t} />
      </div>
      <div className="phrase">
        <JP text={t.reply} />
      </div>
      <Help text={t.zh} />
      <div className="row">
        <Play t={t} label="お手本" />
        <button className="link" onClick={() => start(startRound('speak', [t]))}>
          話してみる <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}
export default function Home() {
  return (
    <>
      <Hero />
      <WorldLink />
      <div className="storyLinks">
        <HoldingLink />
        <ClassroomLink />
      </div>
      <div className="homeGrid">
        <Quick />
        <LearningCard />
        <section className="explore">
          <div className="row">
            <h2>
              <Map size={24} color="#4b9976" fill="#c3e9d7" />
              レッスン
            </h2>
            <a href="#courses" className="link">
              すべて見る <ChevronRight size={17} />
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
