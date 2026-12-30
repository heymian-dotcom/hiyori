import { useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  CalendarDays,
  LockKeyhole,
  Share2,
  Trophy,
  Users,
  Utensils,
} from 'lucide-react'
import { useApp, JP, Dialog, Sound, Gloss } from '../ui'
import { levels } from '../content'
import { sweets } from './cafe'
import { challengeDay } from './questions'
import { Art, LevelRow, LinkBox, Return, SchoolPage, Topline, Line } from './common'

export function Treat({ n, size = 75, hidden = false }) {
  return (
    <i
      aria-hidden="true"
      className={'sweetArt ' + (hidden ? 'hiddenSweet' : '')}
      style={{
        '--size': size + 'px',
        backgroundPosition: ((n % 4) * 100) / 3 + '% ' + (Math.floor(n / 4) * 100) / 3 + '%',
      }}
    />
  )
}
const how =
  '甜品店答啱 3 / 5 題，或者「みんなの十問」答啱 6 / 10 題，就解鎖一款甜品。每日最多一款，唔使連續打卡。'
const greeting = (p, day) =>
  p.school.treats.length === 16
    ? '全16種コンプリート！'
    : p.school.treats.includes(day)
      ? '今日のおやつ獲得！'
      : '今日のおやつを集めよう'
