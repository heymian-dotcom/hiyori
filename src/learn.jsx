import React, { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  Footprints,
  Play as Triangle,
} from 'lucide-react'
import { Bilingual, Help, JP, Play, Star, useStudy } from './ui'
import { core, units } from './core/index.js'
import { mainPath, stageHints, stageLabels, stages } from './course'
import { startRound } from './study'
import { shuffle } from './field'
import { WordCard } from './coreplay'
import { AskAi } from 'virtual:hiyori-coach'

export const learnLink = (l) => 'learn/' + l.number
const coreLevels = stages.filter((level) => units.some((u) => u.level === level))

export function LessonIntro({ l, begin, resume, busy, children }) {
  const sound = (part) => (l.sound ? { t: l, part } : { id: l.number + '-' + part })
  return (
    <>
      <section className="panel introHead">
        <span className="introIcon" aria-hidden="true">
          {l.icon}
        </span>
        <div>
          <span className={'level ' + l.level}>{l.level}</span>
          <h1>{l.title}</h1>
          <b lang="zh-HK">{l.titleZh}</b>
          <p>
            <JP text={l.scene} />
          </p>
          <Help text={l.sceneZh} />
          <div className="introGoal" lang="zh-HK">
            <Check size={17} /> 學完你可以：{l.goalZh}
          </div>
        </div>
      </section>
      <section className="introPart">
        <h2>
          1 <Bilingual ja="ことば" zh="先學六個詞" />
        </h2>
        <div className="wordRow">
          {l.words.map((w, i) => (
            <WordCard key={i} lesson={l} index={i} />
          ))}
        </div>
      </section>
      <section className="introPart panel pointCard">
        <h2>
          2 <Bilingual ja="今日の文型" zh="今日句型" />
        </h2>
        <p className="pointForm">
          <JP text={l.point.form} />
        </p>
        <p lang="zh-HK">{l.point.zh}</p>
        <ul>
          {l.point.examples.map(([ja, zh], i) => (
            <li key={i}>
              <Play {...sound('e' + i)} className="round" />
              <div>
                <JP text={ja} />
                <small lang="zh-HK">{zh}</small>
              </div>
            </li>
          ))}
        </ul>
        <p className="pointTrap" lang="zh-HK">
          <AlertCircle size={17} /> {l.point.trap}
        </p>
        <AskAi sentence={l.point.examples[0][0]} />
      </section>
      <section className="introStart">
        <button className="primary" disabled={busy} onClick={begin}>
          <Triangle size={17} fill="currentColor" />
          <Bilingual ja={resume ? '続きから' : '練習を始める'} zh={resume ? '繼續' : '開始練習'} />
        </button>
        <small>
          <Clock3 size={15} /> 約5分 ・ 13問 ・ <Star size={15} /> +30 XP
        </small>
        {children}
      </section>
    </>
  )
}

export function CoreLesson({ number }) {
  const { p, start } = useStudy()
  const l = core.find((item) => item.number === number)
  if (!l) return <StepCourse />
  const i = core.indexOf(l)
  const resume = p.record?.lesson === l.number
  return (
    <div className="learnPage">
      <div className="row returnBar">
        <a className="link" href="#courses/step">
          <ChevronLeft size={16} />
          ステップコース
        </a>
        <span>{p.done.includes(l.number) ? 'クリア済み' : i + 1 + ' / ' + core.length}</span>
      </div>
      <LessonIntro
        l={l}
        resume={resume}
        begin={() => start(resume ? p.record : startRound('lesson', l.turns, l.number))}
      >
        <div className="row introNav">
          {i > 0 ? (
            <a className="link" href={'#' + learnLink(core[i - 1])}>
              <ChevronLeft size={16} /> {core[i - 1].title}
            </a>
          ) : (
            <span />
          )}
          {core[i + 1] && (
            <a className="link" href={'#' + learnLink(core[i + 1])}>
              {core[i + 1].title} <ChevronRight size={16} />
            </a>
          )}
        </div>
      </LessonIntro>
    </div>
  )
}

