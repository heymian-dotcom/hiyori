// The other AI rooms: questions, made-to-order lessons, stories, writing, games,
// photos, shadowing and personal drills.
import React, { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpenText,
  Camera,
  Check,
  Dices,
  Dumbbell,
  Eye,
  EyeOff,
  GraduationCap,
  Lightbulb,
  MessageCircleQuestion,
  Mic,
  PenLine,
  RefreshCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Bilingual, JP, Play, SpeedButton, simple, stopSound, useStudy, useSupport } from './ui'
import { Answered, PairLine, Problem, Room, Speak, SpeakCheck, Working, useAi, useKept, useReward, useSoundProblem, useTask } from './studio'
import { questions, themes, topics, writing } from './aiTasks'
import { asLesson } from './core/index.js'
import { CoreStage } from './coreplay'
import { LessonIntro } from './learn'
import { advance, caseAction, shuffle } from './field'
import { coreRound, dueSkills } from './study'
import { stages, turns } from './course'

const levelOr = (p) => p.level || 'N5'
function LevelPick({ value, set }) {
  return (
    <div className="pills" role="group" aria-label="レベル">
      {stages.map((n) => (
        <button type="button" key={n} aria-pressed={value === n} onClick={() => set(n)}>
          {n}
        </button>
      ))}
    </div>
  )
}

export function Ask() {
  const task = useTask()
  const reward = useReward('ask')
  const [log, keep] = useKept('ask', [])
  const [text, type] = useState('')
  const samples = useMemo(() => shuffle(questions.length).slice(0, 4).map((i) => questions[i]), [])
  async function send(question) {
    question = question.trim()
    if (!question || task.busy) return
    const history = log.slice(-3).flatMap((x) => [
      { who: 'me', text: x.question.slice(0, 240) },
      { who: 'you', text: simple(x.data.answer).slice(0, 240) },
    ])
    const data = await task.ask('ask', { question, history })
    if (!data) return type(question)
    type('')
    keep([...log, { question, data }].slice(-12))
    reward()
  }
  return (
    <Room title="何でも質問" zh="文法、用詞、禮儀，用中文問就得" icon={MessageCircleQuestion}>
      <div className="askLog">
        {log.map((x, i) => (
          <section key={i} className="panel">
            <b className="askQuestion">{x.question}</b>
            <Answered data={x.data} />
          </section>
        ))}
        {!log.length && (
          <div className="askSamples" lang="zh-HK">
            {samples.map((q) => (
              <button key={q} disabled={!!task.busy} onClick={() => send(simple(q))}>
                <JP lang="zh-HK" text={q} />
              </button>
            ))}
          </div>
        )}
      </div>
      {task.busy && <Working task={task} />}
      <Problem code={task.error} />
      <form
        className="studioAsk"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <div>
          <input
            type="text"
            maxLength={300}
            value={text}
            aria-label="質問"
            placeholder="例如：點樣婉轉拒絕飲酒？"
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary" disabled={!!task.busy || !text.trim()}>
            <Send size={17} /> 質問
          </button>
        </div>
      </form>
    </Room>
  )
}

// Made-to-order lessons ------------------------------------------------------

const shelf = (name) => 'hiyori-mylessons-1:' + name
function readShelf(name) {
  try {
    const list = JSON.parse(localStorage.getItem(shelf(name)))
    return Array.isArray(list) ? list.filter((x) => x?.data?.turns?.length === 3 && x.data.words?.length === 6) : []
  } catch {
    return []
  }
}
export function fromAi(data, level, ai, failed) {
  const voice = data.voice || 'f1'
  const mine = voice.startsWith('m') ? 'f4' : 'm2'
  const say = (text, who = 'f4') => ai.speak(text, who)
  const lesson = asLesson({
    number: 'ai',
    level,
    topic: 'life',
    icon: data.words[0].emoji || '✨',
    title: data.title,
    titleZh: data.title_zh,
    scene: data.scene.ja,
    sceneZh: data.scene.zh,
    goalZh: data.goal,
    role: data.role,
    words: data.words.map((w) => [w.ja, w.zh, w.emoji]),
    point: { ...data.point, examples: data.point.examples.map((e) => [e.ja, e.zh]) },
    turns: data.turns.map((t) => ({
      prompt: t.prompt.ja,
      meaning: t.prompt.zh,
      wrong: t.wrong,
      choices: [t.prompt.zh, ...t.wrong],
      reply: t.reply.ja,
      zh: t.reply.zh,
      alternatives: t.others.map((o) => o.ja),
      alternativesZh: t.others.map((o) => o.zh),
      why: t.others.map((o) => o.why),
      intent: t.intent,
      intentZh: '',
      tip: '',
      note: t.note,
      chunks: t.chunks,
      blank: t.blank,
    })),
  })
  for (const t of lesson.turns) {
    t.choicesZh = null
    t.failed = failed
    t.sound = (part) =>
      part === 'q'
        ? say(t.prompt, voice)
        : say(part === 'b' ? t.blank.text.replace('＿', t.blank.options[0]) : t.reply, mine)
  }
  lesson.failed = failed
  lesson.sound = (part) => {
    const i = Number(part.slice(1))
    return say(part[0] === 'w' ? lesson.words[i][0] : lesson.point.examples[i][0])
  }
  return lesson
}

