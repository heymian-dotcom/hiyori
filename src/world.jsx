import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Crown,
  FileText,
  HeartHandshake,
  MapPin,
  Medal,
  MessageCircle,
  NotebookText,
  Phone,
  Play as Triangle,
  Printer,
  Truck,
  Users,
  Zap,
} from 'lucide-react'
import { ContactList, CallLink } from './phone'
import { Art, Help, JP, Play, Star, Modal, useStudy, stopSound } from './ui'
import { company, firstScenes, people } from './cases'
import { ReadingShortcut } from './reading'
import { ShareLink } from './welcome'
import {
  series as arcs,
  advancedBadges,
  allEpisodes,
  allProgress,
  written,
  dailyFile,
  caseBadges,
  caseLink,
  caseNumber,
  episodes,
  fileProgress,
  routeNext,
  track,
} from './field'
import { dueSkills, pad, startRound } from './study'

const routes = [
  ['port', '物流', Truck],
  ['visit', 'お見舞い', HeartHandshake],
  ['press', '印刷工場', Printer],
  ['n1', 'N1', Crown],
]
const blocks = ['監査と証拠', '財務と業績', 'ITと工場の内部統制', '役員との調整']
const actorIds = ['kurosawa', 'aoki', 'lin', 'wasureta', 'president', 'two', 'one']
const goToRole = {
  kurosawa: 'port/56',
  aoki: 'port/57',
  lin: 'port/58',
  wasureta: 'press/64',
  president: 'port/55',
  two: 'visit/62',
  one: 'visit/63',
}

function CastArt({ id, actors }) {
  return (
    <div className={'castArt scenery-' + id} aria-hidden="true">
      <Art id={id} className="caseView" />
      <div className={'drawnCast cast' + actors.length}>
        {actors.map((who) => (
          <Art id={who} key={who} />
        ))}
      </div>
    </div>
  )
}

export function WorldLink({ press = false, compact = false }) {
  const { p } = useStudy()
  const active = allEpisodes.find((l) => l.number === p.record?.lesson)
  const id = press ? 'press' : active?.arc || 'port'
  const entry = (
    <a
      href={press ? '#cases/press' : active ? '#' + caseLink(active) : '#cases/port'}
      className={'worldLink world-' + id + (compact ? ' reduced' : '')}
    >
      <CastArt id={id} actors={arcs[id].actors} />
      <div className="worldLinkCopy">
        <div>
          <span>{press ? '印刷編' : '全' + allEpisodes.length + '話'}</span>
          <b>{press ? 'ベトナムの工場へ' : '海外監査ファイル'}</b>
        </div>
        <p>
          {press
            ? '「忘れた」から話を戻す'
            : active
              ? '続きから · ' + active.title
              : '物流会社・お見舞い・印刷工場'}
        </p>
      </div>
      {!press && (
        <div className="caseShort">
          <strong>
            {allProgress(p)} / {allEpisodes.length} 話
          </strong>
          <span>監査手帳</span>
        </div>
      )}
      <ChevronRight size={22} strokeWidth={2.5} />
    </a>
  )
  if (press || compact) return entry
  return (
    <div className="worldPair">
      {entry}
      <a className="n1Gate world-n1" href="#cases/n1">
        <Art id="pin-n1" />
        <div>
          <small>N1編 ・ {fileProgress(p, 'n1')} / 12 話</small>
          <b>本社への提言</b>
          <span>{written(p.record?.kind) ? 'ミニ練習の続きから' : '会議の聞き取りと読解'}</span>
        </div>
        <ChevronRight size={20} />
      </a>
    </div>
  )
}

export function CaseStars({ n = 0, size = 19 }) {
  return (
    <span className="fileStars" aria-label={'星' + n + 'つ'}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i > n ? 'missing' : ''}>
          <Star size={size} />
        </i>
      ))}
    </span>
  )
}

function WorldTitle({ section }) {
  return (
    <>
      <div className="worldTitle">
        <h1>
          <a href="#cases">
            <BriefcaseBusiness size={27} />
            海外監査ファイル
          </a>
        </h1>
        <div className="fieldNav">
          <a href="#cases/phone" aria-current={section === 'phone' ? 'page' : undefined}>
            <Phone size={17} />
            電話
          </a>
          <a href="#cases/people" aria-current={section === 'people' ? 'page' : undefined}>
            <Users size={18} />
            人物<span>と組織</span>
          </a>
          <a href="#cases/notes" aria-current={section === 'notes' ? 'page' : undefined}>
            <NotebookText size={18} />
            <span>監査</span>手帳
          </a>
        </div>
      </div>
    </>
  )
}