export function StepCourse() {
  const { p } = useStudy()
  const [level, set] = useState(coreLevels.includes(p.level) ? p.level : p.level === 'N1' ? 'N2' : 'N5')
  const list = core.filter((l) => l.level === level)
  const next = list.find((l) => !p.done.includes(l.number))
  return (
    <div className="stepCourse">
      <div className="row returnBar">
        <a className="link" href="#courses">
          <ChevronLeft size={16} />
          レッスン一覧
        </a>
        <span>
          {core.filter((l) => p.done.includes(l.number)).length} / {core.length} 課
        </span>
      </div>
      <div className="pageTitle">
        <h1>
          <Footprints />
          ステップコース
        </h1>
      </div>
      <p lang="zh-HK">
        每課大約五分鐘：六個詞、一個句型、三句對話。中文解說隨時睇到，由零開始都跟得上。
      </p>
      <div className="stepLevels" role="group" aria-label="レベル">
        {coreLevels.map((n) => {
          const all = core.filter((l) => l.level === n)
          return (
            <button key={n} aria-pressed={level === n} onClick={() => set(n)}>
              <b>
                {n} {stageLabels[stages.indexOf(n)]}
              </b>
              <small lang="zh-HK">{stageHints[stages.indexOf(n)]}</small>
              <span>
                {all.filter((l) => p.done.includes(l.number)).length} / {all.length}
              </span>
            </button>
          )
        })}
      </div>
      {level === 'N5' && (
        <a className="kanaLink panel" href="#courses/kana">
          <b aria-hidden="true">あア</b>
          <div>
            <h3>
              <Bilingual ja="ひらがな・カタカナ" zh="五十音由零開始" />
            </h3>
            <span>
              {Object.values(p.kana || {}).filter((n) => n >= 2).length} / 34 セット
            </span>
          </div>
          <ChevronRight size={20} />
        </a>
      )}
      {units
        .filter((u) => u.level === level)
        .map((u, i) => (
          <section className="stepUnit" key={u.title}>
            <h2>
              <span>{i + 1}</span>
              <Bilingual ja={u.title} zh={u.titleZh} />
            </h2>
            <div className="stepList">
              {u.lessons.map((l) => {
                const done = p.done.includes(l.number)
                return (
                  <a
                    key={l.number}
                    className={'panel stepLesson ' + (done ? 'done' : l === next ? 'next' : '')}
                    href={'#' + learnLink(l)}
                  >
                    <span aria-hidden="true">{l.icon}</span>
                    <div>
                      <h3>{l.title}</h3>
                      <small lang="zh-HK">{l.titleZh}</small>
                    </div>
                    {done ? <Check size={20} /> : <ChevronRight size={18} />}
                  </a>
                )
              })}
            </div>
          </section>
        ))}
    </div>
  )
}

export function StepLink() {
  const { p } = useStudy()
  const open = mainPath.filter((l) => l.core && !p.done.includes(l.number))
  // Someone past the last step level is still offered whatever they have not tried.
  const next = open.find((l) => stages.indexOf(l.level) >= stages.indexOf(p.level)) || open.at(-1)
  return (
    <section className="stepLink">
      <a className="panel" href={'#' + (next ? learnLink(next) : 'courses/step')}>
        <span aria-hidden="true">{next?.icon || '🎉'}</span>
        <div>
          <small>
            <Footprints size={15} /> ステップコース{next && ' ・ ' + next.level}
          </small>
          <b>{next ? next.title : '全課クリア！'}</b>
          <span lang="zh-HK">{next ? next.titleZh + '　約 5 分鐘' : '返去溫習邊課都得'}</span>
        </div>
        <ArrowRight size={20} />
      </a>
      <div>
        <a href="#courses/step">
          <BookOpen size={17} /> <Bilingual ja="コース一覧" zh="全部課程" />
        </a>
        <a href="#courses/kana">
          <b aria-hidden="true">あ</b> <Bilingual ja="かな練習" zh="五十音" />
        </a>
        <a href="#courses/check">
          <Compass size={17} /> <Bilingual ja="レベルチェック" zh="測一測程度" />
        </a>
      </div>
    </section>
  )
}

