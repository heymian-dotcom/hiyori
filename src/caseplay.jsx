import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  Headphones,
  Lightbulb,
  Mic,
  NotebookText,
  RefreshCcw,
  RotateCcw,
  MessageCircle,
  Puzzle,
  X,
  Zap,
} from 'lucide-react'
import { Art, Bilingual, JP, Help, Modal, Play, Save, SpeedButton, useStudy, useSupport, stopSound } from './ui'
import { people } from './cases'
import { series as arcs, caseAction, caseLink, caseNumber, fileProgress, track, routeNext } from './field'
import { CaseStars, DocumentCard } from './world'
import { startRound, readingRound } from './study'
import { ReadingCard, ReadingReview, UsageModel } from './reading'
import Recorder from './recorder'
import { SkillReview } from './review'
import { AskAi, SpeakCheck } from 'virtual:hiyori-coach'

const modes = {
  listen: ['聞き取り', Headphones, '聽對方講咩'],
  reply: ['返事を選ぶ', MessageCircle, '揀回應'],
  speak: ['話してみる', Mic, '開口講'],
  read: ['文書読解', FileText, '閱讀文件'],
  usage: ['語彙・文法', BookOpen, '詞彙文法'],
  order: ['言葉を並べる', Puzzle, '排返好句子'],
}

function PartnerCard({ t, l, step, r, act }) {
  const [show, set] = useState(false)
  const hide = step.mode === 'listen' || (r.hard && step.mode === 'speak')
  const visible = !hide || show || r.selected != null || r.misses?.length
  const actor = people[t.speaker]
  return (
    <>
      <div className="fieldSpeaker">
        <Art id={l.location} className="caseView" />
        <div className="speakerName">
          <b>{actor.name}</b>
          <span>{actor.role}</span>
        </div>
        <Art id={t.speaker} className="actorBust" />
      </div>
      <div className="fieldSpeech">
        <div className="fieldAudio">
          <Play t={t} part="q" label={step.mode === 'listen' ? '会話を聞く' : 'もう一度聞く'} />
          <Play t={t} part="q" slow />
          {hide && !r.hard && !r.misses?.length && r.selected == null && (
            <button
              className="transcript"
              aria-expanded={show}
              onClick={() => {
                if (!show && !r.assist) act('assist')
                set(!show)
              }}
            >
              {show ? <EyeOff size={17} /> : <Eye size={17} />}字幕
            </button>
          )}
        </div>
        {visible ? (
          <div className="promptText">
            <JP text={t.prompt} />
            <Help text={t.meaning} />
          </div>
        ) : (
          r.hard && <small>実戦 · 字幕なしで聞いてください。</small>
        )}
      </div>
    </>
  )
}

function Model({ t, tip = false }) {
  return (
    <div className="modelLine">
      <div className="row">
        <b>返事のお手本</b>
        <div className="fieldAudio">
          <Play t={t} label="聞く" />
          <Play t={t} slow />
        </div>
      </div>
      <div>
        <JP text={t.reply} />
      </div>
      {tip && (
        <p className="explain">
          <Lightbulb size={18} />
          {t.tip}
        </p>
      )}
      <Help text={[t.zh, tip ? t.note : null]} />
      <AskAi sentence={t.reply} />
    </div>
  )
}