function RouteTabs({ id }) {
  const { p } = useStudy()
  return (
    <div className="routeTabs" aria-label="ストーリー">
      {routes.map(([key, label, Icon]) => (
        <a
          key={key}
          href={'#cases/' + key}
          className={'world-' + key}
          aria-current={id === key ? 'page' : undefined}
        >
          <Icon size={19} />
          {label}
          <small>
            {fileProgress(p, key)}/{track(key).length}
          </small>
        </a>
      ))}
    </div>
  )
}

export function CaseWord({ t, preview = false }) {
  const [term, explanation, cantonese] = t.word
  return (
    <div className="caseWord">
      <div className="row">
        <b>
          <JP text={term} />
        </b>
        <div className="fieldAudio">
          <Play t={t} part="v" normal={preview} label="発音" />
          <Play t={t} part="v" slow label="0.75×" />
        </div>
      </div>
      <p>{explanation}</p>
      <Help text={cantonese} />
    </div>
  )
}
export function DocumentCard({ l, brief = true }) {
  return (
    <div className="caseDoc">
      {brief && (
        <>
          <p>{l.scene}</p>
          <Help text={l.sceneZh} />
        </>
      )}
      <div className="fileSheet">
        <h3>
          <FileText size={20} />
          {l.document[0]}
        </h3>
        {l.document.slice(1).map((v) => (
          <div key={v}>{v}</div>
        ))}
      </div>
      <Help text={l.documentZh} />
      <details
        className="glossary"
        onToggle={(event) => {
          if (!event.currentTarget.open) stopSound()
        }}
      >
        <summary>
          <BookOpen size={18} />
          この話のことば ・ 3つ
        </summary>
        {l.turns.map((t) => (
          <CaseWord t={t} key={t.id} />
        ))}
      </details>
    </div>
  )
}

function Launch({ l, hard, setHard, active, explicit }) {
  const { start, p } = useStudy()
  const [preview, setPreview] = useState(false)
  const resume = active === l && !!p.record.hard === hard
  const done = p.done.includes(l.number)
  const showWords = l.level === 'N4' && !done && active !== l
  function close() {
    stopSound()
    setPreview(false)
  }
  function begin() {
    close()
    start(resume ? p.record : startRound('lesson', l.turns, l.number, hard))
  }
  return (
    <div className="launch">
      {showWords && (
        <button
          className="secondary previewWords"
          onClick={() => {
            stopSound()
            setPreview(true)
          }}
        >
          <BookOpen size={18} />
          先にことばを見る
          <span aria-hidden="true">30〜60秒</span>
        </button>
      )}
      {preview &&
        createPortal(
          <Modal title="この話のことば" close={close}>
            <div className={'wordPreview world-' + l.arc}>
              <p>目安は30〜60秒。聞いて、まねしてみましょう。</p>
              <div className="previewList">
                {l.turns.map((t) => (
                  <CaseWord key={t.id} t={t} preview />
                ))}
              </div>
              <button className="primary" onClick={begin}>
                <Triangle size={16} fill="currentColor" />
                すぐ始める
              </button>
            </div>
          </Modal>,
          document.body,
        )}
      <div className="caseSwitch" role="group" aria-label="プレイモード">
        <button aria-pressed={!hard} onClick={() => setHard(false)}>
          <BookOpen size={17} />
          練習
        </button>
        <button aria-pressed={hard} onClick={() => setHard(true)}>
          <Zap size={17} />
          実戦
        </button>
      </div>
      <button className="primary launchButton" onClick={begin}>
        <Triangle size={16} fill="currentColor" />
        {resume
          ? '続きから'
          : showWords
            ? 'すぐ始める'
            : explicit
              ? done
                ? 'もう一度挑戦'
                : '会話を始める'
              : '第' + caseNumber(l) + '話を' + (done ? 'もう一度' : '始める')}
      </button>
      <small>
        {hard
          ? '字幕なしで聞き、先に話します。お手本は返事を選んだ後に出ます。'
          : '返事を選んでから声に出します。字幕を見た聞き取りは復習に残ります。'}
      </small>
    </div>
  )
}