function MadeLesson({ item, leave }) {
  const ai = useAi()
  const reward = useReward('lesson')
  const failed = useSoundProblem()
  const lesson = useMemo(() => fromAi(item.data, item.level, ai, failed), [item, ai, failed])
  const [round, setRound] = useState(null)
  const [score, finish] = useState(null)
  if (score)
    return (
      <Room title="マイレッスン" zh="完成！" icon={GraduationCap}>
        <section className="panel results center">
          <h1>お疲れさま！</h1>
          <p>
            {lesson.title} ・ 正解 {score.filter(Boolean).length} / {score.length}
          </p>
          <button
            className="primary"
            onClick={() => {
              finish(null)
              setRound(coreRound(lesson))
            }}
          >
            <RefreshCcw size={17} /> もう一度
          </button>
          <button className="link" onClick={leave}>
            <Bilingual ja="別のレッスンを作る" zh="整另一課" />
          </button>
        </section>
      </Room>
    )
  if (round) {
    const t = lesson.turns.find((x) => x.id === round.steps[round.at].id)
    return (
      <CoreStage
        own
        l={lesson}
        t={t}
        r={round}
        onExit={() => {
          stopSound()
          setRound(null)
        }}
        act={(action, value) => {
          stopSound()
          setRound(caseAction(round, action, value))
        }}
        next={(ok) => {
          stopSound()
          const after = advance(round, ok)
          window.scrollTo(0, 0)
          if (after.at < after.steps.length) return setRound(after)
          setRound(null)
          finish(after.answers)
          reward()
        }}
      />
    )
  }
  return (
    <Room title="マイレッスン" zh="AI 為你編嘅課" icon={GraduationCap}>
      <button className="link" onClick={leave}>
        ← <Bilingual ja="一覧に戻る" zh="返回" />
      </button>
      <LessonIntro l={lesson} begin={() => setRound(coreRound(lesson))} />
    </Room>
  )
}

