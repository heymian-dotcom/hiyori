import { useState } from 'react'
import { ArrowRight, CalendarDays, Check, Goal, Pencil, Play } from 'lucide-react'
import { Dialog, useApp } from '../ui'
import { recentScores, daysLeft } from './plan'
import { examModes, examNames, challengeDay } from './questions'

function label(t, day) {
  const n = daysLeft(t.date, day)
  return (
    t.grade + ' ・ ' + (n > 0 ? '目標まで ' + n + ' 日' : n === 0 ? '今日が目標日' : '目標日を過ぎました')
  )
}
export function GoalLink() {
  const { profile: p, train, day, go } = useApp()
  const t = p.school.target
  if (!t) return null
  const left = daysLeft(t.date, day)
  return (
    <button className="planLink" onClick={() => (left < 0 ? go('jlpt') : train('focus', t.grade))}>
      <CalendarDays size={18} />
      <b>{label(t, day)}</b>
      <span>
        {left < 0 ? '見直す' : '対策 6 問'}
        <ArrowRight size={15} />
      </span>
    </button>
  )
}
export function Planner() {
  const { profile: p, update, train, day } = useApp(),
    s = p.school
  const { weak, papers, counts } = recentScores(s, s.grade)
  const [open, set] = useState(false),
    [date, choose] = useState('')
  const t = s.target
  function change(v) {
    update({ ...p, school: { ...s, target: v ? { grade: s.grade, date: v } : null } })
    set(false)
  }
  return (
    <>
      <div className="sTitle">
        <h2>
          <Goal size={19} /> 弱点対策
        </h2>
        <span>
          {s.grade} ・ {papers} 回分
        </span>
      </div>
      <section className="sPanel focusPanel">
        {papers > 0 && (
          <div className="focusStats">
            {examModes.map((m) => (
              <div key={m} className={weak === m ? 'weakStat' : ''}>
                <span>{m === 'moji' ? '語彙' : examNames[m]}</span>
                <b>{counts[m].total ? Math.round((100 * counts[m].ok) / counts[m].total) + '%' : '—'}</b>
                <small>
                  {counts[m].ok} / {counts[m].total}
                </small>
              </div>
            ))}
          </div>
        )}
        <p lang="zh-HK" className="sHint">
          {weak
            ? '最近同級試卷「' + examNames[weak] + '」得分最低。今次練 3 題，另外三科各 1 題，先補錯題。'
            : papers
              ? '已考過嘅題目都答啱。六題會混合四科，優先重溫到期項目。'
              : '由六題開始，詞彙、文法、讀解同聽解都有。做過測驗之後，會按最近五份同級試卷調整比重。'}
        </p>
        <button className="primary focusLaunch" onClick={() => train('focus')}>
          対策トレーニング ・ 6 問 <Play size={15} />
        </button>
        <button
          className="goalDate"
          onClick={() => {
            choose(t && t.date >= day ? t.date : '')
            set(true)
          }}
        >
          <CalendarDays size={18} />
          <b>{t ? label(t, day) : '試験日を設定する'}</b>
          <Pencil size={15} />
        </button>
      </section>
      {open && (
        <Dialog title="目標を決めよう" close={() => set(false)}>
          <p lang="zh-HK">
            自己揀日文堂測驗或者 JLPT 考試日期。首頁會顯示倒數，同埋直接練 {s.grade} 嘅六題。
            {t && '儲存會更新原有嘅 ' + t.grade + ' 目標。'}
          </p>
          <label className="dateField">
            {s.grade} ・ 目標日
            <input
              type="date"
              min={day}
              max="2099-12-31"
              value={date}
              onChange={(e) => choose(e.target.value)}
            />
          </label>
          <div className="row spread wrap">
            <button
              className="primary saveDate"
              disabled={!challengeDay(date) || date < day}
              onClick={() => change(date)}
            >
              保存する <Check size={17} />
            </button>
            {t && (
              <button className="sPlain" onClick={() => change(null)}>
                目標日を解除
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  )
}