function ArcCard({ id, l, explicit, active, hard, setHard }) {
  const { p } = useStudy()
  const a = arcs[id]
  const simple = firstScenes[l.number] && !p.done.includes(l.number) && active !== l
  const actors = explicit ? [...new Set(l.turns.map((t) => t.speaker))] : a.actors
  return (
    <section className="arcCard">
      <CastArt id={explicit ? l.location : id} actors={actors} />
      <div className="arcIntro">
        <span className="arcLabel">
          <MapPin size={16} />
          {explicit ? a.badge + ' · 第' + caseNumber(l) + '話' : 'APAC地域統括 ・ ' + a.tag}
        </span>
        <h2>{explicit ? l.title : a.name}</h2>
        {simple ? (
          <p>
            <JP text="あなたは、グループの会社(かいしゃ)で仕事(しごと)の進(すす)め方(かた)を調(しら)べます。" />
            <JP text={firstScenes[l.number]} />
          </p>
        ) : (
          <p>{explicit ? l.scene : a.intro}</p>
        )}
        {simple && !explicit && (
          <details className="caseBackground">
            <summary>くわしい背景</summary>
            <p>{a.intro}</p>
          </details>
        )}
        <Help text={explicit ? l.sceneZh : a.zh} />
        <div className="arcMeta">
          <span className={'level ' + l.level}>{l.level}</span>
          <span>
            <Clock3 size={15} />約 {l.reading ? 10 : 8} 分
          </span>
          <span>
            <Star size={17} /> +30 XP
          </span>
          {explicit && <CaseStars n={p.files?.[l.number]?.stars} />}
        </div>
        <Launch l={l} hard={hard} setHard={setHard} active={active} explicit={explicit} />
      </div>
    </section>
  )
}

function DailyMission({ arc }) {
  const { p, today } = useStudy()
  const daily = dailyFile(today, arc)
  const claimed = (arc === 'n1' ? p.advancedDays : p.fileDays)?.includes(today)
  return (
    <a href={'#' + caseLink(daily)} className="dailyFile">
      <Art id="treasure" />
      <div>
        <b>{claimed ? '今日のボーナス獲得！' : '日替わり挑戦　+15 XP'}</b>
        <span>
          {arcs[daily.arc].badge} · 第{caseNumber(daily)}話 ・ {daily.level}
        </span>
        <strong>{daily.title}</strong>
        <small>{claimed ? '明日は別の話に挑戦しよう。' : '星を2つ以上集めよう。'}</small>
      </div>
      <ChevronRight size={20} />
    </a>
  )
}
export function CaseSummary({ advanced = false }) {
  const { p } = useStudy()
  const count = advanced ? fileProgress(p, 'n1') : fileProgress(p)
  const pins = advanced ? advancedBadges(p) : caseBadges(p)
  return (
    <a className="caseSummary panel" href="#cases/notes">
      <div className="row">
        <h2>
          <NotebookText size={21} />
          {advanced ? 'N1のバッジ' : '監査手帳'}
        </h2>
        <b>
          {count} / {advanced ? track('n1').length : episodes.length} 話 <ChevronRight size={18} />
        </b>
      </div>
      <div className="pinShelf">
        {pins.map(([id, name, desc, x, target]) => (
          <Art
            id={id}
            key={id}
            className={x < target ? 'unearned' : ''}
            title={name + '　' + x + '/' + target}
          />
        ))}
      </div>
      <p>
        {advanced
          ? '全12話、文書読解、日替わり7日、実戦金メダル。4つのバッジを集めよう。'
          : 'N4〜N2の各編を全話クリアするとバッジと20 XP。実戦で星3つを取ると金メダル！'}
      </p>
    </a>
  )
}

