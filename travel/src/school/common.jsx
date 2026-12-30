import { useState } from 'react'
import { ChevronDown, ChevronRight, Bookmark, Check, Coins, Star, ArrowLeft } from 'lucide-react'
import { levels } from '../content'
import { names } from '../game'
import { useApp, Sound, Dialog, JP, Gloss } from '../ui'
import { favorite, dueList } from './engine'
import { activities } from './questions'

export function Art({ n, size, face = false, className = '' }) {
  return (
    <i
      aria-hidden="true"
      className={'townArt ' + (face ? 'face ' : '') + className}
      style={{
        '--pic': size ? size + 'px' : undefined,
        backgroundPosition: ((n % 4) * 100) / 3 + '% ' + (Math.floor(n / 4) * 100) / 3 + '%',
      }}
    />
  )
}
export function CoinsText({ n }) {
  return (
    <span className="townMoney">
      <Coins size={18} />
      {n}
    </span>
  )
}
export function Prize({ xp, coins }) {
  return (
    <div className="townPrize">
      <b>
        <Star size={18} className="gold" fill="currentColor" /> +{xp} XP
      </b>
      <CoinsText n={'+' + coins} />
    </div>
  )
}
export function LevelRow({ value, choose }) {
  const { profile: p, update } = useApp()
  return (
    <div className="levels schoolLevels" aria-label="学習レベル">
      {levels.map((l) => (
        <button
          key={l}
          aria-pressed={l === (value || p.school.grade)}
          onClick={() => (choose ? choose(l) : update({ ...p, school: { ...p.school, grade: l } }))}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
export function Grade({ label }) {
  const { profile: p, update } = useApp()
  const s = p.school
  const [open, set] = useState(false)
  return (
    <>
      <button className="townGrade" onClick={() => set(true)} aria-label={'学習レベルと目標 ' + s.grade}>
        {label || (
          <>
            {s.grade} · {names[s.grade]}
          </>
        )}{' '}
        <ChevronDown size={15} />
      </button>
      {open && (
        <Dialog title="レベルと目標" close={() => set(false)}>
          <p lang="zh-HK">揀自己想練嘅難度，隨時可以改。每級有 10 課，旅行篇可以另外揀級別。</p>
          <div className="levelPicker">
            {levels.map((l, i) => (
              <button
                key={l}
                aria-pressed={s.grade === l}
                onClick={() => update({ ...p, school: { ...s, grade: l } })}
              >
                <b>{l}</b>
                <span>
                  {names[l]}
                  <small lang="zh-HK">
                    {
                      [
                        '初學、上堂、家人同時間',
                        '日常生活、請求同安排',
                        '升學、工作、新聞同感受',
                        '論點、條件同複雜句式',
                        '言外之意、論證同抽象概念',
                      ][i]
                    }
                  </small>
                </span>
                {s.grade === l && <Check size={19} />}
              </button>
            ))}
          </div>
          <b>毎日の目標</b>
          <div className="levels schoolLevels">
            {[5, 8, 15].map((n) => (
              <button
                key={n}
                onClick={() => update({ ...p, school: { ...s, goal: n } })}
                aria-pressed={n === s.goal}
              >
                {n} 問
              </button>
            ))}
          </div>
          <button className="primary" onClick={() => set(false)}>
            決定 <Check size={17} />
          </button>
        </Dialog>
      )}
    </>
  )
}
export function SchoolPage({ children, className = '' }) {
  return <div className={'school ' + className}>{children}</div>
}
export function Topline({ title, sub, icon, children, face = false }) {
  return (
    <div className="schoolHeading">
      <div className="row">
        {Number.isInteger(icon) && <Art n={icon} face={face} />}
        <div>
          <h1>{title}</h1>
          {sub && <p lang="zh-HK">{sub}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}
export function Return({ to = 'home', children }) {
  const { go } = useApp()
  return (
    <button className="sReturn" onClick={() => go(to)}>
      <ArrowLeft size={17} />
      {children || 'ホーム'}
    </button>
  )
}
export function LinkBox({
  art,
  icon,
  face,
  title,
  sub,
  onClick,
  side,
  disabled = false,
  children,
  className = '',
}) {
  return (
    <button disabled={disabled} className={'studyLink ' + className} onClick={onClick}>
      {Number.isInteger(art) ? <Art n={art} face={face} /> : icon}
      <span className="studyLinkBody">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
        {children}
      </span>
      {side || <ChevronRight size={18} />}
    </button>
  )
}
export function Resume({ exclude }) {
  const { profile: p, go } = useApp()
  const w = p.school.work,
    t = p.school.test
  return (
    <>
      {w && !w.result && exclude !== 'study' && (
        <LinkBox
          className="resumePlay"
          art={0}
          title={'続きから ・ ' + activities[w.kind]}
          sub={Math.min(w.steps.length, w.scores.length + 1) + ' / ' + w.steps.length + ' 問'}
          onClick={() => go('session')}
        />
      )}
      {t && exclude !== 'exam' && (
        <LinkBox
          className="resumePlay"
          art={5}
          title={t.grade + ' ・ テストに戻る'}
          sub={
            t.answers.filter((a) => a !== null).length +
            ' / ' +
            t.steps.length +
            ' 問回答済み' +
            (t.end ? ' · 時計は進みます' : '')
          }
          onClick={() => go('exam')}
        />
      )}
    </>
  )
}
export function ReviewLink() {
  const { profile: p, go, day } = useApp()
  const n = dueList(p, day).length
  return (
    <LinkBox
      art={1}
      title="おさらい手帳"
      sub={n ? n + ' 件の復習 ・ 今日到期' : '苦手・お気に入り・復習'}
      onClick={() => go('memory')}
      side={n ? <span className="bubbleCount">{n}</span> : null}
    />
  )
}
export function Keep({ c }) {
  const { profile: p, update } = useApp()
  const on = p.school.liked.includes(c.key)
  return (
    <button
      className="round townSave"
      aria-label={on ? 'お気に入りから外す' : 'お気に入りに追加'}
      aria-pressed={on}
      onClick={() => update(favorite(p, c.key))}
    >
      <Bookmark size={20} fill={on ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Voices({ line, primary = false, label, heard }) {
  return (
    <div className="row smallGap voiceBar">
      <Sound line={line} primary={primary} label={label} heard={heard} />
      <Sound line={line} slow heard={heard} />
    </div>
  )
}
export function Line({ line, children, small, gloss = true }) {
  return (
    <div className={'sLine' + (small ? ' compact' : '')}>
      <div>
        <JP text={line.jp} id={line.key} mini={small} />
        {gloss && <Gloss>{line.zh}</Gloss>}
      </div>
      <div className="row wrap spread">
        <Voices line={line} />
        {children}
      </div>
    </div>
  )
}
export function Cheer() {
  return (
    <div aria-hidden="true" className="cheer">
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} style={{ '--i': i, '--j': (i * 7) % 11, '--k': (i * 13) % 5 }} />
      ))}
    </div>
  )
}
