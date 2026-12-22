import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Headphones,
  Languages,
  Lightbulb,
  MessageCircle,
  Mic,
  Puzzle,
  RefreshCcw,
  RotateCcw,
  Shapes,
  TextCursorInput,
  X,
} from 'lucide-react'
import { Bilingual, Help, JP, Play, Romaji, Save, SpeedButton, stopSound, useStudy, useSupport } from './ui'
import { caseAction } from './field'
import Recorder from './recorder'
import { AskAi, SpeakCheck } from 'virtual:hiyori-coach'

const modes = {
  match: ['ことば合わせ', '將日文同意思配對', Shapes],
  listen: ['聞き取り', '聽對方講咩', Headphones],
  reply: ['返事を選ぶ', '揀最啱嘅回應', MessageCircle],
  blank: ['穴埋め', '揀啱嘅字填入去', TextCursorInput],
  order: ['言葉を並べる', '將句子排返好', Puzzle],
  speak: ['話してみる', '開口講一次', Mic],
}
const clip = (t, part) => (t.sound ? { t, part } : { id: t.id + part })

export function WordCard({ lesson, index }) {
  const [ja, zh, emoji] = lesson.words[index]
  return (
    <div className="wordCard">
      <span className="wordEmoji" aria-hidden="true">
        {emoji}
      </span>
      <b>
        <JP text={ja} />
      </b>
      <span lang="zh-HK">{zh}</span>
      <Play
        {...(lesson.sound ? { t: lesson, part: 'w' + index } : { id: lesson.number + '-w' + index })}
        className="round"
      />
    </div>
  )
}

function Match({ l, r, step, act, next }) {
  const [word, pickWord] = useState(null)
  const [meaning, pickMeaning] = useState(null)
  const [wrong, flash] = useState(null)
  // Words keep the lesson order. Meanings use the shuffled order saved with the round.
  const matched = r.input || []
  const done = r.selected != null
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  function attempt(a, b) {
    pickWord(null)
    pickMeaning(null)
    act('pair', [a, b])
    if (a !== b) {
      flash([a, b])
      clearTimeout(timer.current)
      timer.current = setTimeout(() => flash(null), 700)
    }
  }
  const state = (i, side) =>
    matched.includes(i) ? 'matched' : wrong?.[side] === i ? 'wrong' : (side ? meaning : word) === i ? 'chosen' : ''
  return (
    <>
      <p className="intent">
        <Bilingual ja="同じ意味のカードを順にタップしましょう。" zh="順序撳意思一樣嘅兩張卡。" />
      </p>
      <div className="matchGrid">
        <div>
          {l.words.map(([ja, , emoji], i) => (
            <button
              key={i}
              className={state(i, 0)}
              disabled={matched.includes(i) || done}
              aria-pressed={word === i}
              onClick={() => (meaning === null ? pickWord(i) : attempt(i, meaning))}
            >
              <span aria-hidden="true">{emoji}</span>
              <JP text={ja} />
            </button>
          ))}
        </div>
        <div lang="zh-HK">
          {step.order.map((i) => (
            <button
              key={i}
              className={state(i, 1)}
              disabled={matched.includes(i) || done}
              aria-pressed={meaning === i}
              onClick={() => (word === null ? pickMeaning(i) : attempt(word, i))}
            >
              {l.words[i][1]}
            </button>
          ))}
        </div>
      </div>
      {done && (
        <Verdict ok title="全部そろいました！" zh="全部配對好喇！" r={r} next={next}>
          <div className="wordRow">
            {l.words.map((_, i) => (
              <WordCard key={i} lesson={l} index={i} />
            ))}
          </div>
        </Verdict>
      )}
    </>
  )
}

