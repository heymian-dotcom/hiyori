import { Planner } from './planner'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  History,
  ListChecks,
  RotateCcw,
  Send,
  Target,
  Timer,
  X,
} from 'lucide-react'
import { Dialog, two, useApp } from '../ui'
import { today } from '../game'
import { examNames, examMinutes, form, examModes, groupOf } from './questions'
import { examChange, examStats, startExam, submitExam, timedOut } from './exams'
import { Art, Cheer, Grade, LevelRow, LinkBox, Prize, Return, SchoolPage, Topline } from './common'
import { ChoiceQuestion, Explanation } from './practice'

const label = (t) => t.grade + ' ・ ' + examNames[t.type]
const amount = (type) => form[type].reduce((sum, n) => sum + n, 0)
const subjectIcons = { moji: 1, bun: 3, read: 14, listen: 4 }
export function duration(s) {
  return two(Math.floor(Math.max(0, s) / 60)) + ':' + two(Math.floor(Math.max(0, s)) % 60)
}
const rate = ({ ok, total }) => Math.round((ok * 100) / total)
function ExamLog({ reports }) {
  const { go } = useApp()
  const [more, show] = useState(false)
  return (
    <>
      <div className="sTitle">
        <h2>
          <History />
          受験のきろく
        </h2>
        <small>最新 15 回</small>
      </div>
      {!reports.length ? (
        <div className="sPanel examBlank" lang="zh-HK">
          交卷後可以返嚟睇每題解說，或者集中重做錯題。
        </div>
      ) : (
        <div className="schoolStack examLog">
          {reports.slice(0, more ? 15 : 4).map((r) => {
            const stats = examStats(r)
            return (
              <LinkBox
                key={r.start}
                title={label(r)}
                icon={
                  <span className="scoreRing" style={{ '--score': rate(stats) + '%' }}>
                    <b>{rate(stats)}%</b>
                  </span>
                }
                sub={today(new Date(r.finish)) + ' ・ ' + stats.ok + ' / ' + stats.total + ' 問'}
                onClick={() => go('score/' + r.start)}
              />
            )
          })}
          {reports.length > 4 && (
            <button className="sPlain" onClick={() => show(!more)}>
              {more ? '折りたたむ' : '履歴をすべて見る'}
            </button>
          )}
        </div>
      )}
    </>
  )
}
export function ExamHub() {
  const { profile: p, update, go } = useApp()
  const s = p.school,
    t = s.test
  const [timed, set] = useState(true)
  const previous = s.history.filter((h) => h.grade === s.grade && ['quick', 'mock'].includes(h.type))
  function start(type) {
    if (!t) update(startExam(p, s.grade, type, Date.now(), timed))
    go('exam')
  }
  const info = (type) => amount(type) + ' 問 ・ ' + (timed ? examMinutes[type] + ' 分' : '時間制限なし')
  return (
    <SchoolPage className="studyMid examHub">
      <Topline title="JLPT 練習室" icon={5} sub="全日文出題，交卷後逐題睇解說。">
        <Grade />
      </Topline>
      {t && (
        <div className="sPanel activeExam">
          <div className="row spread">
            <b>{label(t)}</b>
            <b>
              {t.answers.filter((n) => n !== null).length} / {t.steps.length} 問
            </b>
          </div>
          <p className="sHint" lang="zh-HK">
            {t.end ? '倒數會繼續，時間到按已選答案計分。' : '已經保存，交卷後可以開新一份。'}
          </p>
          <button className="primary" onClick={() => go('exam')}>
            {timedOut(t, Date.now()) ? '結果を見る' : 'テストに戻る'} <ArrowRight size={18} />
          </button>
        </div>
      )}
      <LevelRow />
      <div className="row spread examMode">
        <b>
          <Timer size={18} /> 時間制限
        </b>
        <div className="timeChooser">
          {[true, false].map((b) => (
            <button key={String(b)} aria-pressed={b === timed} onClick={() => set(b)}>
              {b ? 'あり' : 'なし'}
            </button>
          ))}
        </div>
      </div>
      <div className="examSet">
        {['quick', 'mock'].map((type, i) => (
          <button
            className={'sPanel startPaper ' + type}
            key={type}
            disabled={!!t}
            onClick={() => start(type)}
          >
            <Art n={i ? 15 : 5} />
            <small>
              {s.grade} ・ {i ? 'じっくり' : 'さくっと'}
            </small>
            <b>{examNames[type]}</b>
            <span>{info(type)}</span>
            <em>
              スタート <ArrowRight size={16} />
            </em>
          </button>
        ))}
      </div>
      <div className="sTitle">
        <h2>
          <Target />
          分野別テスト
        </h2>
        <span>{s.grade}</span>
      </div>
      <div className="grid2 subjectGrid">
        {examModes.map((k) => (
          <LinkBox
            key={k}
            art={subjectIcons[k]}
            title={examNames[k]}
            sub={info(k)}
            className={'subject ' + k}
            disabled={!!t}
            onClick={() => start(k)}
          />
        ))}
      </div>
      <p className="sHint examFoot" lang="zh-HK">
        原創短卷，聽解可以重播。分數係今份卷嘅答啱比例，唔等於 JLPT 官方換算分或合格預測。
      </p>
      <Planner />
      {previous.length >= 2 && <ProgressTrend reports={previous} />}
      <ExamLog reports={s.history} />
    </SchoolPage>
  )
}
function ProgressTrend({ reports }) {
  const { go } = useApp()
  const latest = reports.slice(0, 6).reverse()
  return (
    <>
      <div className="sTitle">
        <h2>{reports[0].grade} ・ 模試の推移</h2>
        <span>正答率</span>
      </div>
      <div className="sPanel trendGraph">
        {latest.map((t) => {
          const v = rate(examStats(t))
          return (
            <button key={t.start} onClick={() => go('score/' + t.start)}>
              <b>{v}%</b>
              <i style={{ height: 4 + v * 0.72 + 'px' }} />
              <span>{today(new Date(t.finish)).slice(5).replace('-', '/')}</span>
              <small>{t.steps.length} 問</small>
            </button>
          )
        })}
      </div>
    </>
  )
}
function ExamClock({ end }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!end) return
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [end])
  const s = Math.ceil((end - now) / 1000)
  return (
    <div role="timer" className={'examClock ' + (end && s <= 60 ? 'runningOut' : '')}>
      <Clock size={16} />
      {end ? duration(s) : '制限なし'}
    </div>
  )
}
function Sheet({ t, close, jump, submit }) {
  const blank = t.answers.filter((a) => a === null).length,
    n = t.flags.filter(Boolean).length
  return (
    <Dialog close={close} title="解答用紙">
      <div className="row spread">
        <span>
          未回答 {blank} 問 ・ 保留 {n} 問
        </span>
        <ExamClock end={t.end} />
      </div>
      <div className="sheetMap">
        {t.steps.map((q, i) => (
          <button
            key={q.id}
            className={(t.answers[i] !== null ? 'filled ' : '') + (i === t.at ? 'here' : '')}
            aria-label={
              '第 ' +
              (i + 1) +
              ' 問 ' +
              (t.answers[i] === null ? '未回答' : '回答済み') +
              (t.flags[i] ? ' 保留' : '')
            }
            onClick={() => jump(i)}
          >
            {i + 1}
            {t.flags[i] && <Flag size={14} fill="currentColor" />}
          </button>
        ))}
      </div>
      <p className="sHint" lang="zh-HK">
        綠色已答，旗仔係你想再睇嘅題目。撳題號可以改答案。{blank ? '留空嘅 ' + blank + ' 題會當失分。' : ''}
        交卷後唔可以再改。
      </p>
      <button className="primary turnIn" onClick={submit}>
        <Send size={17} />
        提出して採点
      </button>
      <button className="sPlain" onClick={close}>
        問題に戻る
      </button>
    </Dialog>
  )
}
export function Exam({ t }) {
  const { profile: p, update, go, sound } = useApp()
  const [sheet, open] = useState(false)
  const current = t.at,
    total = t.steps.length,
    step = t.steps[current],
    last = current + 1 === total
  const answered = t.answers.filter((x) => x !== null).length
  const closing = useRef(false)
  function change(action, v) {
    if (timedOut(t, Date.now())) return finish()
    if (action === 'go') {
      sound.stop()
      open(false)
      window.scrollTo(0, 0)
    }
    update(examChange(p, action, v, Date.now()))
  }
  function finish() {
    if (closing.current) return
    closing.current = true
    update(submitExam(p, Date.now()))
    go('score/' + t.start)
  }
  function showSheet() {
    sound.stop()
    open(true)
  }
  // The saved deadline is absolute. Returning from sleep or another page cannot extend the test.
  useEffect(() => {
    if (!t.end) return
    const check = () => {
      if (timedOut(t, Date.now())) finish()
    }
    check()
    const timer = setInterval(check, 300)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [p])
  return (
    <SchoolPage className="studyMid examPage">
      <div className="row spread">
        <Return to="jlpt">保存して戻る</Return>
        <b>{label(t)}</b>
      </div>
      <div className="examTop">
        <div className="row spread">
          <b>
            {examNames[groupOf(step.mode)]} ・ {current + 1}/{total}
          </b>
          <ExamClock end={t.end} />
        </div>
        <progress value={answered} max={total} />
        <div className="row spread">
          <button className="sPlain answerPaper" onClick={showSheet}>
            <ListChecks size={18} />
            解答用紙 ・ {answered}/{total}
          </button>
          <button className="flagQ" aria-pressed={t.flags[current]} onClick={() => change('flag')}>
            <Flag size={16} fill={t.flags[current] ? 'currentColor' : 'none'} />
            {t.flags[current] ? '保留中' : 'あとで見る'}
          </button>
        </div>
      </div>
      <ChoiceQuestion
        key={current}
        exam
        step={step}
        chosen={t.answers[current]}
        onPick={(i) => change('choose', i)}
      />
      <div className="paperPager">
        <button
          className="outline pageBack"
          disabled={current === 0}
          onClick={() => change('go', current - 1)}
        >
          <ChevronLeft size={17} />
          前へ
        </button>
        <button
          className="primary pageNext"
          onClick={() => (last ? showSheet() : change('go', current + 1))}
        >
          {last ? '提出前の確認' : '次へ'} <ChevronRight size={17} />
        </button>
      </div>
      <p className="sHint" lang="zh-HK">
        {t.end ? '離開呢頁都會繼續倒數。' : '可以保存，下次繼續。'}交卷前隨時可以改答案。
      </p>
      {sheet && <Sheet t={t} jump={(i) => change('go', i)} close={() => open(false)} submit={finish} />}
    </SchoolPage>
  )
}
function ReviewPaper({ report, stats }) {
  const { sound } = useApp()
  const all = report.steps.map((_, i) => i)
  const misses = all.filter((i) => !stats.correct[i])
  const [filter, set] = useState(misses.length ? 'missed' : 'all')
  const [at, jump] = useState(misses[0] ?? 0)
  const anchor = useRef(null)
  const subset = filter === 'missed' ? misses : filter === 'flag' ? all.filter((i) => report.flags[i]) : all
  const n = subset.indexOf(at)
  const step = report.steps[at]
  function show(i) {
    if (i === undefined) return
    sound.stop()
    jump(i)
    anchor.current.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="paperReview" ref={anchor}>
      <div className="sTitle">
        <h2>
          <ListChecks />
          解答と解説
        </h2>
        <b>
          {n + 1} / {subset.length}
        </b>
      </div>
      <div className="studyTabs">
        {[
          ['all', '全部', all],
          ['missed', 'ミス・未回答', misses],
          ['flag', '保留', all.filter((i) => report.flags[i])],
        ].map(([k, text, list]) => (
          <button
            key={k}
            disabled={!list.length}
            aria-pressed={filter === k}
            onClick={() => {
              set(k)
              show(list[0])
            }}
          >
            {text} {list.length}
          </button>
        ))}
      </div>
      <div className="reviewSelect">
        <select aria-label="解説の問題" value={at} onChange={(e) => show(Number(e.target.value))}>
          {subset.map((i) => (
            <option value={i} key={i}>
              第 {i + 1} 問 ・ {examNames[groupOf(report.steps[i].mode)]}
            </option>
          ))}
        </select>
        <b className={stats.correct[at] ? 'good' : 'bad'}>
          {stats.correct[at] ? (
            <>
              <Check size={17} />
              正解
            </>
          ) : report.answers[at] === null ? (
            '未回答'
          ) : (
            <>
              <X size={17} />
              不正解
            </>
          )}
        </b>
      </div>
      <div key={at}>
        <ChoiceQuestion step={step} chosen={report.answers[at]} locked exam />
        <section className="qVerdict wasRight">
          <Explanation step={step} />
        </section>
      </div>
      <div className="paperPager">
        <button className="outline" disabled={n === 0} onClick={() => show(subset[n - 1])}>
          <ChevronLeft size={16} />
          前へ
        </button>
        {n + 1 === subset.length ? (
          <button
            className="primary"
            onClick={() => {
              sound.stop()
              window.scrollTo(0, 0)
            }}
          >
            成績に戻る
          </button>
        ) : (
          <button className="primary" onClick={() => show(subset[n + 1])}>
            次の解説 <ChevronRight size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
export function Score({ report }) {
  const { train, go } = useApp()
  const stats = examStats(report)
  const missed = report.steps.filter((_, i) => !stats.correct[i])
  const completed = report.end > 0 && report.finish === report.end
  const cats = Object.entries(stats.categories).filter(([, c]) => c.total)
  const elapsed = Math.round((report.finish - report.start) / 1000)
  return (
    <SchoolPage className="studyMid">
      <Return to="jlpt">JLPT 練習室</Return>
      <div className="sPanel reportCard">
        {stats.ok === stats.total && <Cheer />}
        <div className="row spread">
          <div>
            <small>
              {today(new Date(report.finish))} ・ {completed ? '時間終了' : duration(elapsed)}
            </small>
            <h1>{label(report)}</h1>
          </div>
          <Art n={stats.ok === stats.total ? 15 : 5} />
        </div>
        <div className="reportNumbers">
          <span className="scoreRing" style={{ '--score': rate(stats) + '%' }}>
            <b>{rate(stats)}%</b>
          </span>
          <span>
            <b>
              {stats.ok} / {stats.total} 問正解
            </b>
            <small>
              不正解 {missed.length - stats.blank}　未回答 {stats.blank}
            </small>
          </span>
        </div>
        <Prize xp={report.earned} coins={report.coins} />
        <div className="examBreakdown">
          {cats.map(([k, c]) => (
            <button
              key={k}
              disabled={c.ok === c.total}
              onClick={() =>
                train(
                  'wrong',
                  report.grade,
                  missed.filter((t) => groupOf(t.mode) === k),
                )
              }
            >
              <Art n={subjectIcons[k]} size={37} />
              <b>{examNames[k]}</b>
              <progress max={c.total} value={c.ok} />
              <b>
                {c.ok} / {c.total}
              </b>
              {c.ok === c.total ? <Check size={17} /> : <ChevronRight size={17} />}
            </button>
          ))}
        </div>
        <p className="sHint" lang="zh-HK">
          {missed.length ? '撳科目重做該部分，或者向下睇每題解說。' : '今次全對！可以轉級再挑戰。'}{' '}
          只計原創練習正答率。
        </p>
        {missed.length > 0 ? (
          <button className="primary retryPaper" onClick={() => train('wrong', report.grade, missed)}>
            <RotateCcw size={17} />
            間違いと未回答を練習 ・ {missed.length}問
          </button>
        ) : (
          <button className="primary retryPaper" onClick={() => go('jlpt')}>
            次のテスト <ArrowRight size={17} />
          </button>
        )}
      </div>
      <ReviewPaper report={report} stats={stats} />
    </SchoolPage>
  )
}