function EpisodeList({ id, current, active }) {
  const { p } = useStudy()
  const items = track(id)
  return (
    <section className="episodeList">
      <div className="row">
        <h2>
          <ClipboardCheck size={23} />
          エピソード
        </h2>
        <small>どの話からでも遊べます</small>
      </div>
      {items.map((l, i) => {
        const file = p.files?.[l.number]
        return (
          <React.Fragment key={l.number}>
            {l.reading && i % 3 === 0 && (
              <h3 className="n1Block">
                <span>{pad(i / 3 + 1)}</span>
                {blocks[i / 3]}
                <small>
                  {items.slice(i, i + 3).filter((item) => p.done.includes(item.number)).length} / 3
                </small>
              </h3>
            )}
            <a href={'#' + caseLink(l)} className={'panel episode' + (current === l ? ' highlighted' : '')}>
              <span className="episodeIndex">{pad(i + 1)}</span>
              <div>
                <small>
                  {l.level} ・{' '}
                  {active === l
                    ? '途中から再開'
                    : l.turns
                        .map((t) => t.role)
                        .filter((v, i, all) => all.indexOf(v) === i)
                        .join('・')}
                </small>
                <h3>
                  {l.title}
                  {file?.gold && <Medal color="#c48518" size={18} />}
                </h3>
                <CaseStars n={file?.stars} size={16} />
              </div>
              <Art id={l.turns[0].speaker} />
              <ChevronRight size={18} />
            </a>
          </React.Fragment>
        )
      })}
    </section>
  )
}

