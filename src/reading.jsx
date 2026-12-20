import React from 'react'
import { ArrowRight, BookOpen, ChevronRight, FileText, Lightbulb, RotateCcw, TextSearch } from 'lucide-react'
import { Art, JP, Help, Play, useStudy } from './ui'
import { lessons, turns } from './course'
import { readingDeck, usageDeck, track } from './field'
import { readingRound, usageRound } from './study'

export function ReadingShortcut({ lesson }) {
  const { p, today, start } = useStudy()
  const files = track('n1')
  const terms = files.flatMap((l) => l.turns)
  const modes = [
    {
      id: 'read',
      name: '文書読解',
      Icon: FileText,
      deck: lesson ? [lesson] : readingDeck(p, today),
      make: readingRound,
      stats: (lesson ? [lesson] : files).map((l) => p.readings?.[l.number]),
    },
    {
      id: 'usage',
      name: '語彙・文法',
      Icon: TextSearch,
      deck: lesson ? lesson.turns : usageDeck(p, today),
      make: usageRound,
      stats: (lesson ? lesson.turns : terms).map((t) => p.usage?.[t.id]),
    },
  ]
  return (
    <section className="panel readingShortcut">
      <div className="row">
        <h3>
          <BookOpen size={18} /> {lesson ? 'この話の練習' : 'ミニ練習'}
        </h3>
        <a className="link" href="#library/N1">
          フレーズ帳 <ArrowRight size={16} />
        </a>
      </div>
      <div className="miniOptions">
        {modes.map(({ id, name, Icon, deck, make, stats }) => {
          const active =
            p.record?.kind === id &&
            (!lesson || p.record.steps.every((step) => lesson.turns.some((t) => t.id === step.id)))
          const due = stats.filter((m) => m?.due <= today).length
          return (
            <button
              key={id}
              className={'writtenOption ' + id}
              onClick={() => start(active ? p.record : make(deck))}
            >
              <Icon size={19} />
              <b>{name}</b>
              <span>
                {active
                  ? '続きから'
                  : lesson
                    ? deck.length + '問'
                    : due
                      ? '復習 ' + due + '件'
                      : deck.length + '問'}
              </span>
              <small>
                初回正解 {stats.filter((m) => m?.solved).length} / {stats.length}
              </small>
              <ChevronRight size={17} />
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function ReadingCard({ l, doc, r, act }) {
  return (
    <article className="readingCard">
      <h3>
        <FileText size={19} />
        {doc.header}
      </h3>
      <p>{doc.body}</p>
      {!doc.sentence && (
        <details className="readingData" open={r.kind === 'read' && [70, 71, 72, 77].includes(l.number)}>
          <summary>資料 ・ {l.document[0]}</summary>
          {l.document.slice(1).map((line) => (
            <div key={line}>{line}</div>
          ))}
          <Help text={l.documentZh} />
        </details>
      )}
      {!r.hard &&
        r.selected == null &&
        (r.assist ? (
          <p className="readingZh" lang="zh-HK">
            {doc.zh}
          </p>
        ) : (
          <button className="assistLink" onClick={() => act('assist')}>
            <Lightbulb size={15} />
            中文ヒント（復習扱い）
          </button>
        ))}
    </article>
  )
}

export function UsageModel({ doc }) {
  return (
    <div className="usageModel">
      <div className="fieldAudio">
        <Play t={doc} part="g" label="例文を聞く" />
        <Play t={doc} part="g" slow label="0.75×" />
      </div>
      <JP text={doc.sentence} />
    </div>
  )
}

export function ReadingReview({ l, doc = l.reading }) {
  return (
    <details className="readingReview">
      <summary>
        <BookOpen size={17} /> {doc.header}
      </summary>
      <p>{doc.body}</p>
      <h4>{doc.question}</h4>
      <strong>正解 ・ {doc.choices[0]}</strong>
      {doc.sentence && <UsageModel doc={doc} />}
      <p>{doc.why[0]}</p>
      <Help text={doc.zh} />
    </details>
  )
}

export function ReadingResults({ result }) {
  const { p, today, start } = useStudy()
  const { round: r, awards, xp } = result
  const usage = r.kind === 'usage'
  const items = r.steps.map((s) => {
    const t = turns.find((t) => t.id === s.id)
    return usage ? t : lessons[t.number - 1]
  })
  const misses = items.filter((item, i) => !r.answers[i])
  function next() {
    const retry = misses.length > 0
    start(
      usage
        ? usageRound(retry ? misses : usageDeck(p, today, items))
        : readingRound(retry ? misses : readingDeck(p, today, items)),
    )
  }
  return (
    <main className="practice report world-n1">
      <section className="panel gradeCard readingResults">
        <div className="gradeHead">
          <Art id={awards[0]?.[0] || (usage ? 'star' : 'pin-reading')} />
          <div>
            <small>
              N1 ・ {usage ? '語彙・文法' : '文書読解'}　+{xp} XP
            </small>
            <h1>
              初回正解 {items.length - misses.length} / {items.length}
            </h1>
          </div>
        </div>
        <p>
          {misses.length
            ? 'ヒントを開いた問題や、一度で正解できなかった問題を復習しましょう。'
            : usage
              ? '全問正解！例文も声に出してみましょう。'
              : '全問正解！根拠となる一文も確認してみましょう。'}
        </p>
        {items.map((item, i) => (
          <div key={item.id || item.number}>
            <small>
              {r.answers[i] ? '正解' : '要復習'} ・ {lessons[item.number - 1].title}
            </small>
            <ReadingReview l={lessons[item.number - 1]} doc={usage ? item.usage : item.reading} />
          </div>
        ))}
        {awards.map(([id, title]) => (
          <div key={id} className="earnedPin">
            <Art id={id} />
            <div>
              <small>バッジ獲得！</small>
              <b>{title}</b>
            </div>
          </div>
        ))}
        <div className="gradeActions">
          <button className="primary" onClick={next}>
            <RotateCcw size={17} />
            {misses.length ? 'もう一度挑戦' : usage ? '次の5問へ' : '次の3問へ'}
          </button>
          <a href="#cases/n1" className="secondary">
            N1編に戻る <ArrowRight size={17} />
          </a>
        </div>
      </section>
    </main>
  )
}
