// What AI costs: next to every answer, in sum for the learner, and for the whole
// team on a page that only appointed accounts can open.
import React, { useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, LoaderCircle, ReceiptText, RotateCw } from 'lucide-react'
import { Paused, useAuth } from './aiContext'
import { hkd, usd } from './spend'
import { StudioError } from './studioClient'
import { Problem, useAi } from './studio'
import './spend.css'

const useMeter = (meter) => useSyncExternalStore(meter.watch, meter.read)

// The amount of one reply, including the voice that read it.
export function Paid({ round }) {
  const { meter } = useAuth()
  const amount = useSyncExternalStore(meter.watch, () => meter.of(round))
  return amount ? <span className="paid">{usd(amount)}</span> : null
}

// The amount of a conversation, of one given round, or else of the latest one. Nothing
// appears while the service is older than the page and names no amounts.
export function Cost({ talk, round, place = '' }) {
  const { meter } = useAuth()
  const { round: latest, sums } = useMeter(meter)
  const amount = meter.of(talk || round || latest)
  if (!sums && !amount) return null
  return (
    <p className={'aiCost ' + place} lang="zh-HK">
      <span>
        {talk ? '呢段對話' : '今次'} <b>{usd(amount)}</b>
      </span>
      {sums && (
        <span>
          今日 <b>{usd(sums.today)}</b> <small>{hkd(sums.today)}</small>
        </span>
      )}
    </p>
  )
}

const periods = [
  ['today', '今日'],
  ['month', '今個月'],
  ['total', '總共'],
]

export function MySpending() {
  const { meter } = useAuth()
  const ai = useAi()
  const { sums, since, viewer } = useMeter(meter)
  // Also what another device has spent, or a right that was given since the sign-in.
  useEffect(() => {
    if (ai) meter.load(ai.spend)
  }, [ai, meter])
  if (!sums) return null
  return (
    <section className="panel mySpending" lang="zh-HK">
      <h2>
        <ReceiptText size={20} /> 我嘅 AI 使費
      </h2>
      <dl>
        {periods.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <b>{usd(sums[key])}</b>
              <small>{hkd(sums[key])}</small>
            </dd>
          </div>
        ))}
      </dl>
      <p>
        每次 AI 回覆、讀句子或者聽你講之後，金額即時更新，計入團隊預算。今次登入期間，同一句重播唔會再計。
        {since && '由 ' + since.replaceAll('-', '/') + ' 開始計。'}
        管理員同佢指定嘅帳戶見到每人用咗幾多，睇唔到練習內容。
      </p>
      {viewer && <TeamLink />}
    </section>
  )
}

function TeamLink({ close }) {
  return (
    <a className="teamLink" href="#ai/team" lang="zh-HK" onClick={close}>
      <ReceiptText size={22} />
      <span>
        <b>全隊 AI 使費</b>
        <small>睇每人用咗幾多錢</small>
      </span>
      <ChevronRight size={19} />
    </a>
  )
}

function Entry({ meter, close }) {
  return useMeter(meter).viewer ? <TeamLink close={close} /> : null
}
// In the profile of an appointed account, also while AI is paused.
export function TeamEntry({ close }) {
  const paused = useContext(Paused)
  const auth = useAuth() || paused
  return auth?.session ? <Entry meter={auth.meter} close={close} /> : null
}

function Budget({ used, limit, restarted }) {
  const share = limit > 0 ? used / limit : 1
  const percent = Math.min(100, Math.floor(share * 100))
  const state = share >= 1 ? 'over' : share >= 0.8 ? 'near' : ''
  return (
    <section className={'panel teamBudget ' + state}>
      <h2>團隊預算</h2>
      <p>
        已用 <b>{usd(used, 2)}</b> / {usd(limit, 0)}
      </p>
      <div
        className="budgetTrack"
        role="meter"
        aria-label="團隊預算已用"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <i style={{ width: Math.min(100, share * 100) + '%' }} />
      </div>
      <small>
        {state && <CircleAlert size={16} />}
        {state === 'over'
          ? '預算用完，AI 已經停咗。喺 Cloud Shell 管理選單揀 13 可以調高。'
          : (state ? '就嚟用完。' : '') + '仲有 ' + usd(limit - used, 2) + '（用咗 ' + percent + '%）'}
      </small>
      {restarted && <p className="teamNote">預算由零重新計過，所以少過上面嘅「總共」。</p>}
    </section>
  )
}

const monthName = (key) => key.replace(/^(\d+)-0?(\d+)$/, '$1 年 $2 月')
const slashes = (day) => day.replaceAll('-', '/')
// A period is today, this month, everything so far, or an earlier month like 2026-12.
const spent = (person, period) => person[period] ?? person.months?.[period] ?? 0

