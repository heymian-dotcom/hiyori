import React, { useState } from 'react'
import {
  Map,
  BookMarked,
  Trophy,
  ChevronRight,
  Check,
  Search,
  RotateCcw,
  Lock,
  Lightbulb,
} from 'lucide-react'
import { ClassroomLink, Classroom } from './classroom'
import { topics, lessons, stages, turns, mainPath, electives } from './course'
import { Art, JP, Play, Save, simple, useStudy, resolve, Star } from './ui'
import { badges, startRound, pad } from './study'
import { LearningCard } from './home'
function PageTitle({ icon: Icon, title, children }) {
  return (
    <div className="pageTitle">
      <h1>
        <Icon />
        {title}
      </h1>
      {children}
    </div>
  )
}
export function Courses({ category }) {
  const { p, start } = useStudy()
  const [level, set] = useState('')
  const selected = topics.find((t) => t.id === category)
  if (category === 'senpai') return <Classroom />
  const list = [...mainPath, ...electives].filter(
    (l) => (!selected || selected.id === l.topic) && (!level || l.level === level),
  )
  return (
    <>
      <PageTitle title="情境課程" icon={Map}>
        <b className="count">
          已完成 {p.done.length} / {lessons.length} 課
        </b>
      </PageTitle>
      <ClassroomLink />
      <div className="topicNav">
        {topics.map((t) => (
          <a
            className={'panel ' + (selected === t ? 'chosen' : '')}
            key={t.id}
            href={'#courses/' + (selected === t ? '' : t.id)}
          >
            <Art id={t.id} />
            <div>
              <b>{t.title}</b>
              <span>{t.intro}</span>
            </div>
          </a>
        ))}
      </div>
      <div className="row courseFilter">
        <h2>
          {selected?.title || '全部課程'} <small>{list.length}</small>
        </h2>
        {selected && (
          <a className="link" href="#courses">
            顯示全部
          </a>
        )}
        <select aria-label="篩選程度" value={level} onChange={(e) => set(e.target.value)}>
          <option value="">所有程度</option>
          {stages.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div className="lessonList">
        {list.map((l) => {
          const done = p.done.includes(l.number)
          return (
            <button
              key={l.number}
              className="panel lessonRow"
              onClick={() => start(startRound('lesson', l.turns, l.number))}
            >
              <div className={'lessonNum ' + (done ? 'done' : '')}>
                {done ? (
                  <Check />
                ) : l.topic === 'travel' ? (
                  '選' + (electives.indexOf(l) + 1)
                ) : (
                  pad(mainPath.indexOf(l) + 1)
                )}
              </div>
              <div>
                <span className={'level ' + l.level}>{l.level}</span>
                <small>
                  {topics.find((t) => t.id === l.topic).title}
                  {l.focus ? ' · ' + l.focus : ''}
                </small>
                <h3>{l.title}</h3>
                <p>{l.scene}</p>
              </div>
              <ChevronRight size={19} />
            </button>
          )
        })}
      </div>
    </>
  )
}
export function Library() {
  const { user, p, today, start } = useStudy()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [kana, toggle] = useState(true)
  const due = turns.filter((t) => p.memory[t.id]?.due <= today)
  const saved = turns.filter((t) => p.saved.includes(t.id))
  const tabs = [
    ['all', '全部', turns],
    ['saved', '已收藏', saved],
    ['due', '待溫習', due],
  ]
  const list = tabs
    .find((t) => t[0] === tab)[2]
    .filter(
      (t) =>
        resolve(
          [t.reply, t.zh, t.prompt, t.meaning, lessons[t.number - 1].title, t.note, t.focus, t.role].join(
            ' ',
          ),
          user,
        )
          .replaceAll('{name}', user)
          .toLowerCase()
          .includes(search.trim().toLowerCase()) || simple(t.reply + t.prompt).includes(search.trim()),
    )
  return (
    <>
      <PageTitle title="我的句庫" icon={BookMarked}>
        {list.length > 0 && (
          <button className="primary compact" onClick={() => start(startRound('flash', list.slice(0, 5)))}>
            <RotateCcw size={17} />
            翻卡溫習
          </button>
        )}
      </PageTitle>
      <div className="libraryTools">
        <div className="tabs">
          {tabs.map(([id, label, data]) => (
            <button className={tab === id ? 'chosen' : ''} key={id} onClick={() => setTab(id)}>
              {label} {data.length}
            </button>
          ))}
        </div>
        <div className="search">
          <Search size={19} />
          <input
            type="search"
            value={search}
            placeholder="搜尋日文或中文"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <label>
          <input type="checkbox" checked={kana} onChange={() => toggle(!kana)} /> 假名
        </label>
      </div>
      {tab === 'due' && (
        <p className="muted">答錯或者想再練嘅對話會放喺呢度。答啱之後，隔 1、3、7、14 日再溫習。</p>
      )}
      {!list.length ? (
        <div className="panel empty">
          <Art id="flash" />
          <h2>{search ? '搵唔到相關對話' : tab === 'saved' ? '仲未有收藏' : '今日冇待溫習嘅對話'}</h2>
          <p>
            {search
              ? '試吓其他關鍵字。'
              : tab === 'saved'
                ? '撳對話右上角嘅書籤，就可以儲低成段對話。'
                : '可以試吓新課程，或者繼續練習其他句型。'}
          </p>
          <button
            className="link"
            onClick={() => {
              setSearch('')
              setTab('all')
            }}
          >
            睇全部對話{' '}
          </button>
        </div>
      ) : (
        <div className="libraryList">
          {list.map((t) => (
            <section key={t.id} className="panel pair">
              <div className="row">
                <div className="caption">
                  <span className={'level ' + t.level}>{t.level}</span>
                  {lessons[t.number - 1].title}
                </div>
                <Save t={t} />
              </div>
              <div className="speech">
                <Play part="q" t={t} />
                <div>
                  <JP text={t.prompt} kana={kana} />
                  <p>{t.meaning}</p>
                </div>
              </div>
              <div className="speech">
                <Play t={t} />
                <div>
                  <JP text={t.reply} kana={kana} />
                  <p>{t.zh.replace('{name}', user)}</p>
                </div>
              </div>
              <div className="row">
                <details>
                  <summary>
                    <Lightbulb size={17} />
                    用法提示
                  </summary>
                  <p>{t.note}</p>
                </details>
                <button className="link" onClick={() => start(startRound('speak', [t]))}>
                  開口練習 <ChevronRight size={17} />
                </button>
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
export function Achievements() {
  const { p, today, user } = useStudy()
  const list = badges(p, today)
  return (
    <>
      <PageTitle title="學習成就" icon={Trophy} />
      <div className="summary">
        <section className="panel userSummary">
          <div className="summaryTop">
            <Art className={'avatar ' + user} id={user} />
            <div>
              <h2>{user}</h2>
              <span>Lv. {Math.floor(p.xp / 100) + 1}</span>
            </div>
            <b>
              <Star size={24} />
              {p.xp} XP
            </b>
          </div>
          <div className="row">
            <span>距離下一級</span>
            <b>{100 - (p.xp % 100)} XP</b>
          </div>
          <div className="track">
            <div style={{ width: (p.xp % 100) + '%' }} />
          </div>
          <div className="totals">
            {[
              [Object.keys(p.days).length, '學習日數'],
              [p.rounds, '練習次數'],
              [p.done.length, '完成課程'],
            ].map(([n, s]) => (
              <div key={s}>
                <b>{n}</b>
                <span>{s}</span>
              </div>
            ))}
          </div>
        </section>
        <LearningCard />
      </div>
      <h2>
        我的徽章{' '}
        <small>
          {list.filter((b) => b[3] >= b[4]).length} / {list.length}
        </small>
      </h2>
      <div className="badges">
        {list.map(([id, name, desc, n, target]) => (
          <section key={name} className={'panel badge ' + (n < target ? 'locked' : '')}>
            <div className="badgeIcon">
              <Art id={id} />
              {n < target ? <Lock size={20} /> : <Check size={22} />}
            </div>
            <div>
              <b>{name}</b>
              <p>{desc}</p>
              <small>{n >= target ? '已解鎖' : n + ' / ' + target}</small>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