// Three grammar questions per level. Two right answers open the next level.
function questionsFor(level) {
  const pool = core.filter((l) => l.level === level).flatMap((l) => l.turns)
  const step = Math.floor(pool.length / 3)
  return [0, 1, 2].map((i) => {
    const t = pool[i * step + Math.floor(Math.random() * step)]
    return { t, order: shuffle(3) }
  })
}
export function LevelCheck() {
  const { p, update, notify, go } = useStudy()
  const [stage, setStage] = useState(-1)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState([])
  const [result, finish] = useState(null)
  function open(index) {
    setStage(index)
    setQuestions(questionsFor(coreLevels[index]))
    setAnswers([])
  }
  const shown = useRef(0)
  useEffect(() => {
    shown.current = Date.now()
  }, [stage, answers.length])
  function answer(correct) {
    // The second half of a double tap belongs to the previous question.
    if (Date.now() - shown.current < 300) return
    const all = [...answers, correct]
    if (all.length < 3) return setAnswers(all)
    const passed = all.filter(Boolean).length >= 2
    if (passed && coreLevels[stage + 1]) return open(stage + 1)
    finish(passed ? 'N1' : coreLevels[stage])
  }
  const q = questions[answers.length]
  return (
    <div className="levelCheck">
      <div className="row returnBar">
        <a className="link" href="#courses">
          <ChevronLeft size={16} />
          レッスン一覧
        </a>
        <span>約2分</span>
      </div>
      <section className="panel exercise">
        <h1>
          <Compass /> <Bilingual ja="レベルチェック" zh="測一測由邊度開始" />
        </h1>
        {result ? (
          <>
            <p className="checkResult">
              <b>{result}</b> {stageLabels[stages.indexOf(result)]}
            </p>
            <p lang="zh-HK">
              {result === 'N5'
                ? '由零開始最穩陣。五十音同打招呼開始，每課都有中文。'
                : '建議由 ' + result + ' 開始：' + stageHints[stages.indexOf(result)] + '。覺得難，隨時可以轉低啲。'}
            </p>
            <button
              className="primary"
              onClick={() => {
                update({ ...p, level: result })
                notify('学習レベルを' + result + 'にしました')
                go('home')
              }}
            >
              <Bilingual ja={result + 'から始める'} zh="就由呢級開始" />
            </button>
            <button className="link"
              onClick={() => {
                finish(null)
                setStage(-1)
              }}
            >
              もう一度
            </button>
          </>
        ) : stage < 0 ? (
          <>
            <p lang="zh-HK">
              由最淺開始，每級三題填充題。答啱兩題就升一級，唔識就照估，最後會建議你由邊度學起。結果唔會影響
              XP。
            </p>
            <button className="primary" onClick={() => open(0)}>
              <Bilingual ja="始める" zh="開始" />
            </button>
          </>
        ) : (
          <div key={q.t.id}>
            <small>
              {coreLevels[stage]} ・ {answers.length + 1} / 3
            </small>
            <p className="blankZh" lang="zh-HK">
              {q.t.blank.zh}
            </p>
            <p className="blankLine">
              <JP text={q.t.blank.text.split('＿')[0]} />
              <span className="gap">　？　</span>
              <JP text={q.t.blank.text.split('＿')[1]} />
            </p>
            <div className="blankOptions">
              {q.order.map((i) => (
                <button key={i} onClick={() => answer(i === 0)}>
                  <JP text={q.t.blank.options[i]} />
                </button>
              ))}
              <button onClick={() => answer(false)}>
                <Bilingual ja="分からない" zh="唔識" />
              </button>
            </div>
          </div>
        )}
      </section>
      <p className="fictionNote">学習の目安です。日本語能力試験の判定ではありません。</p>
    </div>
  )
}
