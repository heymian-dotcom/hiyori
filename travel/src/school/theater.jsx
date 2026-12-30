import { useState, useEffect, useRef } from 'react'
import {
  ArrowRight,
  LockKeyhole,
  CheckCircle2,
  RotateCcw,
  MessagesSquare,
  Mic,
  Eye,
  Ticket,
  Check,
} from 'lucide-react'
import { JP, Gloss, Dialog, Recorder, Speed, useApp } from '../ui'
import { Art, Keep, SchoolPage, Resume, Voices, Line, LevelRow, Cheer, Prize, Return } from './common'
import { stages, plays } from './stories'
import { question } from './questions'
import { respond, advance, atStep } from './engine'

export function TheaterLink() {
  const { profile: p, go } = useApp()
  return (
    <button className="stagePoster miniPoster" onClick={() => go('theater')}>
      <span>
        <small>
          <MessagesSquare size={15} /> 文化祭の一日
        </small>
        <b>しば劇場</b>
        <em>
          会話・{p.school.endings.length} / 10 <ArrowRight size={15} />
        </em>
      </span>
      <img loading="lazy" alt="" src="./images/stage.webp" />
    </button>
  )
}
function Transcript({ story }) {
  return (
    <div className="scriptList">
      {story.turns.map((t, i) => (
        <div key={t.key}>
          <b>
            {i + 1} ・ {t.role}
          </b>
          <Line line={t.prompt} small />
          <b>あなた</b>
          <Line line={t} small>
            <Keep c={t} />
          </Line>
        </div>
      ))}
      <b>{story.turns[0].role} ・ エンディング</b>
      <Line line={story.finale} small />
    </div>
  )
}
export function Theater() {
  const { profile: p, sound, train, update } = useApp()
  const s = p.school,
    act = stages.find((t) => t.level === s.grade)
  const [open, see] = useState(null)
  return (
    <SchoolPage className="studyMid playHub">
      <Return to="games">ゲーム横丁</Return>
      <div className="stagePoster">
        <span>
          <small>文化祭の一日</small>
          <h1>しば劇場</h1>
          <em>
            <Ticket size={16} /> {s.endings.length} / 10
          </em>
        </span>
        <img alt="" src="./images/stage.webp" />
      </div>
      <Resume />
      <LevelRow
        choose={(grade) => {
          sound.stop()
          update({ ...p, school: { ...s, grade } })
        }}
      />
      <section className="sPanel" key={act.level}>
        <div className="row spread sceneName">
          <h2>{act.title}</h2>
          <b>{act.time}</b>
        </div>
        <div className="castMember">
          <Art face n={act.actor} />
          <div>
            <b>{act.role}</b>
            <Line line={act.prompt} small />
          </div>
        </div>
        <h3>どちらの役にする？</h3>
        <p lang="zh-HK" className="sHint">
          揀一條路線，聽對方點講，再按提示開口。三次回應揀啱兩次就解鎖結局，口講另外自評。
        </p>
        <div className="grid2 paths">
          {act.paths.map((t) => (
            <button className="stageChoice" key={t.arc} onClick={() => train('theater', act.level, t.arc)}>
              <Art n={t.art} />
              <b>{t.choice}</b>
              <span>
                {s.endings.includes(t.arc) ? (
                  <>
                    <Check size={16} /> クリア
                  </>
                ) : (
                  <>
                    始める <ArrowRight size={15} />
                  </>
                )}
              </span>
            </button>
          ))}
        </div>
      </section>
      <div className="sTitle">
        <h2>
          <Ticket /> 結末コレクション
        </h2>
        <b>{s.endings.length} / 10</b>
      </div>
      <p className="sHint" lang="zh-HK">
        解鎖後，撳入去重聽由開場到結局嘅完整對話。
      </p>
      <div className="grid2 stubs">
        {Object.values(plays).map((t) => {
          const got = s.endings.includes(t.arc)
          return (
            <button
              key={t.arc}
              disabled={!got}
              className="ticketStub"
              onClick={() => {
                sound.stop()
                see(t)
              }}
            >
              <small>
                {t.level} ・ {t.time}
              </small>
              <b>{got ? t.name : t.choice}</b>
              {got ? <Art n={t.art} /> : <LockKeyhole size={17} />}
            </button>
          )
        })}
      </div>
      {open && (
        <Dialog
          title={open.name}
          close={() => {
            sound.stop()
            see(null)
          }}
        >
          <Transcript story={open} />
        </Dialog>
      )}
    </SchoolPage>
  )
}
export function Cue({ c }) {
  return (
    <div className="actorCue">
      <b>
        <Mic size={15} /> あなたの役
      </b>
      <JP text={c.goal} mini />
      <Gloss>{c.hint}</Gloss>
    </div>
  )
}
// No model, translation of the model, choice list or model audio before the learner's turn.
// Captions are an accessibility option. The task scores replies and self-assessment only.
export function Take({ w, children }) {
  const { profile: p, day, sound, update } = useApp()
  const t = atStep(w),
    q = question(t),
    c = q.c,
    stage = stages.find((x) => x.level === w.id)
  const [listen, heard] = useState(false),
    [caption, show] = useState(false),
    [answering, answer] = useState(false)
  const marked = w.checked !== null
  const active = answering || marked
  const focus = useRef()
  useEffect(() => {
    const el = focus.current
    if (
      active &&
      el &&
      (el.getBoundingClientRect().top > window.innerHeight - 275 || el.getBoundingClientRect().top < 0)
    )
      el.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [active, marked])
  function move(yes) {
    sound.stop()
    update(advance(p, day, yes))
    window.scrollTo(0, 0)
  }
  function choose(i) {
    if (marked || !answering) return
    sound.stop()
    update(respond(p, i === q.correct, day, i))
  }
  return (
    <>
      <div className="roundMeter">
        <progress max={3} value={w.scores.length + Number(marked)} />
        <b>{w.scores.length + 1} / 3</b>
      </div>
      <div className="row spread qRow">
        <b className="skillPill">
          {w.id}　{stage.time} ・ {plays[w.arc].choice}
        </b>
        <Speed compact />
      </div>
      <section className="sPanel acting">
        <div className="castMember">
          <Art n={stage.actor} face />
          <div>
            <b>{stage.role}</b>
            <Voices label="声を聞く" primary line={c.prompt} heard={() => heard(true)} />
            {caption || marked ? (
              <>
                <JP text={c.prompt.jp} id={c.prompt.key} mini />
                <Gloss>{c.prompt.zh}</Gloss>
              </>
            ) : (
              <button className="sPlain caption" onClick={() => show(true)}>
                <Eye size={16} /> 字幕を見る
              </button>
            )}
          </div>
        </div>
        <Cue c={c} />
        <Recorder phase={marked ? 2 : active ? 1 : 0} />
        {!active && (
          <>
            <p lang="zh-HK" className="sHint">
              {listen || caption
                ? '試用自己嘅講法回應。唔使開咪都可以繼續。'
                : '先聽對方講，或者撳字幕睇對話。'}
            </p>
            <button
              className="primary toLines"
              disabled={!listen && !caption}
              onClick={() => {
                sound.stop()
                answer(true)
              }}
            >
              話したら返事を選ぶ <ArrowRight size={18} />
            </button>
          </>
        )}
      </section>
      {active && !marked && (
        <div ref={focus} className="scriptChoices">
          <h2>役に合う返事は？</h2>
          {children(choose)}
        </div>
      )}
      {marked && (
        <section ref={focus} className={'qVerdict cueVerdict ' + (w.checked ? 'wasRight' : 'wasWrong')}>
          <h3>
            {w.checked ? (
              <>
                <CheckCircle2 size={20} />
                伝わった！
              </>
            ) : (
              <>
                <RotateCcw size={20} />
                言い直してみよう
              </>
            )}
          </h3>
          {!w.checked && Number.isInteger(w.picked) && (
            <div className="scriptPicked">
              <small>選んだ返事</small>
              <JP text={q.choices[w.picked]} mini />
            </div>
          )}
          <b>お手本</b>
          <Line line={c}>
            <Keep c={c} />
          </Line>
          <div className="sTip">
            <b>{c.pattern}</b>
            <Gloss>{c.note}</Gloss>
          </div>
          <p className="sHint" lang="zh-HK">
            啱啱開口時有冇講到重點？即使揀啱，想再練口講都可以揀「もう一度」。故事會按示範接落去。
          </p>
          <div className="selfMark">
            <button className="outline" onClick={() => move(false)}>
              <RotateCcw size={17} />
              もう一度
            </button>
            <button className="primary" onClick={() => move(true)}>
              言えた <ArrowRight size={16} />
            </button>
          </div>
        </section>
      )}
    </>
  )
}
export function Finale({ w }) {
  const { profile: p, train, go } = useApp(),
    s = p.school
  const story = plays[w.arc],
    won = !!w.result.stars
  const alt = stages.find((t) => t.level === w.id).paths.find((t) => t.arc !== w.arc)
  const missed = w.steps.flatMap((t, i) => [
    ...(w.scores[i] ? [] : [t]),
    ...(w.spoken[i] ? [] : [{ ...t, mode: 'talk' }]),
  ])
  return (
    <>
      <section className="sPanel studyResult stageEnding">
        {won && <Cheer />}
        <Art n={story.art} size={86} />
        <small>
          {w.id} ・ {story.title}
        </small>
        <h1>{won ? story.name : 'もう一度、舞台へ'}</h1>
        <div className="resultGrid">
          <div>
            <b>{w.scores.filter(Boolean).length} / 3</b>
            <small>返事 ・ 正解</small>
          </div>
          <div>
            <b>{w.spoken.filter(Boolean).length} / 3</b>
            <small>発話 ・ 自己評価</small>
          </div>
        </div>
        <Prize xp={w.earned} coins={w.coins} />
        {won ? (
          <div className="endingNote">
            <b>
              <Ticket size={17} /> 結末 ・ {s.endings.length} / 10
            </b>
            <Line line={story.finale} />
          </div>
        ) : (
          <p className="sHint" lang="zh-HK">
            三次回應有兩次揀啱就可以聽結局。試吓跟讀後再挑戰。
          </p>
        )}
        <div className="resultBtns">
          {missed.length > 0 && (
            <button className="primary" onClick={() => train('wrong', w.id, missed)}>
              苦手なところを練習 ・ {missed.length}
            </button>
          )}
          <button className={won ? 'outline' : 'primary'} onClick={() => train('theater', w.id, w.arc)}>
            同じ役でもう一度
          </button>
          <button
            className={won && !missed.length ? 'primary' : 'outline'}
            onClick={() => train('theater', w.id, alt.arc)}
          >
            別の役 ・ {alt.choice} <ArrowRight size={16} />
          </button>
          <button className="sPlain" onClick={() => go('theater')}>
            しば劇場に戻る
          </button>
        </div>
      </section>
      {won && (
        <details className="sPanel sceneScript">
          <summary>この物語の台本</summary>
          <Transcript story={story} />
        </details>
      )}
    </>
  )
}