function Verdict({ ok, title, zh, r, act, next, children }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])
  return (
    <section className={'coreVerdict ' + (ok ? 'success' : 'again')} ref={ref}>
      <h3 role="status">
        {ok ? <Check size={21} /> : <RefreshCcw size={19} />}
        <span>
          <Bilingual ja={title} zh={zh} />
        </span>
      </h3>
      {children}
      {ok ? (
        <button className="primary" onClick={() => next(true)}>
          <Bilingual
            ja={r.at === r.steps.length - 1 ? '結果を見る' : '次へ'}
            zh={r.at === r.steps.length - 1 ? '睇結果' : '下一題'}
          />
          <ArrowRight size={19} />
        </button>
      ) : (
        <button className="secondary" onClick={() => act('retry')}>
          <RefreshCcw size={17} />
          <Bilingual ja="もう一度" zh="再試" />
        </button>
      )}
    </section>
  )
}

function Model({ t, note = true }) {
  return (
    <div className="modelLine">
      <div className="row">
        <b>
          <Bilingual ja="お手本" zh="示範" />
        </b>
        <div className="fieldAudio">
          <Play {...clip(t, 'a')} label="聞く" />
          <Play {...clip(t, 'a')} slow />
        </div>
      </div>
      <JP text={t.reply} />
      <Romaji id={t.id + 'a'} />
      {note && t.tip && (
        <p className="explain">
          <Lightbulb size={17} />
          <JP text={t.tip} />
        </p>
      )}
      <Help text={[t.zh, note && t.note]} />
      <AskAi sentence={t.reply} />
    </div>
  )
}

function Prompt({ t, hidden, bare, children }) {
  return (
    <div className="corePrompt">
      <div className="fieldAudio">
        <Play {...clip(t, 'q')} label={hidden ? '会話を聞く' : 'もう一度聞く'} large={hidden} />
        <Play {...clip(t, 'q')} slow />
        {children}
      </div>
      {!hidden && (
        <div className="promptText">
          <small>{t.role}</small>
          <div>
            <JP text={t.prompt} />
          </div>
          <Romaji id={t.id + 'q'} />
          {!bare && <Help text={t.meaning} />}
        </div>
      )}
    </div>
  )
}