function Company() {
  return (
    <section className="company panel">
      <div>
        <small>あなたの役割</small>
        <h2>{company.name}</h2>
        <p>{company.ja}</p>
        <div className="orgMap">
          <strong>日本本社</strong>
          <span>↕</span>
          <strong>アジア太平洋地域統括</strong>
          <span>↕</span>
          <strong>
            各地の完全子会社 <small>みなと物流・あおば印刷ベトナム ほか</small>
          </strong>
        </div>
      </div>
      <div className="orgRoles">
        {company.functions.map(([name, text]) => (
          <div key={name}>
            <b>{name}</b>
            <p>{text}</p>
          </div>
        ))}
        <Help text={company.zh} />
      </div>
    </section>
  )
}
function PeoplePage() {
  return (
    <div className="peoplePage">
      <Company />
      <div className="row">
        <h2>
          <Users />
          登場人物
        </h2>
        <a className="link" href="#courses/holding">
          役員会議・雑談 <ChevronRight size={16} />
        </a>
      </div>
      <p>「1号」「2号」は覚えるための愛称です。会話では名前や役職で呼びましょう。</p>
      <div className="roleGrid">
        {actorIds.map((key) => {
          const c = people[key]
          return (
            <section className="roleCard panel" key={key}>
              <div className="identity">
                <Art id={key} />
                <div>
                  <small>{c.role}</small>
                  <h3>{c.name}</h3>
                  <span>
                    {c.label} ・ {c.origin}
                  </span>
                </div>
              </div>
              <p>{c.profile}</p>
              <div className="rapport">
                <MessageCircle size={16} />
                {c.habit}
              </div>
              <Help text={c.zh} />
              <a href={'#cases/' + goToRole[key]} className="link">
                {c.name}と話す <ArrowRight size={16} />
              </a>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Notebook() {
  const { p, today, start } = useStudy()
  const due = allEpisodes.flatMap((l) => l.turns).filter((t) => dueSkills(p, t, today).length)
  return (
    <div className="notebook">
      <div className="row">
        <h2>
          <NotebookText />
          監査手帳
        </h2>
        <span>
          {allProgress(p)} / {allEpisodes.length} 話
        </span>
      </div>
      {['海外監査 ・ N4〜N2', '本社への提言 ・ N1'].map((title, index) => (
        <React.Fragment key={title}>
          <h3 className="boardTitle">{title}</h3>
          <div className={'pinBoard' + (index ? ' advancedPins' : '')}>
            {(index ? advancedBadges(p) : caseBadges(p)).map(([icon, title, desc, num, total]) => (
              <section className="panel" key={icon}>
                <Art id={icon} className={num < total ? 'unearned' : ''} />
                <b>{title}</b>
                <small>{desc}</small>
                <span>
                  {num >= total ? (
                    <>
                      <Check size={16} />
                      獲得済み
                    </>
                  ) : (
                    num + ' / ' + total
                  )}
                </span>
              </section>
            ))}
          </div>
        </React.Fragment>
      ))}
      {due.length > 0 && (
        <>
          <a className="primary" href="#library/due">
            項目を選んで復習 · {due.length} 会話 <ArrowRight size={16} />
          </a>
          <button className="link" onClick={() => start(startRound('flash', due.slice(0, 5)))}>
            カードで復習 · {Math.min(due.length, 5)} 会話 <ArrowRight size={16} />
          </button>
        </>
      )}
      <p>
        各話をクリアすると手帳に記録が残ります。星2つの目安は初回正解が7問中5問以上、N1では8問中6問以上。星3つは全問に一度で正解し、会話3回で「言えた」を選ぶと獲得できます。
      </p>
      {routes.map(([id, label, Icon]) => (
        <section key={id} className={'entries world-' + id}>
          <div className="row">
            <h2>
              <Icon size={21} />
              {arcs[id].name}
            </h2>
            <small>
              {fileProgress(p, id)} / {track(id).length} 話
            </small>
          </div>
          <div className="entryList">
            {track(id).map((l) => {
              const file = p.files?.[l.number]
              return (
                <a
                  key={l.number}
                  href={'#' + caseLink(l)}
                  className={'panel entry' + (file ? ' earned' : '')}
                >
                  <div className="row">
                    <small>第{caseNumber(l)}話</small>
                    {file ? <CaseStars n={file.stars} /> : <ChevronRight size={18} />}
                  </div>
                  <h3>
                    {file ? l.stamp[0] : l.title}
                    {file?.gold && <Medal color="#be820f" size={18} />}
                  </h3>
                  <p>{file ? l.stamp[1] : 'クリアして記録を残す'}</p>
                </a>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

export function World({ section, number }) {
  const { p, start } = useStudy()
  const active = allEpisodes.find((l) => l.number === p.record?.lesson)
  const id = routes.some(([k]) => k === section)
    ? section
    : !section && active
      ? active.arc
      : p.level === 'N1' || written(p.record?.kind)
        ? 'n1'
        : 'port'
  const explicit = track(id).find((l) => l.number === number)
  const l = explicit || (active?.arc === id ? active : routeNext(p, id))
  const [hard, setHard] = useState(active === l ? !!p.record.hard : false)
  const special = ['people', 'notes', 'phone'].includes(section)
  return (
    <>
      <WorldTitle section={section} />
      <RouteTabs id={special ? null : id} />
      {section === 'phone' ? (
        <ContactList />
      ) : section === 'people' ? (
        <PeoplePage />
      ) : section === 'notes' ? (
        <Notebook />
      ) : (
        <div className={'caseHub world-' + id}>
          {active && active !== l && (
            <button className="resumeFile" onClick={() => start(p.record)}>
              続きから · {active.title}
              <ChevronRight size={17} />
            </button>
          )}
          {explicit && (
            <a href={'#cases/' + id} className="link backStory">
              <ChevronLeft size={17} />
              {arcs[id].name}
            </a>
          )}
          <ArcCard {...{ id, l, explicit, active, hard, setHard }} />
          <div className="fieldColumns">
            <div>
              {explicit && (
                <>
                  <div className="row docTitle">
                    <h2>
                      <FileText size={22} />
                      手元の資料
                    </h2>
                    <small>練習中も開けます</small>
                  </div>
                  <DocumentCard
                    l={l}
                    brief={!!firstScenes[l.number] && !p.done.includes(l.number) && active !== l}
                  />
                </>
              )}
              <EpisodeList id={id} current={l} active={active} />
            </div>
            <aside>
              <DailyMission arc={id} />
              {id === 'n1' ? <ReadingShortcut lesson={explicit} /> : <CallLink arc={id} />}
              <CaseSummary advanced={id === 'n1'} />
              {id === 'n1' && <ShareLink advanced />}
              <a className="orgTeaser panel" href="#cases/people">
                <span>
                  <BriefcaseBusiness size={17} /> {company.name}
                </span>
                <p>{company.ja}</p>
                <strong>
                  組織と7人のプロフィール <ChevronRight size={17} />
                </strong>
              </a>
              <a className="link" href={id === 'press' ? '#courses/senpai' : '#courses/holding'}>
                {id === 'press' ? '先輩と使役・受身を練習' : '三人の役員と会議・雑談'}
                <ChevronRight size={17} />
              </a>
            </aside>
          </div>
        </div>
      )}
      {id === 'n1' && !special && (
        <p className="fictionNote">
          N1は学習レベルの目安です。日本語能力試験の公式問題や合否判定ではありません。
        </p>
      )}
      <p className="fictionNote">日本語の練習用に作った架空の会社・人物・出来事です。</p>
    </>
  )
}