export function Lessons() {
  const { p, account, notify } = useStudy()
  const task = useTask()
  const [level, setLevel] = useState(levelOr(p))
  const [topic, type] = useState('')
  const [open, show] = useKept('lesson', null)
  const [saved, setSaved] = useState(() => readShelf(account.name))
  function store(list) {
    setSaved(list)
    try {
      localStorage.setItem(shelf(account.name), JSON.stringify(list))
    } catch {
      notify('この端末に保存できませんでした。')
    }
  }
  async function make(e) {
    e?.preventDefault()
    const wanted = topic.trim()
    if (!wanted) return
    const data = await task.ask('lesson', { topic: wanted }, level)
    if (data) show({ data, level, topic: wanted })
  }
  if (open)
    return (
      <>
        <MadeLesson key={open.data.title + open.topic} item={open} leave={() => show(null)} />
        {!saved.some((x) => x.data.title === open.data.title && x.topic === open.topic) && (
          <button
            className="secondary saveMade"
            onClick={() => {
              store([open, ...saved].slice(0, 20))
              notify('この端末に保存しました')
            }}
          >
            <Check size={17} /> <Bilingual ja="この端末に保存" zh="留低呢課" />
          </button>
        )}
      </>
    )
  return (
    <Room title="マイレッスン" zh="講個題目，AI 即刻編一課畀你" icon={GraduationCap}>
      <form className="studioAsk" onSubmit={make}>
        <LevelPick value={level} set={setLevel} />
        <div>
          <input
            type="text"
            maxLength={160}
            value={topic}
            aria-label="レッスンのテーマ"
            placeholder="例如：同日本客食飯，傾到旅行"
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary" disabled={!!task.busy || !topic.trim()}>
            <Sparkles size={17} /> 作る
          </button>
        </div>
      </form>
      {task.busy && <Working task={task} ja="レッスンを作っています…" zh="編緊課文，大約半分鐘" />}
      <Problem code={task.error} />
      <h3>
        <Bilingual ja="テーマの例" zh="唔知整咩好？" />
      </h3>
      <div className="askSamples" lang="zh-HK">
        {topics
          .filter((t) => t.level === level)
          .concat(topics.filter((t) => t.level !== level))
          .slice(0, 8)
          .map((t) => (
            <button key={t.zh} onClick={() => type(t.zh)}>
              {t.emoji} {t.zh}
            </button>
          ))}
      </div>
      {saved.length > 0 && (
        <>
          <h3>
            <Bilingual ja="保存したレッスン" zh="你留低嘅課" />
          </h3>
          <div className="madeList">
            {saved.map((x, i) => (
              <div className="panel" key={x.data.title + i}>
                <button
                  onClick={() => {
                    // A lesson still being written must not replace the one opened now.
                    task.cancel()
                    show(x)
                  }}
                >
                  <span aria-hidden="true">{x.data.words[0].emoji}</span>
                  <b>{x.data.title}</b>
                  <small lang="zh-HK">
                    {x.level} ・ {x.data.title_zh}
                  </small>
                </button>
                <button
                  className="iconBtn"
                  aria-label={x.data.title + 'を削除'}
                  onClick={() => store(saved.filter((y) => y !== x))}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Room>
  )
}

// Stories --------------------------------------------------------------------

function Choice({ q, done }) {
  const [order] = useState(() => shuffle(q.options.length))
  const [picked, pick] = useState(null)
  return (
    <div className="storyQuiz">
      <b>
        <JP text={q.question.ja} />
        <small lang="zh-HK">{q.question.zh}</small>
      </b>
      <div className="blankOptions">
        {order.map((i) => (
          <button
            key={i}
            disabled={picked !== null}
            className={picked === null ? '' : i === 0 ? 'correct' : i === picked ? 'incorrect' : ''}
            onClick={() => {
              pick(i)
              done(i === 0)
            }}
          >
            <JP text={q.options[i].ja} />
          </button>
        ))}
      </div>
      {picked !== null && (
        <small lang="zh-HK">
          {q.options[0].zh}　{q.why}
        </small>
      )}
    </div>
  )
}
export function Stories() {
  const { p } = useStudy()
  const task = useTask()
  const reward = useReward('story')
  const support = useSupport()
  const [level, setLevel] = useState(levelOr(p))
  const [theme, type] = useState('')
  const [story, show] = useKept('story', null)
  const [chinese, translate] = useState(null)
  const answered = useRef(0)
  const open = chinese ?? support
  async function make(topic) {
    if (!topic.trim() || task.busy) return
    const data = await task.ask('story', { topic: topic.trim() }, level)
    if (!data) return
    answered.current = 0
    show({ ...data, level, id: Date.now() })
    window.scrollTo(0, 0)
  }
  if (story)
    return (
      <Room title="お話メーカー" zh="AI 為你寫嘅故事" icon={BookOpenText}>
        <div className="row returnBar">
          <button className="link" onClick={() => show(null)}>
            ← <Bilingual ja="別のお話を作る" zh="寫另一個" />
          </button>
          <SpeedButton />
          <button className="hint" onClick={() => translate(!open)}>
            {open ? <EyeOff size={17} /> : <Eye size={17} />} 中文
          </button>
        </div>
        <article className="panel storyText" key={story.id}>
          <h2>
            {story.emoji} <JP text={story.title.ja} />
            <small lang="zh-HK">{story.title.zh}</small>
          </h2>
          {story.paragraphs.map((x, i) => (
            <div className="pairLine" key={i}>
              <Speak text={x.ja} voice="f3" />
              <div>
                <JP text={x.ja} />
                {open && <small lang="zh-HK">{x.zh}</small>}
              </div>
            </div>
          ))}
        </article>
        <section className="panel">
          <h3>
            <Bilingual ja="新しいことば" zh="生字" />
          </h3>
          {story.words.map((x) => (
            <PairLine key={x.ja} pair={x} />
          ))}
        </section>
        <section className="panel">
          <h3>
            <Bilingual ja="読めましたか？" zh="考吓你" />
          </h3>
          {story.quiz.map((q, i) => (
            <Choice
              key={story.id + '-' + i}
              q={q}
              done={() => {
                if (++answered.current === story.quiz.length) reward()
              }}
            />
          ))}
        </section>
      </Room>
    )
  return (
    <Room title="お話メーカー" zh="揀個主題，AI 寫個故事畀你讀" icon={BookOpenText}>
      <LevelPick value={level} set={setLevel} />
      <form
        className="studioAsk"
        onSubmit={(e) => {
          e.preventDefault()
          make(theme)
        }}
      >
        <div>
          <input
            type="text"
            maxLength={160}
            value={theme}
            aria-label="お話のテーマ"
            placeholder="例如：一隻唔識游水嘅鴨"
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary" disabled={!!task.busy || !theme.trim()}>
            <Sparkles size={17} /> 作る
          </button>
        </div>
      </form>
      {task.busy && <Working task={task} ja="お話を書いています…" zh="寫緊故事，大約二十秒" />}
      <Problem code={task.error} />
      <div className="themeGrid">
        {themes.map((t) => (
          <button key={t.id} className="panel" disabled={!!task.busy} onClick={() => make(t.zh)}>
            <span aria-hidden="true">{t.emoji}</span>
            <JP text={t.ja} />
            <small lang="zh-HK">{t.zh}</small>
          </button>
        ))}
      </div>
    </Room>
  )
}

// Writing --------------------------------------------------------------------

function Marks({ data }) {
  return (
    <div className="marks">
      {[
        ['task', '內容'],
        ['grammar', '文法'],
        ['natural', '自然度'],
      ].map(([key, zh]) => (
        <div key={key}>
          <small lang="zh-HK">{zh}</small>
          <b>{data[key]}</b>
          <span>/ 5</span>
        </div>
      ))}
    </div>
  )
}
export function Writing() {
  const { p } = useStudy()
  const task = useTask()
  const reward = useReward('write')
  const [level, setLevel] = useState(levelOr(p))
  const list = writing.filter((w) => w.level === level)
  const [chosen, choose] = useKept('writing-task', null)
  const [text, type] = useKept('writing-text', '')
  const [result, show] = useKept('writing-result', null)
  const size = [...text].length
  async function send() {
    const data = await task.ask('write', { task: chosen.title + '。' + chosen.promptZh, text }, chosen.level)
    if (!data) return
    show(data)
    reward()
  }
  function reset() {
    task.cancel()
    choose(null)
    type('')
    show(null)
  }
  if (!chosen)
    return (
      <Room title="作文ルーム" zh="寫幾句都得，AI 即刻批改" icon={PenLine}>
        <LevelPick value={level} set={setLevel} />
        <div className="writingList">
          {list.map((w) => (
            <button key={w.id} className="panel" onClick={() => choose(w)}>
              <b>{w.title}</b>
              <span lang="zh-HK">{w.titleZh}</span>
              <small lang="zh-HK">{w.promptZh}</small>
            </button>
          ))}
          <button
            className="panel"
            onClick={() =>
              choose({
                id: 'free',
                level,
                title: '自由作文',
                titleZh: '想寫咩都得',
                promptZh: '自己揀題目。可以貼一段想改嘅日文，記得唔好有真實客戶資料。',
                hints: [],
                min: 1,
                max: 600,
              })
            }
          >
            <b>自由作文</b>
            <span lang="zh-HK">自己揀題目，或者貼一段想改嘅日文</span>
          </button>
        </div>
      </Room>
    )
  return (
    <Room title="作文ルーム" zh={chosen.titleZh} icon={PenLine}>
      <button className="link" onClick={reset}>
        ← <Bilingual ja="別のテーマ" zh="揀第二題" />
      </button>
      <section className="panel">
        <h2>{chosen.title}</h2>
        <p lang="zh-HK">{chosen.promptZh}</p>
        {chosen.hints.map((h) => (
          <PairLine key={h.ja} pair={h} />
        ))}
      </section>
      {!result ? (
        <div className="writeBox">
          <textarea
            lang="ja"
            rows={6}
            maxLength={800}
            value={text}
            readOnly={!!task.busy}
            aria-label="作文"
            placeholder="日本語で書いてみましょう。間違えても大丈夫！"
            onChange={(e) => type(e.target.value)}
          />
          <div className="row">
            <small>
              {size} 字 ・ めやす {chosen.min}〜{chosen.max}
            </small>
            <button className="primary" disabled={!!task.busy || !text.trim()} onClick={send}>
              <Send size={17} /> <Bilingual ja="見てもらう" zh="交畀 AI 睇" />
            </button>
          </div>
          {task.busy && <Working task={task} ja="読んでいます…" zh="睇緊你篇文" />}
          <Problem code={task.error} />
        </div>
      ) : (
        <section className="panel writeResult">
          <Marks data={result} />
          <p lang="zh-HK">👏 {result.praise}</p>
          <h3>
            <Bilingual ja="直した文" zh="改正版" />
          </h3>
          <p className="writtenText">
            <JP text={result.fixed} />
          </p>
          {result.changes.map((c, i) => (
            <div className="change" key={i}>
              <s lang="ja">{c.before}</s> <ArrowRight size={15} /> <b lang="ja">{simple(c.after)}</b>
              <small lang="zh-HK">{c.why}</small>
            </div>
          ))}
          <h3>
            <Bilingual ja="もっと自然に" zh="升級版" />
          </h3>
          <div className="pairLine">
            {result.better.length <= 300 && <Speak text={result.better} />}
            <p className="writtenText">
              <JP text={result.better} />
            </p>
          </div>
          <p lang="zh-HK">👉 {result.next}</p>
          <button className="primary" onClick={() => show(null)}>
            <RefreshCcw size={17} /> <Bilingual ja="書き直す" zh="改完再交" />
          </button>
        </section>
      )}
    </Room>
  )
}

// Games ----------------------------------------------------------------------

const answers = { yes: ['はい', '係'], no: ['いいえ', '唔係'], both: ['どちらとも', '兩可'], other: ['？', '再問清楚啲'] }
const starters = {
  N5: ['食(た)べ物(もの)ですか。', '大(おお)きいですか。', '家(いえ)にありますか。'],
  other: ['仕事(しごと)で使(つか)いますか。', '手(て)で持(も)てますか。', '生(い)き物(もの)ですか。'],
}
function GuessGame({ leave }) {
  const { p } = useStudy()
  const task = useTask()
  const reward = useReward('game')
  const level = levelOr(p)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000))
  const [log, keep] = useState([])
  const [text, type] = useState('')
  const [over, finish] = useState(null)
  async function ask(line, give_up = false) {
    line = line.trim()
    if ((!line && !give_up) || task.busy || over) return
    const history = [
      ...log.flatMap((x) => [
        { who: 'me', text: x.text },
        { who: 'you', text: simple(x.data.reply.ja).slice(0, 240) },
      ]),
      ...(line ? [{ who: 'me', text: line }] : []),
    ].slice(-40)
    const data = await task.ask('guess', { seed, turns: history, give_up })
    if (!data) return
    type('')
    if (data.word) {
      finish(data)
      if (data.answer === 'win') reward()
    } else keep([...log, { text: line, data }])
  }
  const latest = log.at(-1)
  return (
    <section className="panel gameBox">
      <button className="link" onClick={leave}>
        ← ゲーム一覧
      </button>
      <h2>
        <Bilingual ja="私のことば、なーんだ？" zh="AI 諗住一個詞，用是非題估出嚟" />
      </h2>
      <div className="guessLog">
        {log.map((x, i) => (
          <div key={i}>
            <p lang="ja">{x.text}</p>
            <b className={x.data.answer}>
              {answers[x.data.answer][0]} <small lang="zh-HK">{answers[x.data.answer][1]}</small>
            </b>
            <JP text={x.data.reply.ja} />
          </div>
        ))}
      </div>
      {over ? (
        <div className="gameOver">
          <h3>{over.answer === 'win' ? '正解！おめでとう！' : '答えはこれでした。'}</h3>
          <p className="kanaBig">
            <JP text={over.word.ja} />
          </p>
          <p lang="zh-HK">
            {over.word.zh}
            {over.answer === 'win' && '，問咗 ' + log.length + ' 條就估中！'}
          </p>
          <Speak text={over.word.ja} label="聞く" />
          <button
            className="primary"
            onClick={() => {
              setSeed(Math.floor(Math.random() * 1_000_000))
              keep([])
              finish(null)
            }}
          >
            次のことば
          </button>
        </div>
      ) : (
        <>
          {latest && log.length % 3 === 0 && (
            <p className="gameHint">
              <Lightbulb size={17} /> <JP text={latest.data.hint.ja} />
              <small lang="zh-HK">{latest.data.hint.zh}</small>
            </p>
          )}
          {!log.length && (
            <div className="askSamples">
              {(starters[level] || starters.other).map((s) => (
                <button key={s} disabled={!!task.busy} onClick={() => ask(simple(s))}>
                  <JP text={s} />
                </button>
              ))}
            </div>
          )}
          <form
            className="studioAsk"
            onSubmit={(e) => {
              e.preventDefault()
              ask(text)
            }}
          >
            <div>
              <input
                type="text"
                lang="ja"
                maxLength={120}
                value={text}
                aria-label="質問"
                placeholder="赤いですか。／りんごです。"
                onChange={(e) => type(e.target.value)}
              />
              <button className="primary" disabled={!!task.busy || !text.trim()}>
                <Send size={17} /> 聞く
              </button>
            </div>
          </form>
          {task.busy && <Working task={task} />}
          <Problem code={task.error} />
          <div className="row">
            <small lang="zh-HK">問咗 {log.length} 條，每三條有一個提示。估到就打「～です」。</small>
            <button className="link" disabled={!!task.busy} onClick={() => ask('', true)}>
              <Bilingual ja="答えを見る" zh="開估" />
            </button>
          </div>
        </>
      )}
    </section>
  )
}
function ChainGame({ leave }) {
  const task = useTask()
  const reward = useReward('game')
  const [words, keep] = useState([])
  const [text, type] = useState('')
  const [note, say] = useState(null)
  const last = words.at(-1)
  async function send(e) {
    e.preventDefault()
    const word = text.trim()
    if (!word || task.busy) return
    const data = await task.ask('shiritori', { words: [...words.map((w) => w.word), word].slice(-79) })
    if (!data) return
    if (!data.ok || !data.word) return say(data.reason)
    say(null)
    type('')
    const next = [
      ...words,
      { word, kana: data.kana, zh: data.zh },
      { word: simple(data.word), show: data.word, kana: data.word_kana, zh: data.word_zh, ai: true },
    ]
    keep(next)
    if (next.length === 10) reward()
  }
  const tail = last?.kana.replace(/ー+$/, '').slice(-1)
  return (
    <section className="panel gameBox">
      <button className="link" onClick={leave}>
        ← ゲーム一覧
      </button>
      <h2>
        <Bilingual ja="しりとり" zh="用對方個詞嘅最後一個假名，講另一個名詞。「ん」收尾就輸。" />
      </h2>
      <ol className="chain">
        {words.map((w, i) => (
          <li key={i} className={w.ai ? 'theirs' : 'mine'}>
            <b>
              <JP text={w.show || w.word} />
            </b>
            <small>{w.kana}</small>
            <small lang="zh-HK">{w.zh}</small>
          </li>
        ))}
      </ol>
      {note && (
        <p className="studioError" role="alert" lang="zh-HK">
          {note}
        </p>
      )}
      <form className="studioAsk" onSubmit={send}>
        <label htmlFor="chain-word">
          {last ? (
            <>
              「<b lang="ja">{tail}</b>」から始まることば
            </>
          ) : (
            '最初のことばをどうぞ（例：しりとり）'
          )}
        </label>
        <div>
          <input
            id="chain-word"
            type="text"
            lang="ja"
            maxLength={20}
            value={text}
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary" disabled={!!task.busy || !text.trim()}>
            <Send size={17} /> 出す
          </button>
        </div>
      </form>
      {task.busy && <Working task={task} />}
      <Problem code={task.error} />
      <div className="row">
        <small lang="zh-HK">接到 {words.length} 個詞。接夠 10 個有 +10 XP（每日一次）。</small>
        <button className="link"
          onClick={() => {
            task.cancel()
            keep([])
            say(null)
          }}
        >
          最初から
        </button>
      </div>
    </section>
  )
}
export function Games() {
  const [game, play] = useState('')
  return (
    <Room title="ことばゲーム" zh="玩住學" icon={Dices}>
      {game === 'guess' ? (
        <GuessGame leave={() => play('')} />
      ) : game === 'chain' ? (
        <ChainGame leave={() => play('')} />
      ) : (
        <div className="gameList">
          <button className="panel" onClick={() => play('guess')}>
            <span aria-hidden="true">🔮</span>
            <b>私のことば、なーんだ？</b>
            <small lang="zh-HK">AI 諗住一個詞，用日文是非題估出嚟</small>
          </button>
          <button className="panel" onClick={() => play('chain')}>
            <span aria-hidden="true">🔗</span>
            <b>しりとり</b>
            <small lang="zh-HK">日文接龍，睇你頂到幾耐</small>
          </button>
          <a className="panel" href="#ai/talk">
            <span aria-hidden="true">🕵️</span>
            <b>なぞ解き会話</b>
            <small lang="zh-HK">喺即興會話揀「なぞ解き」，盤問角色搵真相</small>
          </a>
        </div>
      )}
    </Room>
  )
}

// Photos ---------------------------------------------------------------------

async function shrink(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    // Redrawing also drops location and camera details from the file.
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.6, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality)
      if (data.length < 2_100_000) return data
    }
    throw Error('image')
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function Photos() {
  const task = useTask()
  const reward = useReward('photo')
  const [image, setImage] = useKept('photo', '')
  const [data, show] = useKept('photo-result', null)
  async function choose(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    task.cancel()
    show(null)
    try {
      const smaller = await shrink(file)
      // The previous photo could still be sent while this one was prepared.
      task.cancel()
      show(null)
      setImage(smaller)
      task.warn('')
    } catch {
      task.warn('image')
    }
  }
  async function send() {
    const result = await task.ask('photo', { image })
    if (!result) return
    show(result)
    reward()
  }
  return (
    <Room title="写真で日本語" zh="影餐牌、路牌、枱面都得" icon={Camera}>
      <label className="photoPick">
        <Camera size={26} />
        <Bilingual ja={image ? '別の写真を選ぶ' : '写真を撮る・選ぶ'} zh="影相或者揀相" />
        <input type="file" accept="image/*" onChange={choose} />
      </label>
      <p lang="zh-HK">相片會先喺手機縮細同移除位置資料，撳「AIに見せる」先送出。唔好影文件、證件或者人樣。</p>
      {image && <img className="photoView" src={image} alt="選んだ写真" />}
      {image && !data && (
        <button className="primary" disabled={!!task.busy} onClick={send}>
          <Sparkles size={17} /> <Bilingual ja="AIに見せる" zh="送出畀 AI 睇" />
        </button>
      )}
      {task.busy && <Working task={task} ja="写真を見ています…" zh="睇緊張相" />}
      <Problem code={task.error} />
      {data && (
        <section className="panel">
          <PairLine pair={data.summary} />
          <h3>
            <Bilingual ja="写真の中のことば" zh="相入面嘅詞" />
          </h3>
          {data.items.map((x, i) => (
            <PairLine key={i} pair={x} />
          ))}
          {data.lines.length > 0 && (
            <>
              <h3>
                <Bilingual ja="書いてあること" zh="相中文字" />
              </h3>
              {data.lines.map((x, i) => (
                <PairLine key={i} pair={x} />
              ))}
            </>
          )}
          <h3>
            <Bilingual ja="ここで言ってみよう" zh="呢度可以講" />
          </h3>
          {data.talk.map((x) => (
            <PairLine key={x.ja} pair={x} />
          ))}
        </section>
      )}
    </Room>
  )
}

// Shadowing ------------------------------------------------------------------

export function Shadowing() {
  const { p } = useStudy()
  const reward = useReward('speak')
  const [level, setLevel] = useState(levelOr(p))
  const [deal, again] = useState(0)
  const deck = useMemo(() => {
    const pool = turns.filter((t) => t.level === level && !t.reply.includes('{name}'))
    return shuffle(pool.length)
      .slice(0, 5)
      .map((i) => pool[i])
  }, [level, deal])
  const [at, move] = useState(0)
  const [scores, mark] = useState({})
  const t = deck[at]
  const support = useSupport()
  function restart(next) {
    stopSound()
    move(0)
    mark({})
    next()
  }
  const finished = at >= deck.length
  return (
    <Room title="発音チャレンジ" zh="聽一次，跟住講，睇 AI 聽到幾多" icon={Mic}>
      <LevelPick value={level} set={(n) => restart(() => setLevel(n))} />
      {finished ? (
        <section className="panel results center">
          <h1>お疲れさま！</h1>
          <p>
            平均 {Math.round(Object.values(scores).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(scores).length))}%
          </p>
          <button className="primary" onClick={() => restart(() => again(deal + 1))}>
            <RefreshCcw size={17} /> 次の5文
          </button>
        </section>
      ) : (
        <section className="panel shadow" key={t.id}>
          <div className="row">
            <b>
              {at + 1} / {deck.length}
            </b>
            <SpeedButton />
          </div>
          <p className="blankLine">
            <JP text={t.reply} />
          </p>
          {support && <p lang="zh-HK">{t.zh}</p>}
          <div className="fieldAudio">
            <Play t={t} label="お手本" large />
            <Play t={t} slow />
          </div>
          <SpeakCheck
            target={t.reply}
            onScore={(n) => mark({ ...scores, [t.id]: Math.max(n, scores[t.id] || 0) })}
            fallback={null}
          />
          <button
            className="primary"
            disabled={!(t.id in scores)}
            onClick={() => {
              stopSound()
              if (at === deck.length - 1) reward()
              move(at + 1)
            }}
          >
            次へ <ArrowRight size={18} />
          </button>
          <button className="link"
            onClick={() => {
              stopSound()
              move(at + 1)
            }}
          >
            <Bilingual ja="スキップ" zh="跳過" />
          </button>
        </section>
      )}
    </Room>
  )
}

// Personal drills ------------------------------------------------------------

export function Drills() {
  const { p, today } = useStudy()
  const task = useTask()
  const reward = useReward('drill')
  const weak = useMemo(() => {
    const score = (t) =>
      Math.min(9, ...Object.values(p.skillMemory?.[t.id] || {}).map((c) => c.rank)) + (dueSkills(p, t, today).length ? 0 : 5)
    return turns
      .filter((t) => p.skillMemory?.[t.id] && !t.reply.includes('{name}'))
      .sort((a, b) => score(a) - score(b))
      .slice(0, 6)
  }, [p, today])
  const [round, deal] = useState(null)
  const [at, move] = useState(0)
  const [picked, pick] = useState(null)
  const [hits, count] = useState(0)
  async function make() {
    const data = await task.ask('drill', { items: weak.map((t) => ({ ja: t.reply, zh: t.zh })) })
    if (!data) return
    deal(data.questions.map((q) => ({ ...q, order: shuffle(3) })))
    move(0)
    pick(null)
    count(0)
  }
  const q = round?.[at]
  return (
    <Room title="苦手ドリル" zh="AI 按你答錯過嘅句子出新題" icon={Dumbbell}>
      {!round && (
        <section className="panel">
          {weak.length ? (
            <>
              <p lang="zh-HK">今次會針對呢啲句子：</p>
              <ul className="weakList">
                {weak.map((t) => (
                  <li key={t.id}>
                    <JP text={t.reply} />
                    <small lang="zh-HK">{t.zh}</small>
                  </li>
                ))}
              </ul>
              <button className="primary" disabled={!!task.busy} onClick={make}>
                <Sparkles size={17} /> <Bilingual ja="ドリルを作る" zh="出題" />
              </button>
            </>
          ) : (
            <>
              <p lang="zh-HK">仲未有學習紀錄。先上一課，之後就可以針對弱點出題。</p>
              <a className="primary" href="#courses/step">
                ステップコースへ
              </a>
            </>
          )}
          {task.busy && <Working task={task} ja="問題を作っています…" zh="出緊題目" />}
          <Problem code={task.error} />
        </section>
      )}
      {round && !q && (
        <section className="panel results center">
          <h1>
            {hits} / {round.length} 正解！
          </h1>
          <button className="primary" onClick={() => deal(null)}>
            <RefreshCcw size={17} /> もう一度作る
          </button>
        </section>
      )}
      {q && (
        <section className="panel coreExercise" key={at}>
          <b>
            {at + 1} / {round.length}
          </b>
          <p className="blankZh" lang="zh-HK">
            {q.zh}
          </p>
          <p className="blankLine">
            <JP text={q.text.split('＿')[0]} />
            <span className="gap">{picked === null ? '　？　' : <JP text={q.options[0]} />}</span>
            <JP text={q.text.split('＿')[1]} />
          </p>
          <div className="blankOptions">
            {q.order.map((i) => (
              <button
                key={i}
                disabled={picked !== null}
                className={picked === null ? '' : i === 0 ? 'correct' : i === picked ? 'incorrect' : ''}
                onClick={() => {
                  pick(i)
                  if (i === 0) count(hits + 1)
                }}
              >
                {picked === i && i !== 0 && <X size={15} />}
                <JP text={q.options[i]} />
              </button>
            ))}
          </div>
          {picked !== null && (
            <div className="coreVerdict success">
              <p lang="zh-HK">
                <Search size={16} /> {q.why}
              </p>
              <Speak text={q.text.replace('＿', q.options[0])} label="文を聞く" />
              <button
                className="primary"
                onClick={() => {
                  stopSound()
                  pick(null)
                  if (at === round.length - 1) reward()
                  move(at + 1)
                }}
              >
                次へ <ArrowRight size={18} />
              </button>
            </div>
          )}
        </section>
      )}
    </Room>
  )
}