export function FestivalLinks() {
  const { profile: p, day, go } = useApp(),
    s = p.school
  const test = s.challenges[day + '.' + s.grade]
  const preview = Math.min(s.treats.length - (s.treats.includes(day) ? 1 : 0), 15)
  return (
    <div className="festivalLinks">
      <button className="sPanel friendsLink" onClick={() => go('duel')}>
        <Art face n={7} />
        <span>
          <b>みんなの十問</b>
          <small>
            {test ? '初回 ' + test.first + ' pt' : p.prefs.zh ? '同朋友玩同一份題' : '同じ問題で対決'}
          </small>
        </span>
        <ChevronRight size={19} />
      </button>
      <button className="sPanel cafeLink" onClick={() => go('cafe')}>
        <Treat n={preview} />
        <span>
          <b>おやつ屋さん</b>
          <small>
            {p.prefs.zh ? '聽客人落單' : '聞いてお届け'} ・ {s.treats.length}/16
          </small>
        </span>
        <ChevronRight size={19} />
      </button>
    </div>
  )
}
export function SweetLink() {
  const { profile: p, day, go } = useApp()
  const n = p.school.treats.length
  const i = Math.max(0, Math.min(15, n - (p.school.treats.includes(day) ? 1 : 0)))
  return (
    <LinkBox
      icon={<Treat n={i} size={57} />}
      className="treatLink"
      title={'おやつ図鑑 ・ ' + n + ' / 16'}
      sub={greeting(p, day)}
      onClick={() => go('sweets')}
    />
  )
}
export function Album() {
  const { profile: p, go, sound } = useApp()
  const dates = p.school.treats
  const [index, see] = useState(null)
  const item = sweets[index]
  return (
    <SchoolPage className="studyMid">
      <Return to="games">ゲーム横丁</Return>
      <Topline title="おやつ図鑑" icon={13} sub={'集めたおやつ ・ ' + dates.length + ' / 16'} />
      <p className="sHint" lang="zh-HK">
        {how}
      </p>
      <div className="snacks">
        {sweets.map((t, i) => (
          <button className="sPanel albumItem" key={t.key} onClick={() => see(i)}>
            <Treat n={i} size={92} hidden={!dates[i]} />
            {dates[i] ? (
              <>
                <JP text={t.jp} mini />
                <small>{dates[i].slice(5).replace('-', '/')}</small>
              </>
            ) : (
              <small>
                <LockKeyhole size={13} /> No. {i + 1}
              </small>
            )}
          </button>
        ))}
      </div>
      <button className="primary wideAction" onClick={() => go('cafe')}>
        おやつ屋さんへ <ArrowRight size={18} />
      </button>
      {item && (
        <Dialog
          title={'おやつ No. ' + (index + 1)}
          close={() => {
            sound.stop()
            see(null)
          }}
        >
          {dates[index] ? (
            <>
              <div className="gateInfo">
                <Treat n={index} size={149} />
              </div>
              <Line line={item} />
              <Line line={item.info} small />
              <small>{dates[index]} ・ 獲得</small>
            </>
          ) : (
            <>
              <div className="gateInfo">
                <Treat n={index} hidden size={132} />
                <b>あと {index - dates.length + 1} 日分</b>
              </div>
              <p lang="zh-HK">{how}</p>
              <button className="primary" onClick={() => go('cafe')}>
                挑戦する
              </button>
            </>
          )}
        </Dialog>
      )}
    </SchoolPage>
  )
}
export function NewSweet({ n }) {
  const { go } = useApp()
  return (
    <div className="newTreat">
      <Treat n={n} size={68} />
      <div>
        <small>新しいおやつ！ ・ +8 コイン</small>
        <JP text={sweets[n].jp} ruby />
        <button className="sPlain" onClick={() => go('sweets')}>
          おやつ図鑑へ <ChevronRight size={15} />
        </button>
      </div>
      <Sound line={sweets[n]} iconOnly />
    </div>
  )
}
export function LunchRoom() {
  const { profile: p, train, sound } = useApp(),
    s = p.school
  const [show, set] = useState(false)
  return (
    <SchoolPage className="studyMid">
      <Return to="games">ゲーム横丁</Return>
      <Topline title="おやつ屋さん" icon={13} sub="你做店長，聽一聽客人要乜嘢。" />
      <LevelRow />
      <div className="sPanel cafeIntro">
        <div className="pastryCase">
          {[0, 2, 5, 7, 1].map((n) => (
            <Treat n={n} key={n} size={95} />
          ))}
        </div>
        <h2>
          <Utensils size={20} /> {s.grade} ・{' '}
          {
            ['ひとつください', '数に気をつけて', '追加の注文', '注文の変更', '最後のご注文は？'][
              levels.indexOf(s.grade)
            ]
          }
        </h2>
        <p className="sHint" lang="zh-HK">
          聽完撳甜品放上托盤。要兩個就撳兩次，撳托盤上嘅甜品可以拎走。次序隨意，留意客人有冇改單。
        </p>
        <button className="primary openCafe" onClick={() => train('cafe')}>
          開店する ・ 5 問 <ArrowRight size={17} />
        </button>
        <button
          className="sPlain"
          onClick={() => {
            sound.stop()
            set(!show)
          }}
          aria-expanded={show}
        >
          メニューを予習 ・ 16 品 <ChevronRight size={16} />
        </button>
      </div>
      {show && (
        <div className="snacks cafePreview">
          {sweets.map((item, i) => (
            <article className="sPanel albumItem" key={i}>
              <Treat n={i} size={70} />
              <JP text={item.jp} mini />
              <Sound line={item} iconOnly />
              <Gloss>{item.zh}</Gloss>
            </article>
          ))}
        </div>
      )}
      <SweetLink />
      <p className="sHint" lang="zh-HK">
        {how}
      </p>
    </SchoolPage>
  )
}
export function ShareChallenge({ grade, date }) {
  const { notify, profile: p } = useApp()
  const [visible, set] = useState(false)
  const score = p.school.challenges[date + '.' + grade]
  const link = new URL('./#duel/' + grade + '/' + date, location.href).href
  const text =
    '旅びより ・ ' +
    grade +
    ' ・ ' +
    date +
    (score ? ' 我第一次玩攞咗 ' + score.first + ' 分。' : ' ') +
    '一齊挑戰十題日文！'
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: '旅びより', text, url: link })
        return
      }
      await navigator.clipboard.writeText(text + '\n' + link)
      notify('已複製挑戰連結')
    } catch (error) {
      if (error.name !== 'AbortError') set(true)
    }
  }
  return (
    <div className="shareDuel">
      <button className="outline" onClick={share}>
        <Share2 size={17} />
        {score ? '初回の点数と問題をシェア' : '同じ問題をシェア'}
      </button>
      {visible && (
        <div className="duelText" lang="zh-HK">
          {text}
          <br />
          {link}
        </div>
      )}
    </div>
  )
}
export function ChallengeRoom({ id, date }) {
  const { profile: p, day, go, train } = useApp(),
    s = p.school
  const grade = levels.includes(id) ? id : s.grade
  const draw = challengeDay(date) ? date : day
  const total = s.challenges[draw + '.' + grade]
  const recent = Object.entries(s.challenges)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 7)
  return (
    <SchoolPage className="studyMid">
      <Return to="games">ゲーム横丁</Return>
      <Topline title="みんなの十問" sub="大家同一日、同一級，做同一份題。" icon={12} />
      <LevelRow value={grade} choose={(l) => go('duel/' + l + '/' + draw)} />
      <div className="sPanel challengeIntro">
        <div className="versus">
          <Art face n={s.wear} size={95} />
          <b>VS</b>
          <Art face n={12} size={95} />
        </div>
        <div className="row">
          <CalendarDays size={19} />
          {grade} ・ {draw}
        </div>
        {total ? (
          <div className="resultGrid">
            <div>
              <b>{total.first}</b>
              <small>初回スコア</small>
            </div>
            <div>
              <b>{total.best}</b>
              <small>自己ベスト</small>
            </div>
          </div>
        ) : (
          <h2>きみは何点取れる？</h2>
        )}
        <p className="sHint" lang="zh-HK">
          一局 10 題，有讀音、砌句、聽解同落單。每題 100 分，最長連擊每題再加 25 分，滿分
          1,250。重玩會保留首次成績。
        </p>
        <button className="primary duelStart" onClick={() => train('duel', grade, draw)}>
          {total ? 'もう一度挑戦' : 'チャレンジ開始'} <ArrowRight size={17} />
        </button>
        <ShareChallenge grade={grade} date={draw} />
        <small lang="zh-HK">
          分享文字{total ? '有首次分數同題目連結' : '只包含挑戰邀請同連結'}。唔會送出姓名、答案或個人筆記。
        </small>
        {draw !== day && (
          <button className="sPlain" onClick={() => go('duel/' + grade + '/' + day)}>
            今日の問題へ
          </button>
        )}
      </div>
      <SweetLink />
      <p className="sHint" lang="zh-HK">
        {how}
      </p>
      {recent.length > 0 && (
        <>
          <div className="sTitle">
            <h2>
              <Trophy size={19} />
              最近のチャレンジ
            </h2>
          </div>
          <div className="schoolStack">
            {recent.map(([k, v]) => {
              const [date, l] = k.split('.')
              return (
                <LinkBox
                  icon={<Users size={21} />}
                  key={k}
                  title={l + ' ・ ' + date}
                  sub={'初回 ' + v.first + ' ・ 最高 ' + v.best + ' pt'}
                  onClick={() => go('duel/' + l + '/' + date)}
                />
              )
            })}
          </div>
        </>
      )}
    </SchoolPage>
  )
}
