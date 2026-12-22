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
import { HoldingLink, Holding, Stamps, Bridge } from './branch'
import { Help } from './ui'
import { ClassroomLink, Classroom } from './classroom'
import { topics, lessons, stages, turns, mainPath, electives } from './course'
import { Art, JP, Play, Save, simple, useStudy, resolve, Star } from './ui'
import { badges, dueSkills, startRound, pad } from './study'
import { SkillReview } from './review'
import { World, WorldLink, CaseSummary, CaseWord } from './world'
import { caseLink } from './field'
import { LearningCard } from './home'
import { KanaPage } from './kanaPage'
import { LevelCheck, StepCourse, StepLink, learnLink } from './learn'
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
export function Courses({ category, number }) {
  const { p, start, go } = useStudy()
  const [level, set] = useState('')
  const selected = topics.find((t) => t.id === category)
  if (category?.toLowerCase() === 'n1') return <World section="n1" number={number} key={number || 0} />
  if (category === 'bridge') return <Bridge key={number} number={number} />
  // Keep previously shared WhatsApp links working.
  if (category === 'holding' || category === 'bank') return <Holding />
  if (category === 'senpai') return <Classroom />
  if (category === 'step') return <StepCourse />
  if (category === 'kana') return <KanaPage />
  if (category === 'check') return <LevelCheck />
  const list = [...mainPath, ...electives].filter(
    (l) => (!selected || selected.id === l.topic) && (!level || l.level === level),
  )
  return (
    <>
      <PageTitle title="レッスン" icon={Map}>
        <b className="count">
          クリア {p.done.length} / {lessons.length} 課
        </b>
      </PageTitle>
      <StepLink />
      <WorldLink />
      <div className="storyLinks">
        <HoldingLink />
        <ClassroomLink />
      </div>
      <div className="topicNav">
        {topics.map((t) => (
          <a
            className={'panel ' + (selected === t ? 'chosen' : '')}
            key={t.id}
            href={'#courses/' + (selected === t ? '' : t.id)}
          >
            <Art id={t.art || t.id} />
            <div>
              <b>{t.title}</b>
              <span>{t.intro}</span>
            </div>
          </a>
        ))}
      </div>
      <div className="row courseFilter">
        <h2>
          {selected?.title || '全レッスン'} <small>{list.length}</small>
        </h2>
        {selected && (
          <a className="link" href="#courses">
            すべて表示
          </a>
        )}
        <select aria-label="レベルで絞り込み" value={level} onChange={(e) => set(e.target.value)}>
          <option value="">全レベル</option>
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
              onClick={() => 
                l.arc
                  ? go(caseLink(l))
                  : l.core
                    ? go(learnLink(l))
                    : start(startRound('lesson', l.turns, l.number))
              }
            >
              <div className={'lessonNum ' + (done ? 'done' : '')}>
                {done ? (
                  <Check />
                ) : electives.includes(l) ? (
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
                <p>
                  <JP text={l.scene} kana={!!l.core} />
                </p>
                <small lang="zh-HK">{l.titleZh}</small>
              </div>
              <ChevronRight size={19} />
            </button>
          )
        })}
      </div>
      {!list.length && (
        <section className="panel empty">
          <Art id="flash" />
          <h2>この分野に{level}のレッスンはありません</h2>
          <button className="link" onClick={() => set('')}>
            この分野の全レベルを見る
          </button>
          {level === 'N1' && (
            <a className="link" href="#cases/n1">
              N1の職場レッスンへ <ChevronRight size={16} />
            </a>
          )}
        </section>
      )}
    </>
  )
}
export function Library({ initialLevel }) {
  const { user, p, today, start } = useStudy()
  const [level, setLevel] = useState(stages.includes(initialLevel) ? initialLevel : '')
  const [tab, setTab] = useState(initialLevel === 'DUE' ? 'due' : 'all')
  const [search, setSearch] = useState('')
  const [kana, toggle] = useState(true)
  const pool = level ? turns.filter((t) => t.level === level) : turns
  const due = pool.filter((t) => dueSkills(p, t, today).length)
  const saved = pool.filter((t) => p.saved.includes(t.id))
  const tabs = [
    ['all', '全部', pool],
    ['saved', '保存済み', saved],
    ['files', '海外監査', pool.filter((t) => t.arc)],
    ['due', '要復習', due],
  ]
  const list = tabs
    .find((t) => t[0] === tab)[2]
    .filter(
      (t) =>
        resolve(
          [
            t.reply,
            t.zh,
            t.prompt,
            t.meaning,
            lessons[t.number - 1].title,
            t.note,
            t.tip,
            t.focus,
            t.role,
            t.reaction,
            t.reactionZh,
            ...(t.word || []),
          ].join(' '),
          user,
        )
          .replaceAll('{name}', user)
          .toLowerCase()
          .includes(search.trim().toLowerCase()) ||
        simple(t.reply + t.prompt + (t.reaction || '') + (t.word?.[0] || '')).includes(search.trim()),
    )
  return (
    <>
      <PageTitle title="フレーズ帳" icon={BookMarked}>
        {list.length > 0 && (
          <button className="primary compact" onClick={() => start(startRound('flash', list.slice(0, 5)))}>
            <RotateCcw size={17} />
            カードで復習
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
        <select
          className="phraseLevel"
          aria-label="フレーズのレベル"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="">全レベル</option>
          {stages.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <div className="search">
          <Search size={19} />
          <input
            type="search"
            value={search}
            aria-label="日本語・中国語で検索"
            placeholder="日本語・中国語"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <label>
          <input type="checkbox" checked={kana} onChange={() => toggle(!kana)} /> ふりがな
        </label>
      </div>
      {tab === 'due' && (
        <p className="muted">
          練習したい項目を選びましょう。聞き取り・返事・発話・カードなどは別々に、1、3、7、14日後に復習します。
        </p>
      )}
      {!list.length ? (
        <div className="panel empty">
          <Art id="flash" />
          <h2>
            {search
              ? '会話が見つかりません'
              : tab === 'saved'
                ? '保存した会話はありません'
                : tab === 'due'
                  ? '今日の復習は終わりです'
                  : 'このレベルの会話はありません'}
          </h2>
          <p>
            {search
              ? '別の言葉で検索してみましょう。'
              : tab === 'saved'
                ? '会話の右上にあるしおりで保存できます。'
                : tab === 'due'
                  ? '新しいレッスンや別のフレーズに挑戦してみましょう。'
                  : '海外監査の物語はN3からです。レベルを変えて探してみましょう。'}
          </p>
          <button
            className="link"
            onClick={() => {
              setSearch('')
              setTab('all')
              setLevel('')
            }}
          >
            すべての会話を見る{' '}
          </button>
        </div>
      ) : (
        <div className="libraryList">
          {list.map((t) => (
            <section key={t.id} className="panel pair" data-turn={t.id}>
              <div className="row">
                <div className="caption">
                  <span className={'level ' + t.level}>{t.level}</span>
                  {lessons[t.number - 1].title}
                </div>
                <Save t={t} />
              </div>
              {t.arc && (
                <a className="roleLink" href={'#' + caseLink(lessons[t.number - 1])}>
                  <Art id={t.speaker} />
                  {t.role} と練習 <ChevronRight size={14} />
                </a>
              )}
              {tab === 'due' ? (
                <>
                  <SkillReview items={[t]} />
                  <details>
                    <summary>会話とお手本を確認する</summary>
                    <Phrase t={t} kana={kana} />
                  </details>
                </>
              ) : (
                <Phrase t={t} kana={kana} />
              )}
            </section>
          ))}
        </div>
      )}
    </>
  )
}

function Phrase({ t, kana }) {
  const { start } = useStudy()
  return (
    <>
      <div className="speech">
        <Play part="q" t={t} />
        <div>
          <JP text={t.prompt} kana={kana} strict />
        </div>
      </div>
      <div className="speech">
        <Play t={t} />
        <div>
          <JP text={t.reply} kana={kana} strict />
        </div>
      </div>
      {t.arc && (
        <div className="speech npcLine">
          <Play t={t} part="r" />
          <div>
            <JP text={t.reaction} kana={kana} strict />
          </div>
        </div>
      )}
      <Help text={[t.meaning, t.zh, t.reactionZh, t.note]} />
      <div className="row">
        <details>
          <summary>
            <Lightbulb size={17} />
            ポイント
          </summary>
          <p>
            <JP text={t.tip} />
          </p>
          {t.word && <CaseWord t={t} />}
        </details>
        <button className="link" onClick={() => start(startRound('speak', [t]))}>
          話す練習 <ChevronRight size={17} />
        </button>
      </div>
    </>
  )
}
export function Achievements() {
  const { p, today, account } = useStudy()
  const list = badges(p, today)
  return (
    <>
      <PageTitle title="学習記録" icon={Trophy} />
      <div className="summary">
        <section className="panel userSummary">
          <div className="summaryTop">
            <Art className={'avatar ' + (p.avatar || 'shiba')} id={p.avatar || 'shiba'} />
            <div>
              <h2>{account.name}</h2>
              <span>Lv. {Math.floor(p.xp / 100) + 1}</span>
            </div>
            <b>
              <Star size={24} />
              {p.xp} XP
            </b>
          </div>
          <div className="row">
            <span>次のレベルまで</span>
            <b>{100 - (p.xp % 100)} XP</b>
          </div>
          <div className="track">
            <div style={{ width: (p.xp % 100) + '%' }} />
          </div>
          <div className="totals">
            {[
              [Object.keys(p.days).length, '学習日数'],
              [p.rounds, '練習回数'],
              [p.done.length, 'クリア'],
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
      <CaseSummary />
      <CaseSummary advanced />
      <Stamps />
      <h2>
        バッジ{' '}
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
              <small>{n >= target ? '獲得！' : n + ' / ' + target}</small>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
