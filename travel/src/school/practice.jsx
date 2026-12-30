import { Take, Finale, Cue } from './theater'
import { useEffect, useRef, useState } from 'react'
import {
  Mic,
  ArrowRight,
  RotateCcw,
  Check,
  X,
  Undo2,
  Heart,
  Flame,
  CheckCircle2,
  CircleHelp,
} from 'lucide-react'
import { useApp, JP, Gloss, Sound, Recorder, Speed, Stars } from '../ui'
import { plain } from '../content'
import { byUnit, cards, norm, units } from './course'
import { isNoteMode, noteReading } from './notebook'
import { verbSolved, belts, beltEarned } from './dojo'
import { Belt, VerbModel } from './dojo-page'
import {
  activities,
  modes,
  question,
  typedCorrect,
  sample,
  ordered,
  series,
  arcade,
  guardian,
  bossIcon,
  served,
} from './questions'
import { sweets } from './cafe'
import { Treat, ShareChallenge, NewSweet, SweetLink } from './festival'
import { advance, respond, revealHint, atStep, combo, bestCombo, cleared, bossOpen, pair } from './engine'
import { Art, SchoolPage, Return, LinkBox, Keep, Voices, Line, Prize, Cheer } from './common'
const selfGrade = ['mine', 'card', 'talk', 'recite']
const speaking = ['talk', 'recite']
const instructions = {
  line: ['役に合う返事は？', '重溫劇場，揀符合角色目標嘅回應。'],
  word: ['意味はどれ？', '揀返呢個詞嘅意思。'],
  yomi: ['どう読む？', '揀出正確嘅假名讀音。'],
  reverse: ['日本語で言うと？', '睇意思，揀日文。'],
  hear: ['聞こえた意味は？', '聽完選出意思。'],
  listen: ['聞いて答えよう', '先睇問題，再聽內容。'],
  gap: ['空欄に入るのは？', '揀最適合填入空格嘅講法。'],
  context: ['文に合うことばは？', '睇埋前後文，揀最自然嘅用字。'],
  star: ['★ に入るのは？', '將四個選項排列成一句，再揀 ★ 位置嗰截。'],
  read: ['読んで答えよう', '留意問緊邊個、時間同條件。'],
  spell: ['かなで書こう', '聽完打假名，或者撳下面嘅字。'],
  order: ['ご注文は？', '聽完擺上托盤，要兩個就撳兩次。撳托盤可以拎走。'],
  tiles: ['文を組み立てよう', '聽示範，按原句次序砌返。'],
  talk: ['何と答える？', '聽對方講，自己試答，然後睇示範。'],
  recite: ['声に出してみよう', '根據意思，試用日文講成句。'],
  card: ['意味と読み方は？', '自己試讀，諗吓點解，再揭卡。'],
  mine: ['日本語で言える？', '根據課堂提示，試吓講返日文。'],
  mineWrite: ['読み方を書こう', '睇提示，打返個詞嘅假名。'],
  clue: ['証言を聞こう', '聽返之前漏咗嘅線索。'],
  verb: ['動詞を変身させよう', '跟指示改寫動詞，填入完整嘅變化形。'],
}
function useHint(exam = false) {
  const { profile: p, update } = useApp()
  return [
    !exam && !!p.school.work?.hint,
    () => {
      if (!exam) update(revealHint(p))
    },
  ]
}
export function AnswerList({ step, chosen, onPick, locked = false, disabled = false, exam = false }) {
  const { mode } = step,
    q = question(step)
  const compact = ['word', 'reverse', 'hear', 'yomi', 'gap', 'context', 'star'].includes(mode)
  const japanese = !['word', 'hear'].includes(mode)
  const short = compact && q.choices.every((t) => Array.from(plain(t)).length <= 10)
  return (
    <div className={'testChoices ' + (short ? 'short' : '')}>
      {q.choices.map((o, i) => {
        const picked = i === chosen
        const state = locked
          ? q.correct === i
            ? 'winner'
            : picked
              ? 'missed'
              : ''
          : picked
            ? 'picked'
            : ''
        return (
          <button
            key={i}
            className={'testChoice ' + state}
            aria-pressed={picked}
            disabled={disabled || locked}
            onClick={() => onPick(i)}
          >
            <i>{state === 'winner' ? <Check size={16} /> : state === 'missed' ? <X size={16} /> : i + 1}</i>
            {japanese ? (
              <JP text={o} ruby={exam || mode === 'yomi' ? false : undefined} mini />
            ) : (
              <span lang="zh-HK">{o}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
function Rule({ step, exam }) {
  const { profile: p } = useApp()
  const [title, sub] = instructions[step.mode]
  return (
    <div className="qRule">
      <h2>{title}</h2>
      {!exam && p.prefs.zh && <p lang="zh-HK">{sub}</p>}
    </div>
  )
}
function Listen({ c, heard, exam = false }) {
  const { sound } = useApp()
  const playing = sound.active.startsWith(c.key)
  return (
    <div className={'listenBox ' + (playing ? 'onAir' : '')}>
      <div className="soundWave" aria-hidden="true">
        {[10, 16, 23, 34, 21, 16, 29, 39, 27, 14, 24, 33, 19, 10, 21, 13, 8].map((v, i) => (
          <i key={i} style={{ height: v + 'px', animationDelay: i * 0.071 + 's' }} />
        ))}
      </div>
      <div className="row wrap soundButtons">
        {exam ? (
          <Sound line={c} label="音声を聞く" primary heard={heard} />
        ) : (
          <Voices line={c} primary label="聞いてみる" heard={heard} />
        )}
      </div>
    </div>
  )
}
export function ChoiceQuestion({ step, chosen, onPick, locked = false, exam = false }) {
  const q = question(step),
    { mode } = step,
    c = q.c
  const audio = ['hear', 'listen', 'clue'].includes(mode)
  const [heard, mark] = useState(false)
  const [transcript, set] = useHint(exam)
  const ruby = exam ? false : undefined
  const { profile: p } = useApp()
  return (
    <>
      <div className={'qBody q' + mode}>
        <Rule step={step} exam={exam} />
        {['word', 'yomi'].includes(mode) && (
          <div className="qBig">
            <JP text={c.jp} ruby={!exam && mode !== 'yomi' && p.prefs.ruby} />
            {mode === 'word' && !exam && <Sound line={c} iconOnly />}
          </div>
        )}
        {mode === 'yomi' && (
          <div className="readingContext">
            <JP text={c.example.jp} ruby={false} mini />
          </div>
        )}
        {mode === 'reverse' && (
          <div className="qBig">
            <span lang="zh-HK">{c.zh}</span>
          </div>
        )}
        {mode === 'line' && (
          <>
            <Line line={c.prompt} small />
            <Cue c={c} />
          </>
        )}
        {mode === 'context' && <div className="qText">{q.ask}</div>}
        {mode === 'star' && (
          <div className="qText blankStar">
            {q.before}
            {q.chunks.map((_, i) => (
              <span key={i} aria-label={i + 1 + '番目' + (q.pos === i ? ' 星' : '')}>
                {q.pos === i ? '★' : '　'}
              </span>
            ))}
            {q.after}
          </div>
        )}
        {mode === 'gap' && (
          <div className="gapPrompt">
            <div className="qAsk">
              <b>A</b>
              <JP text={c.prompt.jp} ruby={ruby} />
              {!exam && <Sound line={c.prompt} iconOnly />}
            </div>
            <div className="qReply">
              <b>B</b>
              <JP text={c.ask} ruby={ruby} />
            </div>
          </div>
        )}
        {mode === 'read' && (
          <div className="passage">
            <JP text={c.jp} ruby={ruby} mini />
          </div>
        )}
        {['read', 'listen', 'clue'].includes(mode) && (
          <div className="qText">
            <JP text={c.ask} ruby={ruby} />
          </div>
        )}
        {audio && <Listen c={c} heard={() => mark(true)} exam={exam} />}
      </div>
      <AnswerList
        step={step}
        chosen={chosen}
        locked={locked}
        disabled={!exam && audio && !heard && !transcript}
        exam={exam}
        onPick={(i) => onPick(i, !transcript && i === q.correct)}
      />
      {!exam && audio && !locked && (
        <div className="qHint">
          {transcript ? (
            <>
              <JP text={c.jp} mini />
              <small lang="zh-HK">已睇字幕，今題會留低再聽。</small>
            </>
          ) : (
            <button className="sPlain" onClick={() => set(true)}>
              <CircleHelp size={16} />
              音が出ない？ 字幕で練習
            </button>
          )}
        </div>
      )}
    </>
  )
}

function SelfQuestion({ step, grade, locked }) {
  const { profile: p } = useApp()
  const { c } = question(step, p.school.notes)
  const [show, reveal] = useState(false)
  const open = show || locked
  const mode = step.mode
  const back = useRef(null)
  useEffect(() => {
    if (show && back.current?.getBoundingClientRect().bottom > window.innerHeight - 90)
      back.current.scrollIntoView({ block: 'nearest' })
  }, [show])
  return (
    <>
      <div className={'qBody selfPrompt q' + mode}>
        <Rule step={step} />
        {mode === 'talk' ? (
          <div className="talkLead">
            <Line line={c.prompt} />
            {c.arc && <Cue c={c} />}
          </div>
        ) : mode === 'card' ? (
          <div className="qBig">
            <JP text={c.jp} ruby={false} />
          </div>
        ) : (
          <div className="qBig recallText" lang="zh-HK">
            {mode === 'mine' ? c.zh : c.example.zh}
          </div>
        )}
        {speaking.includes(mode) && <Recorder phase={open} />}
        {!open && (
          <button className="outline flipMe" onClick={() => reveal(true)}>
            {speaking.includes(mode) ? (
              <>
                <Mic size={16} />
                答えたらお手本を見る
              </>
            ) : (
              <>
                <RotateCcw size={17} />
                カードをめくる
              </>
            )}
          </button>
        )}
      </div>
      {open && (
        <div className="cardAnswer" ref={back}>
          {mode === 'mine' ? (
            <>
              <b>{c.jp}</b>
              <small>{c.kana}</small>
            </>
          ) : mode === 'card' ? (
            <>
              <Line line={c} />
              <Line line={c.example} small />
            </>
          ) : mode === 'talk' ? (
            <>
              <Line line={c} />
              <div className="sTip">
                <b>{c.pattern}</b>
                <Gloss>{c.note}</Gloss>
              </div>
            </>
          ) : (
            <Line line={c.example} />
          )}
          {!locked && (
            <>
              <p lang="zh-HK" className="sHint">
                {speaking.includes(mode)
                  ? '自己對照意思同讀音，講法唔使一模一樣。'
                  : '自己記得先揀「覚えた」。'}
              </p>
              <div className="selfMark">
                <button className="outline" onClick={() => grade(false)}>
                  <RotateCcw size={17} />
                  もう一度
                </button>
                <button className="primary" onClick={() => grade(true)}>
                  <Check size={18} />
                  {speaking.includes(mode) ? '言えた' : '覚えた'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}
function Order({ step, grade, locked }) {
  const { c, menu } = question(step)
  const [tray, set] = useState([])
  const [heard, hear] = useState(false)
  const [open, show] = useHint()
  return (
    <>
      <div className="qBody orderBody">
        <Rule step={step} />
        <Listen c={c} heard={() => hear(true)} />
        <div className="counterTray" aria-label="トレー">
          {tray.length ? (
            tray.map((n, i) => (
              <button
                key={i}
                disabled={locked}
                aria-label={plain(sweets[n].jp) + 'を戻す'}
                onClick={() => set(tray.filter((_, j) => i !== j))}
              >
                <Treat n={n} size={50} />
                <X size={14} />
              </button>
            ))
          ) : (
            <span>ここにのせよう</span>
          )}
        </div>
        <div className={'menuGrid ' + (menu.length === 6 ? 'menuSix' : 'menuFour')}>
          {menu.map((n) => (
            <button
              key={n}
              disabled={locked || tray.length === 4}
              onClick={() => set([...tray, n])}
              aria-label={plain(sweets[n].jp)}
            >
              <Treat n={n} size={61} />
              <JP text={sweets[n].jp} mini />
            </button>
          ))}
        </div>
        {!locked && (
          <div className="row wrap spread">
            <button className="sPlain" disabled={!tray.length} onClick={() => set([])}>
              <RotateCcw size={16} />
              リセット
            </button>
            <button
              className="primary serveTray"
              disabled={!tray.length || (!heard && !open)}
              onClick={() => grade(!open && served(c, tray))}
            >
              お渡しする <Check size={17} />
            </button>
          </div>
        )}
      </div>
      {!locked && (
        <div className="qHint">
          {open ? (
            <>
              <JP text={c.jp} mini />
              <small lang="zh-HK">已睇字幕，今題會留低再聽。</small>
            </>
          ) : (
            <button className="sPlain" onClick={() => show(true)}>
              <CircleHelp size={16} /> 音が出ない？ 字幕で練習
            </button>
          )}
        </div>
      )}
    </>
  )
}
function Puzzle({ step, grade, locked }) {
  const { c, order } = question(step)
  const [assembled, put] = useState([])
  return (
    <>
      <div className="qBody">
        <Rule step={step} />
        <div className="puzzlePrompt">
          <JP text={c.prompt.jp} mini />
          <Gloss>{c.prompt.zh}</Gloss>
        </div>
        <Voices primary line={c} label="お手本を聞く" />
        <div className="tileZone" aria-label="組み立てた文">
          {!assembled.length ? (
            <span>ここに文を作ろう</span>
          ) : (
            assembled.map((i) => (
              <button disabled={locked} key={i} onClick={() => put(assembled.filter((n) => n !== i))}>
                <JP text={c.chunks[i]} mini />
              </button>
            ))
          )}
        </div>
        <div className="tilePile">
          {order.map((i) => (
            <button
              disabled={locked || assembled.includes(i)}
              key={i}
              onClick={() => put([...assembled, i])}
            >
              <JP text={c.chunks[i]} mini />
            </button>
          ))}
        </div>
      </div>
      {!locked && (
        <div className="puzzleActions">
          <button className="outline" disabled={!assembled.length} onClick={() => put([])}>
            <RotateCcw size={16} />
            リセット
          </button>
          <button
            className="primary"
            disabled={order.length !== assembled.length}
            onClick={() => grade(ordered(c, assembled))}
          >
            答え合わせ
          </button>
        </div>
      )}
    </>
  )
}
function Dictation({ step, grade, locked }) {
  const { profile: p } = useApp()
  const { c } = question(step, p.school.notes)
  const mine = step.mode === 'mineWrite'
  const verb = step.mode === 'verb'
  const written = mine || verb
  const reading = mine ? noteReading(c) : c.reading
  const [heard, hear] = useState(false)
  const [input, set] = useState('')
  const [pool] = useState(() =>
    sample([...new Set([...reading, ...sample([...'すいとうたらんよあっし'], 4)])]),
  )
  const [noSound, help] = useHint()
  function submit(e) {
    e.preventDefault()
    if (input.trim() && !locked && (written || heard || noSound))
      grade(
        !noSound &&
          (verb ? verbSolved(c, norm(input)) : mine ? reading === norm(input) : typedCorrect(c, input)),
      )
  }
  return (
    <form onSubmit={submit}>
      <div className="qBody">
        <Rule step={step} />
        {verb ? (
          <div className="verbTask">
            <div className="verbShift">
              <JP text={c.word} />
              <ArrowRight size={17} />
              <span>{c.form}</span>
            </div>
            <JP text={c.before + '＿＿' + c.after} mini />
          </div>
        ) : mine ? (
          <div className="noteClue">
            {norm(c.jp) !== reading && <b>{c.jp}</b>}
            <span lang="zh-HK">{c.zh}</span>
          </div>
        ) : (
          <Listen c={c} heard={() => hear(true)} />
        )}
        {noSound && (
          <div className="sHint">
            {written ? <b>{reading}</b> : <JP text={c.jp} ruby />}
            <small lang="zh-HK"> ・ 已睇答案，今題會重溫。</small>
          </div>
        )}
        <div className="row">
          <input
            className="spellInput"
            aria-label={verb ? '変化形' : mine ? '読み方' : '聞こえたことば'}
            lang="ja"
            placeholder={verb ? 'かな・漢字で入力' : 'かなで入力'}
            inputMode="text"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            disabled={locked}
            value={input}
            onChange={(e) => set(e.target.value)}
          />
          <button
            type="button"
            aria-label="一文字消す"
            className="round"
            disabled={locked || !input}
            onClick={() => set(input.slice(0, -1))}
          >
            <Undo2 size={19} />
          </button>
        </div>
        <div className="kanaPool">
          {pool.map((k) => (
            <button
              key={k}
              type="button"
              disabled={locked || input.length >= 40}
              onClick={() => set(input + k)}
            >
              {k}
            </button>
          ))}
        </div>
        {!locked && (
          <div className="row spread wrap">
            <button type="button" onClick={help} className="sPlain">
              {verb ? '答えを見る' : '読み方を見る'}
            </button>
            <button
              disabled={!input.trim() || (!written && !heard && !noSound)}
              className="primary"
              type="submit"
            >
              答え合わせ
            </button>
          </div>
        )}
      </div>
    </form>
  )
}
export function Explanation({ step }) {
  const { profile: p } = useApp()
  if (step.mode === 'mineWrite') {
    const { c } = question(step, p.school.notes)
    return (
      <div className="noteClue">
        <b>{c.jp}</b>
        <span>{c.kana || noteReading(c)}</span>
        <small lang="zh-HK">{c.zh}</small>
      </div>
    )
  }
  const c = cards[step.id]
  if (step.mode === 'clue')
    return (
      <>
        <div className="correctLine">
          <b>正解</b> {question(step).answer}
        </div>
        <Line line={c} small>
          <Keep c={c} />
        </Line>
        <Gloss>{c.note}</Gloss>
      </>
    )
  if (step.mode === 'verb') return <VerbModel c={c} />
  if (step.mode === 'order')
    return (
      <>
        <div className="receipt">
          {c.tray.map((n, i) => (
            <div key={i}>
              <Treat n={n} size={55} />
              <JP text={sweets[n].jp} mini />
            </div>
          ))}
        </div>
        <Line line={c}>
          <Keep c={c} />
        </Line>
      </>
    )
  if (step.mode === 'context') {
    const q = question(step)
    const [a, b] = q.ask.split('＿＿')
    return (
      <>
        <div className="solvedSyntax">
          {a}
          <mark>{q.answer}</mark>
          {b}
        </div>
        <Gloss>{q.note}</Gloss>
        <Line line={c}>
          <Keep c={c} />
        </Line>
        <Line line={c.example} small />
      </>
    )
  }
  if (step.mode === 'star') {
    const q = question(step)
    return (
      <>
        <div className="solvedSyntax">
          {q.before}
          {q.chunks.map((part, i) =>
            q.pos === i ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>,
          )}
          {q.after}
        </div>
        <Line line={c}>
          <Keep c={c} />
        </Line>
        <div className="sTip">
          <b>{c.pattern}</b>
          <Gloss>{c.note}</Gloss>
        </div>
      </>
    )
  }
  if (c.example)
    return (
      <>
        <Line line={c}>
          <Keep c={c} />
        </Line>
        <Line line={c.example} small />
      </>
    )
  if (c.pattern)
    return (
      <>
        <Line line={c}>
          <Keep c={c} />
        </Line>
        <div className="sTip">
          <b>{c.pattern}</b>
          <Gloss>{c.note}</Gloss>
        </div>
      </>
    )
  return (
    <>
      <div className="correctLine">
        <b>正解</b> <JP text={c.options[0]} mini />
      </div>
      <Gloss>{c.note}</Gloss>
      {step.mode === 'listen' ? (
        <Line line={c} small>
          <Keep c={c} />
        </Line>
      ) : (
        <div className="row spread">
          <Voices line={c} label="本文を聞く" />
          <Keep c={c} />
        </div>
      )}
    </>
  )
}
function Verdict({ step, correct, last, self, next }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const h = el.getBoundingClientRect().top
    if (h > window.innerHeight - 270 || h < 0) el.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])
  return (
    <section ref={ref} className={'qVerdict ' + (correct ? 'wasRight' : 'wasWrong')} aria-live="polite">
      <h3>
        {correct ? (
          <>
            <CheckCircle2 size={21} />
            {self ? '自己評価 ・ できた！' : '正解！'}
          </>
        ) : (
          <>
            <RotateCcw size={20} />
            今日もう一度練習
          </>
        )}
      </h3>
      {!self && <Explanation step={step} />}
      <button className="primary nextStudy" onClick={next}>
        {last ? '結果を見る' : '次の問題へ'} <ArrowRight size={18} />
      </button>
    </section>
  )
}
function Round({ w }) {
  const { profile: p, day, update, sound } = useApp()
  if (w.kind === 'theater')
    return <Take w={w}>{(choose) => <AnswerList step={atStep(w)} onPick={choose} />}</Take>
  const step = atStep(w),
    locked = w.checked !== null,
    self = selfGrade.includes(step.mode)
  const boss = w.kind === 'boss'
  const scores = locked ? [...w.scores, w.checked] : w.scores
  const lives = 3 - scores.filter((x) => !x).length
  const end = scores.length === w.steps.length || (boss && lives <= 0)
  function grade(ok, picked) {
    if (!locked) {
      sound.stop()
      update(respond(p, ok, day, picked))
    }
  }
  function next() {
    sound.stop()
    update(advance(p, day))
    window.scrollTo(0, 0)
  }
  const streak = combo(scores)
  const stage = boss ? byUnit[w.id].number / 2 - 1 : 0
  const c = cards[step.id]
  return (
    <>
      <div className="roundMeter">
        <progress max={w.steps.length} value={scores.length} />
        <b>
          {w.scores.length + 1} / {w.steps.length}
        </b>
      </div>
      {boss && (
        <div className={'battleHeader ' + (locked ? (w.checked ? 'enemyHit' : 'playerHit') : '')}>
          <div className="duelist">
            <Art face n={p.school.wear} />
            <span className="lives" aria-label={'ライフ ' + lives}>
              {[1, 2, 3].map((n) => (
                <Heart key={n} size={17} fill={lives >= n ? 'currentColor' : 'none'} />
              ))}
            </span>
          </div>
          <b>VS</b>
          <div className="duelist">
            <Art face n={bossIcon[stage]} />
            <small>{guardian[stage]}</small>
          </div>
        </div>
      )}
      <div className="row spread qRow">
        <div className="row smallGap">
          <span className="skillPill">
            {c?.level} {modes[step.mode]}
          </span>
          {streak > 1 && (
            <span className="chain">
              <Flame size={16} fill="currentColor" />
              {streak}連続
            </span>
          )}
        </div>
        {c && (
          <div className="row smallGap">
            <Speed compact />
            {!['hear', 'spell', 'listen', 'order', 'clue'].includes(step.mode) && <Keep c={c} />}
          </div>
        )}
      </div>
      {self ? (
        <SelfQuestion step={step} grade={grade} locked={locked} />
      ) : step.mode === 'tiles' ? (
        <Puzzle step={step} grade={grade} locked={locked} />
      ) : ['spell', 'mineWrite', 'verb'].includes(step.mode) ? (
        <Dictation step={step} grade={grade} locked={locked} />
      ) : step.mode === 'order' ? (
        <Order step={step} grade={grade} locked={locked} />
      ) : (
        <ChoiceQuestion step={step} chosen={w.picked} onPick={(i, ok) => grade(ok, i)} locked={locked} />
      )}
      {locked && <Verdict step={step} correct={w.checked} last={end} self={self} next={next} />}
    </>
  )
}
function destination(w) {
  if (w.kind === 'theater') return 'theater'
  if (w.kind === 'focus') return 'jlpt'
  if (w.kind === 'dojo') return 'dojo'
  if (w.kind === 'duel') return 'duel/' + w.id + '/' + w.challenge
  if (w.kind === 'cafe') return 'cafe'
  return series.includes(w.kind)
    ? 'lesson/' + w.id
    : arcade.includes(w.kind)
      ? 'games'
      : w.kind === 'today'
        ? 'home'
        : ['review', 'wrong', 'favorite'].includes(w.kind)
          ? 'memory'
          : w.kind === 'notes'
            ? 'notes'
            : 'learn/drills'
}
function Summary({ w }) {
  const { profile: p, go, train } = useApp()
  const ok = w.scores.filter(Boolean).length
  const bad = w.steps.filter((_, i) => w.scores[i] === false)
  const { stars, points, record } = w.result
  const kind = w.kind,
    game = arcade.includes(kind),
    unit = series.includes(kind),
    boss = kind === 'boss'
  const belt = kind === 'dojo' ? cards[w.steps[0].id].belt : null
  const nextBelt = belt !== null && stars ? belts[w.id].find((b) => !beltEarned(p, w.id, b.index)) : null
  const nextUnit = boss && stars && units.find((u) => u.level === byUnit[w.id].level && !cleared(p, u.id))
  const next = unit && series.find((k) => !p.school.stars[w.id + '.' + k])
  const gate = unit && pair(w.id)[1]
  const ready = unit && bossOpen(p, gate.id) && !p.school.stars[gate.id + '.boss']
  const more = unit && pair(w.id).find((u) => !cleared(p, u.id))
  function replay() {
    if (kind === 'duel') train(kind, w.id, w.challenge)
    else if (belt !== null) train(kind, w.id, String(belt))
    else if (unit || game || ['today', 'usage', 'syntax', 'focus'].includes(kind)) train(kind, w.id)
    else train(kind, w.id, w.steps)
  }
  return (
    <>
      <div className="sPanel studyResult">
        {stars > 0 && <Cheer />}
        <Art n={stars ? (stars === 3 ? 15 : 7) : p.school.wear} face={!stars} />
        <small>
          {activities[kind]} {record ? ' ・ 自己ベスト！' : ''}
        </small>
        <h1>
          {!stars
            ? boss
              ? 'もう一度、挑戦！'
              : 'おさらいしよう'
            : boss
              ? '門番を突破！'
              : stars === 3
                ? 'パーフェクト！'
                : 'おつかれさま！'}
        </h1>
        <Stars n={stars} />
        {belt !== null && (
          <div className="myBelt">
            {stars ? (
              <>
                <Belt n={belt} earned /> 合格！
              </>
            ) : (
              <span lang="zh-HK">再試一次，答啱 4 題就過關。</span>
            )}
          </div>
        )}
        <div className="resultGrid">
          <div>
            <b>
              {ok} / {w.scores.length}
            </b>
            <small>達成 ・ 自評込み</small>
          </div>
          <div>
            <b>{bestCombo(w.scores)}</b>
            <small>最大コンボ</small>
          </div>
          {game && (
            <div>
              <b>{points}</b>
              <small>スコア</small>
            </div>
          )}
        </div>
        <Prize xp={w.earned} coins={w.coins} />
        {Number.isInteger(w.result.sweet) && <NewSweet n={w.result.sweet} />}
        {kind === 'duel' && <ShareChallenge grade={w.id} date={w.challenge} />}
        <p className="sHint" lang="zh-HK">
          {boss && !stars
            ? '三粒心用晒喇。先練返錯題，下次再挑戰。'
            : bad.length
              ? bad.length + ' 題已放入今日重溫。答啱後先會排去下一次。'
              : '記得嘅項目會隔日再練。已經領過嘅分數唔會重複派。'}
        </p>
        <div className="resultBtns">
          {bad.length > 0 && (
            <button className="primary" onClick={() => train('wrong', p.school.grade, bad)}>
              <RotateCcw size={17} /> ミスをやり直す ・ {bad.length}
            </button>
          )}
          {nextBelt ? (
            <button className="primary" onClick={() => train('dojo', w.id, String(nextBelt.index))}>
              次へ ・ {nextBelt.name} <ArrowRight size={17} />
            </button>
          ) : nextUnit ? (
            <button className="primary" onClick={() => go('lesson/' + nextUnit.id)}>
              次の課へ ・ {nextUnit.name} <ArrowRight size={17} />
            </button>
          ) : unit && ready ? (
            <button className="primary" onClick={() => train('boss', gate.id)}>
              門番バトルに挑戦 <ArrowRight size={18} />
            </button>
          ) : unit && next && next !== kind ? (
            <button className="primary" onClick={() => train(next, w.id)}>
              次へ ・ {activities[next]} <ArrowRight size={17} />
            </button>
          ) : unit && more && more.id !== w.id ? (
            <button className="primary" onClick={() => go('lesson/' + more.id)}>
              次の課へ <ArrowRight size={17} />
            </button>
          ) : (
            <button className={bad.length ? 'outline' : 'primary'} onClick={() => go(destination(w))}>
              {unit
                ? 'レッスン'
                : ['duel', 'cafe', 'dojo', 'notes'].includes(kind)
                  ? activities[kind]
                  : game
                    ? 'ゲーム横丁'
                    : kind === 'focus'
                      ? 'JLPT 練習室'
                      : kind === 'today'
                        ? 'ホーム'
                        : '練習メニュー'}
              へ <ArrowRight size={17} />
            </button>
          )}
          <button className="sPlain" onClick={replay}>
            もう一度遊ぶ
          </button>
        </div>
      </div>
      {bad.length > 0 && (
        <div className="schoolStack missedList">
          <h2>復習ポイント</h2>
          {bad.map((t, i) => (
            <LinkBox
              key={i}
              title={modes[t.mode]}
              sub={
                isNoteMode(t.mode)
                  ? p.school.notes.find((n) => n.id === t.id)?.jp
                  : cards[t.id].text ||
                    cards[t.id].pattern ||
                    byUnit[cards[t.id].unit]?.name ||
                    'おやつ屋さん'
              }
              onClick={() => train('wrong', p.school.grade, [t])}
            />
          ))}
        </div>
      )}
      {['duel', 'cafe'].includes(kind) && <SweetLink />}
      {game && (
        <LinkBox
          className="tripReview"
          title="コレクション"
          sub={p.school.coins + ' コイン・着せ替え'}
          art={p.school.wear}
          face
          onClick={() => go('collection')}
        />
      )}
    </>
  )
}
export function Session() {
  const { profile: p } = useApp(),
    w = p.school.work
  return (
    <SchoolPage className={'studyMid practice ' + (w.kind === 'karuta' ? 'karuta' : '')}>
      <div className="row spread workHeading">
        <Return to={destination(w)}>{w.result ? '戻る' : '保存して戻る'}</Return>
        <b>{activities[w.kind]}</b>
      </div>
      {w.result ? (
        w.kind === 'theater' ? (
          <Finale w={w} />
        ) : (
          <Summary w={w} />
        )
      ) : (
        <Round key={w.scores.length} w={w} />
      )}
    </SchoolPage>
  )
}