function Options({ t, r, step, act, list, chinese, listening }) {
  return (
    <div className="coreOptions">
      {step.order.map((i, k) => {
        const selected = r.selected === i
        const missed = r.misses?.includes(i)
        return (
          <button
            key={i}
            className={selected ? (i === 0 ? 'correct' : 'incorrect') : missed ? 'previous' : ''}
            disabled={r.selected != null || missed}
            onClick={() => act('choose', i)}
          >
            <i>{selected ? i === 0 ? <Check size={18} /> : <X size={17} /> : 'ABC'[k]}</i>
            <span>
              <JP text={list[i]} kana={t.level !== 'N2' && !!t.core} />
              {chinese && (!listening || t.choicesZh) && (
                <small lang="zh-HK">{listening ? t.choicesZh[i] : [t.zh, ...t.alternativesZh][i]}</small>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Listen(props) {
  const { t, r, act, next } = props
  const support = useSupport()
  const [subtitles, show] = useState(false)
  const open = subtitles || r.selected != null || r.misses?.length > 0
  return (
    <>
      {/* Its Chinese is one of the choices, so it waits for the answer. */}
      <Prompt t={t} hidden={!open} bare={r.selected == null}>
        {!open && (
          <button className="transcript" onClick={() => show(true)}>
            <Eye size={17} />
            字幕
          </button>
        )}
      </Prompt>
      <h3>
        <Bilingual ja="話の内容と合うのはどれですか？" zh="邊句啱對方講嘅內容？" />
      </h3>
      <Options {...props} list={t.choices} chinese={support} listening />
      {r.selected != null && (
        <Verdict
          ok={r.selected === 0}
          title={r.selected === 0 ? '聞き取れました！' : 'もう一度聞いてみよう'}
          zh={r.selected === 0 ? '聽得啱！' : '唔緊要，再聽一次'}
          {...{ r, act, next }}
        />
      )}
    </>
  )
}

function Reply(props) {
  const { t, r, act, next } = props
  const [chinese, show] = useState(false)
  const ok = r.selected === 0
  return (
    <>
      <Prompt t={t} />
      <h3 className="intent">
        <JP text={t.intent} />
        {t.intentZh && <Help text={t.intentZh} />}
      </h3>
      <Options {...props} list={[t.reply, ...t.alternatives]} chinese={chinese || r.selected != null} />
      {r.selected == null && (
        <button className="hint" aria-expanded={chinese} onClick={() => show(!chinese)}>
          {chinese ? <EyeOff size={17} /> : <Languages size={17} />}
          {chinese ? '選択肢の中文を隠す' : '選択肢の中文を見る'}
        </button>
      )}
      {r.selected != null && (
        <Verdict
          ok={ok}
          title={ok ? '伝わりました！' : 'この場面には合いません'}
          zh={ok ? '答得好！' : '呢個情況唔係咁講'}
          {...{ r, act, next }}
        >
          {ok ? (
            <Model t={t} />
          ) : (
            <p className="explain" lang="zh-HK">
              <Lightbulb size={17} />
              {t.why[r.selected - 1]}
            </p>
          )}
        </Verdict>
      )}
    </>
  )
}

function Blank({ t, r, step, act, next }) {
  const b = t.blank
  const ok = r.selected === 0
  const [before, after] = b.text.split('＿')
  return (
    <>
      <p className="blankZh" lang="zh-HK">
        {b.zh}
      </p>
      <p className={'blankLine ' + (r.selected == null ? '' : ok ? 'correct' : 'incorrect')}>
        <JP text={before} />
        <span className="gap">{r.selected == null ? '　？　' : <JP text={b.options[r.selected]} />}</span>
        <JP text={after} />
      </p>
      <div className="blankOptions">
        {step.order.map((i) => (
          <button
            key={i}
            className={r.selected === i ? (ok ? 'correct' : 'incorrect') : r.misses?.includes(i) ? 'previous' : ''}
            disabled={r.selected != null || r.misses?.includes(i)}
            onClick={() => act('choose', i)}
          >
            <JP text={b.options[i]} />
          </button>
        ))}
      </div>
      {r.selected != null && (
        <Verdict
          ok={ok}
          title={ok ? '正解です！' : 'もう一度考えてみよう'}
          zh={ok ? '啱喇！' : '諗多一次'}
          {...{ r, act, next }}
        >
          {ok && (
            <>
              <div className="fieldAudio">
                <Play {...clip(t, 'b')} label="文を聞く" />
                <Play {...clip(t, 'b')} slow />
              </div>
              <p className="explain" lang="zh-HK">
                <Lightbulb size={17} />
                {b.why}
              </p>
              <AskAi sentence={b.text.replace('＿', b.options[0])} />
            </>
          )}
        </Verdict>
      )}
    </>
  )
}

function Build({ t, r, step, act, next }) {
  const input = r.input || []
  const locked = r.selected != null
  return (
    <>
      <p className="blankZh" lang="zh-HK">
        {t.zh}
      </p>
      <div className="fieldAudio">
        <Play {...clip(t, 'a')} label="音声ヒント" />
        <Play {...clip(t, 'a')} slow />
      </div>
      <div className="assembled" aria-label="組み立てた文">
        {!input.length && (
          <small>
            <Bilingual ja="お手本と同じ順番でタップ" zh="聽錄音，跟同一個次序撳" />
          </small>
        )}
        {input.map((i) => (
          <button key={i} disabled={locked} onClick={() => act('remove', i)}>
            <JP text={t.chunks[i]} />
            <X size={14} />
          </button>
        ))}
      </div>
      <div className="tiles">
        {step.order.map((i) => (
          <button
            key={i}
            className={input.includes(i) ? 'used' : ''}
            disabled={input.includes(i) || locked}
            onClick={() => act('add', i)}
          >
            <JP text={t.chunks[i]} />
          </button>
        ))}
      </div>
      {!locked && (
        <div className="row buildTools">
          <button disabled={!input.length} onClick={() => act('clear')}>
            <RotateCcw size={16} />
            リセット
          </button>
          <button
            className="primary"
            disabled={input.length !== step.order.length}
            onClick={() => act('check')}
          >
            確認する <Check size={17} />
          </button>
        </div>
      )}
      {!locked &&
        (r.assist ? (
          <Model t={t} note={false} />
        ) : (
          <button className="assistLink" onClick={() => act('assist')}>
            <Lightbulb size={15} />
            お手本を見る（復習扱い）
          </button>
        ))}
      {locked && (
        <Verdict
          ok={r.selected === 0}
          title={r.selected === 0 ? '文が完成しました！' : 'お手本の順番とは違います'}
          zh={
            r.selected !== 0
              ? '日文次序有彈性，意思未必錯。聽一次示範，跟返佢排。'
              : input.every((x, i) => x === i)
                ? '砌好喇！'
                : '啱！同示範次序唔同，但係一樣自然。'
          }
          {...{ r, act, next }}
        >
          {r.selected === 0 && <Model t={t} />}
        </Verdict>
      )}
    </>
  )
}

function Say({ t, next }) {
  return (
    <>
      <Prompt t={t} />
      <h3 className="intent">
        <JP text={t.intent} />
        {t.intentZh && <Help text={t.intentZh} />}
      </h3>
      <Model t={t} />
      <SpeakCheck target={t.reply} fallback={<Recorder />} />
      <small>
        <Bilingual ja="まねして言えたら「言えた」を選びましょう。" zh="跟住講，講到就撳「言えた」。" />
      </small>
      <div className="selfChoice">
        <button className="secondary" onClick={() => next(false)}>
          <RotateCcw size={17} />
          要復習
        </button>
        <button className="primary" onClick={() => next(true)}>
          <Check size={20} />
          言えた
        </button>
      </div>
    </>
  )
}

const screens = { match: Match, listen: Listen, reply: Reply, blank: Blank, order: Build, speak: Say }

// Works from a round and callbacks, so a lesson written by AI can use the same
// screens without ever entering the saved record.
export function CoreStage({ l, t, r, act, next, onExit, own = false }) {
  const step = r.steps[r.at]
  const [name, zh, Icon] = modes[step.mode]
  const Screen = screens[step.mode]
  return (
    <main className="practice corePractice">
      <div className="practiceTop">
        <button className="iconBtn" aria-label={own ? '終了する' : '保存して戻る'} onClick={onExit}>
          <X />
        </button>
        <div className="track">
          <div style={{ width: (100 * (r.at + 1)) / r.steps.length + '%' }} />
        </div>
        <b>
          {r.at + 1} / {r.steps.length}
        </b>
        <SpeedButton />
      </div>
      <section className="panel exercise coreExercise" key={r.at} data-mode={step.mode}>
        <div className="row">
          <div className="mode">
            <Icon size={18} />
            <Bilingual ja={name} zh={zh} />
            <span className={'level ' + l.level}>{l.level}</span>
          </div>
          {!own && <Save t={t} />}
        </div>
        <p className="coreTitle">
          <span aria-hidden="true">{l.icon}</span> {l.title}
        </p>
        {r.kind === 'lesson' && (
          <details className="coreRecap">
            <summary>
              <BookOpen size={16} /> 文型 ・ {l.point.form.replace(/\([^)]+\)/g, '')}
            </summary>
            <p lang="zh-HK">{l.point.zh}</p>
          </details>
        )}
        <Screen {...{ l, t, r, step, act, next }} />
      </section>
    </main>
  )
}

export function CorePlay({ l, t, next, onExit }) {
  const { p, update } = useStudy()
  const act = (action, value) => {
    stopSound()
    update({ ...p, record: caseAction(p.record, action, value) })
  }
  return <CoreStage {...{ l, t, next, onExit, act }} r={p.record} />
}