function SayIt({ t, next, hard }) {
  const [show, set] = useState(false)
  const response = useRef(null)
  useEffect(() => {
    if (show) response.current?.scrollIntoView({ block: 'nearest' })
  }, [show])
  return (
    <div className="sayIt">
      <p className="intent">
        <Bilingual ja={<JP text={t.intent} kana={false} />} zh={t.intentZh} />
      </p>
      <SpeakCheck target={t.reply} hidden={hard || !show} fallback={<Recorder />} />
      {!hard && !show ? (
        <button className="secondary revealModel" onClick={() => set(true)}>
          <BookOpen size={19} />
          お手本と比べる
        </button>
      ) : (
        <>
          {!hard && <Model t={t} />}
          <small>自己評価 · 自分の言葉で伝えられましたか？</small>
          <div className="selfChoice" ref={response}>
            <button className="secondary" onClick={() => next(false)}>
              <RotateCcw size={17} />
              要復習
            </button>
            <button className="primary" onClick={() => next(true)}>
              <Check size={21} />
              言えた
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Rebuild({ t, r, step, act }) {
  const input = r.input || []
  const locked = r.selected != null
  return (
    <div className="rebuild">
      <strong>お手本と同じ順番で、返事を作ろう。</strong>
      <p className="intent">
        <Bilingual ja={<JP text={t.intent} kana={false} />} zh={t.intentZh} />
      </p>
      <div className="assembled" aria-label="組み立てた返事">
        {!input.length && <small>下の言葉を順にタップ</small>}
        {input.map((i) => (
          <button key={i} disabled={locked} onClick={() => act('remove', i)}>
            <JP text={t.chunks[i]} kana={false} />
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
            <JP text={t.chunks[i]} kana={false} />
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
          <Model t={t} />
        ) : (
          <button className="assistLink" onClick={() => act('assist')}>
            <Lightbulb size={15} />
            お手本を見る（復習扱い）
          </button>
        ))}
    </div>
  )
}

function ChoiceGrid({ t, mode, r, step, act, doc }) {
  const listening = mode === 'listen'
  const choices = doc ? doc.choices : listening ? t.choices : [t.reply, ...t.alternatives]
  const support = useSupport()
  const [chinese, show] = useState(false)
  const choicesZh = doc ? null : listening ? t.choicesZh : [t.zh, ...(t.alternativesZh || [])]
  const translated = choicesZh?.[2] && !r.hard && (chinese || (support && listening))
  return (
    <>
      <h3 className="intent">
        {doc ? (
          doc.question
        ) : listening ? (
          <Bilingual ja="相手の話に合うものは？" zh="邊句啱對方講嘅內容？" />
        ) : (
          <Bilingual ja={<JP text={t.intent} kana={false} />} zh={t.intentZh} />
        )}
      </h3>
      <div className="fieldChoices">
        {step.order.map((i, j) => {
          const selected = r.selected === i
          const missed = r.misses?.includes(i)
          return (
            <button
              key={i}
              className={selected ? (i === 0 ? 'correct' : 'incorrect') : missed ? 'previous' : ''}
              disabled={r.selected != null || missed}
              onClick={() => act('choose', i)}
            >
              <span>{selected ? i === 0 ? <Check size={19} /> : <X size={18} /> : 'ABCD'[j]}</span>
              {translated ? (
                <div>
                  <JP text={choices[i]} kana={false} />
                  <small className="choiceZh" lang="zh-HK">
                    {choicesZh[i]}
                  </small>
                </div>
              ) : (
                <JP text={choices[i]} kana={false} />
              )}
            </button>
          )
        })}
      </div>
      {!doc && !r.hard && choicesZh?.[2] && !(support && listening) && r.selected == null && (
        <button className="hint" aria-expanded={chinese} onClick={() => show(!chinese)}>
          {chinese ? <EyeOff size={17} /> : <Eye size={17} />}
          {chinese ? '選択肢の中文を隠す' : '選択肢の中文を見る'}
        </button>
      )}
    </>
  )
}

function Consequence({ t, r, mode, act, next, doc, playReaction }) {
  const ok = r.selected === 0
  const ref = useRef(null)
  const listening = mode === 'listen'
  const response = mode === 'reply'
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [])
  return (
    <section className={'consequence ' + (ok ? 'success' : 'again')} ref={ref}>
      <div role="status">
        <h3>
          {ok ? <CircleCheck size={21} /> : <RefreshCcw size={19} />}
          {mode === 'usage'
            ? ok
              ? '正解です！'
              : '使い分けに注目しよう'
            : doc
              ? ok
                ? '読み取れました！'
                : '根拠に注目しよう'
              : ok
                ? r.misses?.length
                  ? '言い直せました！'
                  : listening
                    ? '聞き取れました！'
                    : response
                      ? '伝わりました！'
                      : '完成！'
                : response
                  ? '相手の反応を聞こう'
                  : listening
                    ? 'もう一度聞いてみよう'
                    : 'お手本の順番とは違います'}
        </h3>
        {doc && (
          <>
            {ok && doc.sentence && <UsageModel doc={doc} />}
            <p className="explain">
              <Lightbulb size={17} />
              {doc.why[r.selected]}
            </p>
            {ok && <Help text={doc.zh} />}
          </>
        )}
        {listening && (
          <>
            <div className="resultSpeech">
              <Play part="q" t={t} slow />
              <div>
                <JP text={t.prompt} />
              </div>
            </div>
            {ok && (
              <p className="explain">
                <Lightbulb size={17} />
                {t.choices[0]}
              </p>
            )}
            {ok && !r.hard && t.level === 'N1' && (
              <details className="listeningTip">
                <summary>聞き取りのポイント</summary>
                <p>{t.tip}</p>
                <Help text={t.note} />
              </details>
            )}
            <Help text={t.meaning} />
          </>
        )}
        {response && (
          <>
            <div className="npcAnswer">
              <Art id={t.speaker} />
              <div>
                <div className="row">
                  <small>{t.role}</small>
                  <Play
                    t={t}
                    part={ok ? 'r' : r.selected === 1 ? 'w' : 'x'}
                    label="反応を聞く"
                    playOnMount={playReaction}
                  />
                </div>
                <JP text={ok ? t.reaction : t.feedback[r.selected - 1]} />
                <Help text={ok ? t.reactionZh : [t.feedbackZh?.[r.selected - 1], !r.hard && t.note]} />
              </div>
            </div>
            {ok && <Model t={t} tip />}
          </>
        )}
        {mode === 'order' &&
          (ok ? (
            <>
              {!r.input.every((x, i) => x === i) && <p>この順番も自然です。お手本はこちらです。</p>}
              <Model t={t} tip />
            </>
          ) : (
            <p>言葉を並べ直しましょう。お手本で順番を確認することもできます。</p>
          ))}
      </div>
      {ok ? (
        <button className="primary continueField" onClick={() => next(true)}>
          {r.at === r.steps.length - 1
            ? '結果を見る'
            : r.kind === 'read'
              ? '次の文書へ'
              : r.kind === 'usage'
                ? '次の問題へ'
                : modes[r.steps[r.at + 1].mode][0] + 'へ'}
          <ArrowRight size={20} />
        </button>
      ) : (
        <button className="secondary retryChoice" onClick={() => act('retry')}>
          <RefreshCcw size={17} />
          {response ? '言い直す' : 'もう一度'}
        </button>
      )}
    </section>
  )
}

export function CasePlay({ l, t, step, next, onExit }) {
  const { p, update } = useStudy()
  const r = p.record
  const [doc, setDoc] = useState(false)
  // Only the tap on an incorrect reply triggers audio. Restoring a saved choice stays silent.
  const [reaction, setReaction] = useState(null)
  const [name, Icon, nameZh] = modes[step.mode]
  const reading = step.mode === 'usage' ? t.usage : step.mode === 'read' ? l.reading : null
  const act = (action, val) => {
    if (action !== 'assist' || step.mode !== 'listen') stopSound()
    const record = caseAction(r, action, val)
    setReaction(r.hard && step.mode === 'reply' && action === 'choose' && val > 0 ? record : null)
    update({ ...p, record })
    if (action === 'retry') window.scrollTo(0, 0)
  }
  return (
    <main className={'practice fieldPractice world-' + l.arc}>
      <div className="practiceTop">
        <button className="iconBtn" aria-label="保存して戻る" onClick={onExit}>
          <X />
        </button>
        <div className="track">
          <div style={{ width: (r.at / r.steps.length) * 100 + '%' }} />
        </div>
        <b>
          {r.at + 1} / {r.steps.length}
        </b>
        <SpeedButton />
        <button
          className="docButton"
          onClick={() => {
            stopSound()
            setDoc(true)
          }}
        >
          <FileText size={17} />
          資料
        </button>
      </div>
      <div className="fieldLocation">
        <span>
          {arcs[l.arc].badge} · 第{caseNumber(l)}話
        </span>
        <b>{l.title}</b>
        {r.hard && (
          <span>
            <Zap size={14} />
            実戦
          </span>
        )}
      </div>
      <section className="caseGame panel" key={r.at}>
        {!reading && <PartnerCard t={t} l={l} step={step} r={r} act={act} />}
        <div className="fieldBody">
          <div className="row fieldTask">
            <b>
              <Icon size={19} />
              <Bilingual ja={name} zh={nameZh} />
            </b>
            <small>
              {!r.lesson && !reading
                ? '要復習'
                : reading
                  ? '資料も確認できます'
                  : step.mode === 'order'
                    ? '仕上げ'
                    : '会話 ' + (Math.floor(r.at / 3) + 1) + ' / 3'}
            </small>
            {!reading && <Save t={t} />}
          </div>
          {r.assist && step.mode === 'listen' && (
            <small>字幕を見たので、聞き取りは今日の復習に残ります。</small>
          )}
          {reading && <ReadingCard l={l} doc={reading} r={r} act={act} />}
          {step.mode === 'speak' ? (
            <SayIt t={t} next={next} hard={r.hard} />
          ) : step.mode === 'order' ? (
            <Rebuild {...{ t, step, r, act }} />
          ) : (
            <ChoiceGrid {...{ t, step, r, act }} mode={step.mode} doc={reading} />
          )}
          {r.selected != null && (
            <Consequence
              {...{ t, r, act, next }}
              mode={step.mode}
              doc={reading}
              playReaction={reaction === r}
            />
          )}
        </div>
      </section>
      {doc && (
        <Modal title={l.title} close={() => setDoc(false)}>
          <DocumentCard l={l} />
          {!reading && (
            <div className="docPerson">
              <Art id={t.speaker} />
              <div>
                <b>{t.role}</b>
                <p>{people[t.speaker].habit}</p>
              </div>
            </div>
          )}
          <button className="secondary closeDoc" onClick={() => setDoc(false)}>
            {reading ? '問題に戻る' : '会話に戻る'}
          </button>
        </Modal>
      )}
    </main>
  )
}

export function CaseResults({ l, result }) {
  const { p, start } = useStudy()
  const { awards, reward, round: r, xp } = result
  const a = arcs[l.arc]
  const missed = l.turns.filter((t) =>
    r.steps.some((s, i) => s.mode !== 'read' && s.id === t.id && !r.answers[i]),
  )
  const readMiss = r.steps.some((s, i) => s.mode === 'read' && !r.answers[i])
  const items = track(l.arc)
  const more = fileProgress(p, l.arc) < items.length
  const next = items.slice(caseNumber(l)).find((o) => !p.done.includes(o.number)) || routeNext(p, l.arc)
  const chapter = reward.completed
  const nextArc = l.arc === 'port' ? 'visit' : l.arc === 'visit' ? 'press' : 'n1'
  return (
    <main className={'practice report world-' + l.arc}>
      <section className="panel gradeCard">
        <div className="gradeHead">
          <Art id={chapter ? 'pin-' + l.arc : reward.gold ? 'medal' : l.turns.at(-1).speaker} />
          <div>
            <small>
              {a.badge} · 第{caseNumber(l)}話
            </small>
            <h1>{chapter ? a.badge + ' 完走！' : reward.gold ? '実戦で金メダル！' : 'クリア！'}</h1>
            <CaseStars n={reward.stars} size={33} />
          </div>
        </div>
        <div className="tally">
          <div>
            初回正解
            <b>
              {reward.choices} / {reward.total}
            </b>
          </div>
          <div>
            言えた<b>{reward.spoken} / 3</b>
          </div>
          <div>
            獲得 XP<b>+{xp}</b>
          </div>
        </div>
        <p className="breakdown">
          {[
            'クリア +30',
            reward.starXP && '新しい星 +' + reward.starXP,
            reward.gold && '金メダル +10',
            reward.daily && '日替わり +15',
            chapter && '全話達成 +20',
          ]
            .filter(Boolean)
            .join(' ・ ')}
        </p>
        <div className="newEntry">
          <h3>
            <NotebookText size={19} />
            {l.stamp[0]}
          </h3>
          <p>{l.stamp[1]}</p>
          {l.reading && <ReadingReview l={l} />}
          {chapter && <p>{a.closing}</p>}
          <a href="#cases/notes" className="link">
            監査手帳を見る <ChevronRight size={16} />
          </a>
        </div>
        {awards.map(([id, title]) => (
          <div key={title} className="earnedPin">
            <Art id={id} />
            <div>
              <small>バッジ獲得！</small>
              <b>{title}</b>
            </div>
          </div>
        ))}
        <div className="gradeActions">
          <a
            href={more ? '#' + caseLink(next) : l.reading ? '#cases/notes' : '#cases/' + nextArc}
            className="primary"
          >
            {more ? '次へ · ' + next.title : l.reading ? 'N1の記録とバッジを見る' : arcs[nextArc].name + 'へ'}
            <ChevronRight size={18} />
          </a>
          {readMiss && (
            <button className="secondary" onClick={() => start(readingRound([l]))}>
              <FileText size={17} />
              文書を読み直す
            </button>
          )}
          <SkillReview items={l.turns} />
          {missed.length > 0 && (
            <button className="secondary" onClick={() => start(startRound('flash', missed))}>
              <RotateCcw size={17} />
              苦手な会話を復習 · {missed.length} 件
            </button>
          )}
          <button className="secondary" onClick={() => start(startRound('lesson', l.turns, l.number, true))}>
            <Zap size={17} />
            {r.hard ? '実戦に再挑戦' : '実戦でこの話に挑戦'}
          </button>
          <a href="#cases/phone" className="secondary">
            電話で話してみる <ArrowRight size={17} />
          </a>
          <Play sequence={l.turns} withReactions label="会話を通して聞く" />
          <a href={'#cases/' + l.arc} className="link">
            <ClipboardList size={17} />
            {a.badge}に戻る
          </a>
        </div>
        <p className="selfNote">
          発話は自己評価です。聞き取り・返事・{l.reading ? '読解・' : ''}
          並べ替えの初回正解数とは別に記録します。
        </p>
      </section>
    </main>
  )
}