function Person({ person, amount, all, months }) {
  const share = (100 * amount) / all
  return (
    <li>
      <details>
        <summary>
          <span className="teamRow">
            <b>
              {person.name} <ChevronDown size={15} aria-hidden="true" />
            </b>
            <strong>{usd(amount, 2)}</strong>
            <i aria-hidden="true">
              <i style={{ width: share + '%' }} />
            </i>
            <small>
              {hkd(amount)}
              <span>佔 {share < 1 ? '<1' : Math.round(share)}%</span>
            </small>
          </span>
        </summary>
        <dl>
          {[
            ...periods.map(([key, label]) => [label, person[key]]),
            ...months.filter((m) => person.months?.[m]).map((m) => [monthName(m), person.months[m]]),
          ].map(([label, n]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {usd(n, 2)} <small>{hkd(n)}</small>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  )
}

export function TeamSpending() {
  const ai = useAi()
  const [team, show] = useState(null)
  const [error, warn] = useState('')
  const [asked, ask] = useState(0)
  const [busy, wait] = useState(true)
  const [period, choose] = useState('total')
  useEffect(() => {
    const controller = new AbortController()
    wait(true)
    ai.team({ signal: controller.signal })
      .then((reply) => {
        if (!Array.isArray(reply?.people)) throw new StudioError('unavailable')
        show(reply)
        warn('')
        wait(false)
      })
      .catch((err) => {
        const code = err instanceof StudioError ? err.message : 'unavailable'
        if (code === 'cancelled') return
        if (code === 'session_expired') return ai.logout(true)
        // Amounts that are no longer allowed must not stay on the screen.
        if (code === 'not_allowed') show(null)
        warn(code)
        wait(false)
      })
    return () => controller.abort()
  }, [ai, asked])
  const people = team?.people || []
  const months = [...new Set(people.flatMap((x) => Object.keys(x.months || {})))]
    .filter((m) => m < team.day.slice(0, 7))
    .sort()
    .reverse()
  const sum = (key) => people.reduce((n, x) => n + spent(x, key), 0) + (key === 'total' ? team.other : 0)
  const all = team ? sum(period) : 0
  const paying = people.filter((x) => spent(x, period)).sort((a, b) => spent(b, period) - spent(a, period))
  const idle = people.filter((x) => !spent(x, period))
  const label = periods.find(([key]) => key === period)?.[1] || monthName(period)
  const used = Math.round((team?.budget.used_usd || 0) * 1e6)
  return (
    <div className="studioRoom teamSpending" lang="zh-HK">
      <a className="link" href="#ai">
        <ChevronLeft size={16} /> AI 練習
      </a>
      <h1>
        <ReceiptText size={26} />
        <span>
          全隊 AI 使費
          <small>只有管理員指定嘅帳戶睇到</small>
        </span>
        <button className="iconBtn" aria-label="更新" disabled={busy} onClick={() => ask((n) => n + 1)}>
          {busy ? <LoaderCircle size={20} /> : <RotateCw size={20} />}
        </button>
      </h1>
      <Problem code={error} />
      {team && (
        <>
          <div className="teamPeriods" role="group" aria-label="時段">
            {periods.map(([key, name]) => (
              <button key={key} aria-pressed={period === key} onClick={() => choose(key)}>
                <span>{name}</span>
                <b>{usd(sum(key), sum(key) < 1e9 ? 2 : 0)}</b>
                <small>{hkd(sum(key))}</small>
              </button>
            ))}
          </div>
          {months.length > 0 && (
            <select
              className="teamMonths"
              aria-label="以前每月"
              value={months.includes(period) ? period : ''}
              onChange={(e) => choose(e.target.value || 'total')}
            >
              <option value="">睇返以前每個月…</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}　{usd(sum(m), 2)}
                </option>
              ))}
            </select>
          )}
          <section className="panel">
            <h2>每人用咗幾多（{label}）</h2>
            {paying.length > 0 && (
              <ul className="teamPeople">
                {paying.map((x) => (
                  <Person key={x.name} person={x} amount={spent(x, period)} all={all} months={months} />
                ))}
              </ul>
            )}
            {idle.length > 0 && (
              <p className="teamIdle">
                {/* Not "never used": what was used before the count per person is not known. */}
                {period === 'total' ? '' : label}未有使費紀錄：{idle.map((x) => x.name).join('、')}
              </p>
            )}
            {period === 'total' && team.other >= 5000 && (
              <p className="teamIdle">
                另外 {usd(team.other, 2)} 分唔到係邊個：開始逐人計算之前嘅使費、更新時嘅試用，或者更新後未重新登入嘅同事。
              </p>
            )}
            <p className="teamNote">
              {people.length > 0
                ? slashes(team.since) +
                  ' 開始逐人計算，之前嘅使費只計入「總共」。名單只有之後登入過嘅同事，其他人下次登入就會出現。'
                : '未有人登入過新版。同事下次登入就會出現喺度。'}
            </p>
          </section>
          {/* Everybody's sum is in the budget as well, until the owner starts it again. */}
          <Budget used={used} limit={team.budget.limit_usd * 1e6} restarted={sum('total') > used + 1000} />
          <p className="studioFoot">
            按每次實際用量同 OpenAI 公開價計，實際帳單以 OpenAI 為準。日期用香港時間，港元按 7.8 折算。
            {paying.length > 0 && '撳人名可以睇每月金額。'}
          </p>
        </>
      )}
    </div>
  )
}
