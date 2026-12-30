import { useState, useRef, useEffect } from 'react'
import {
  Umbrella,
  Camera,
  NotebookPen,
  GraduationCap,
  Watch,
  Tickets,
  Glasses,
  BookOpen,
  KeyRound,
  Flower2,
  LockKeyhole,
  ChevronRight,
  Mail,
  MapPin,
  Check,
  ArrowRight,
  Mountain,
  Waves,
  Coffee,
  Leaf,
  RotateCcw,
  Play,
  Search,
  Eye,
  DoorClosed,
  Moon,
} from 'lucide-react'
import { Dialog, JP, Gloss, Sound, Speed, useApp } from '../ui'
import { cards } from './course'
import { witnesses, details, attributes, letters, possible, rooms } from './inn'
import { investigate, deduce } from './engine'
import { Art, Cheer, Keep, LevelRow, Line, LinkBox, Prize, Resume, Return, SchoolPage } from './common'

const things = [
  Umbrella,
  Camera,
  NotebookPen,
  GraduationCap,
  Watch,
  Tickets,
  Glasses,
  BookOpen,
  KeyRound,
  Flower2,
]
const faces = [12, 13, 14]
const sights = [Waves, Mountain]
const drinks = [Leaf, Coffee]
export function DetectiveLink() {
  const { profile: p, go } = useApp()
  return (
    <LinkBox
      className="detectiveLink"
      face
      art={8}
      title="しば探偵と忘れ物"
      sub="聽三個人嘅線索，推理出房號"
      onClick={() => go('detective')}
      side={
        <span className="postCount">
          <Mail size={15} /> {p.school.thanks} / 10
        </span>
      }
    />
  )
}
function Letter({ index }) {
  const l = letters[index],
    Icon = things[index]
  return (
    <div className="thanksLetter">
      <div className="row spread">
        <b>
          <Mail size={18} /> お礼の手紙
        </b>
        <Icon size={23} />
      </div>
      <Line line={l} />
    </div>
  )
}
export function Detective() {
  const { profile: p, train, sound } = useApp(),
    s = p.school
  const [opened, read] = useState(null)
  const close = () => {
    sound.stop()
    read(null)
  }
  return (
    <SchoolPage className="studyMid">
      <Return to="games">ゲーム横丁</Return>
      <div className="detectiveBanner">
        <div>
          <small>
            <Search size={16} /> しば探偵の事件簿
          </small>
          <h1>忘れ物は誰のもの？</h1>
          <p>二階建ての宿 ・ 全 8 室</p>
        </div>
        <Art n={8} face />
      </div>
      <Resume />
      <LevelRow />
      <section className="sPanel detectiveIntro">
        <h2>
          <KeyRound size={21} /> {s.grade} ・ 持ち主を探そう
        </h2>
        <p lang="zh-HK">
          兩層高嘅旅館有八間房，大堂喺一樓。聽三位職員講，分別揀返物主住邊層、房間望海定望山、今朝飲紅茶定咖啡。
        </p>
        <p lang="zh-HK">每揀一個條件就少一半房間。送啱房會收到一封信，讀字幕都可以破案。</p>
        <button className="primary" onClick={() => train('detective')}>
          聞き込みを始める <Play size={16} />
        </button>
      </section>
      <div className="sTitle">
        <h2>
          <Mail />
          お礼の手紙
        </h2>
        <b>
          {s.thanks} / {letters.length} 通
        </b>
      </div>
      <div className="letterList">
        {letters.map((l, i) => {
          const Icon = things[i],
            unlocked = s.thanks > i
          return (
            <button
              className={'sPanel ' + (unlocked ? 'envelope' : '')}
              key={l.key}
              disabled={!unlocked}
              onClick={() => read(i)}
            >
              {unlocked ? (
                <>
                  <Icon size={22} />
                  <JP text={l.object} mini />
                  <ChevronRight size={15} />
                </>
              ) : (
                <>
                  <LockKeyhole size={17} /> 第 {i + 1} 通
                </>
              )}
            </button>
          )
        })}
      </div>
      {opened !== null && (
        <Dialog title="持ち主から" close={close}>
          <Letter index={opened} />
        </Dialog>
      )}
    </SchoolPage>
  )
}
function FloorPlan({ inn }) {
  const list = possible(inn)
  const all = rooms(inn)
  return (
    <div className="hotelMap">
      <div className="row spread">
        <b>
          <Moon size={15} fill="currentColor" /> ひより旅館
        </b>
        <span aria-live="polite">
          候補 <strong>{list.length}</strong> / 8
        </span>
      </div>
      <div className="hotelFloors">
        {[...all.slice(4), ...all.slice(0, 4)].map((r) => {
          const [, view, drink] = r.bits
          const View = sights[view],
            Drink = drinks[drink]
          const yes = list.some((v) => v.slot === r.slot)
          return (
            <div
              key={r.no}
              className={'hotelDoor ' + (yes ? (list.length === 1 ? 'oneDoor' : '') : 'notDoor')}
              aria-label={
                r.no +
                '号室 ' +
                attributes[1][view] +
                ' ' +
                attributes[2][drink] +
                (yes ? ' 候補' : ' 除外')
              }
            >
              <b>{r.no}</b>
              <span aria-hidden="true">
                <View size={17} />
                <Drink size={16} />
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
function CaseResult({ w }) {
  const { go, train } = useApp()
  const { inn, steps } = w
  const actual = possible({ ...inn, filters: w.steps.map((t) => cards[t.id].bit) })[0]
  const solved = possible(inn)[0].slot === actual.slot
  const missed = steps.filter((_, i) => !w.scores[i])
  return (
    <>
      <div className="sPanel studyResult detectiveResult">
        {solved && <Cheer />}
        <Art n={solved ? 8 : 1} face />
        <small>ひより旅館 ・ {w.id}</small>
        <h1>{solved ? '事件解決！' : '惜しい！'}</h1>
        <b>持ち主は {actual.no} 号室</b>
        <p className="sHint" lang="zh-HK">
          自己聽得明 {3 - missed.length} / 3 條線索，錯咗或用字幕嘅會排入今日重溫。
        </p>
        <Prize xp={w.earned} coins={w.coins} />
        {solved && <Letter index={inn.letter} />}
        <div className="resultBtns">
          {!!missed.length && (
            <button className="primary" onClick={() => train('wrong', w.id, missed)}>
              証言を聞き直す <RotateCcw size={17} />
            </button>
          )}
          <button
            className={missed.length ? 'outline' : 'primary'}
            onClick={() => train('detective', w.id)}
          >
            次の事件へ <ArrowRight size={17} />
          </button>
          <button className="sPlain" onClick={() => go('detective')}>
            探偵事務所に戻る
          </button>
        </div>
      </div>
      <div className="sTitle">
        <h2>手がかりを振り返る</h2>
      </div>
      <div className="schoolStack">
        {steps.map(({ id }, i) => {
          const c = cards[id],
            v = inn.filters[i],
            values = attributes[i]
          return (
            <div className="sPanel clueReview" key={id}>
              <div className="row spread">
                <b>{witnesses[i]}</b>
                <b className={v !== c.bit ? 'clueBad' : ''}>
                  {v === c.bit ? <Check size={16} /> : values[v] + ' → '}
                  {values[c.bit]} {inn.heard[i] === 2 ? '・字幕' : ''}
                </b>
              </div>
              <Line line={c} small>
                <Keep c={c} />
              </Line>
              <Gloss>{c.note}</Gloss>
            </div>
          )
        })}
      </div>
    </>
  )
}
export function Investigation({ w }) {
  const { profile: p, sound, update, day } = useApp()
  const { inn } = w
  const live = useRef(p)
  live.current = p
  const l = letters[inn.letter],
    Icon = things[inn.letter]
  const left = possible(inn),
    n = inn.filters.filter((x) => x !== null).length
  const delivery = useRef(null),
    previous = useRef(n)
  useEffect(() => {
    const button = delivery.current
    if (
      button &&
      previous.current < 3 &&
      n === 3 &&
      button.getBoundingClientRect().bottom > window.innerHeight - 80
    ) {
      button.scrollIntoView({ block: 'nearest' })
    }
    previous.current = n
  }, [n])
  function change(i, action, value) {
    const next = investigate(live.current, i, action, value)
    if (next !== live.current) {
      live.current = next
      update(next)
    }
  }
  function deliver() {
    sound.stop()
    update(deduce(p, day))
    window.scrollTo(0, 0)
  }
  return (
    <SchoolPage className="studyMid investigation">
      <div className="row spread workHeading">
        <Return to="detective">{w.result ? '戻る' : '保存して戻る'}</Return>
        <b>しば探偵 ・ {w.id}</b>
        <Speed compact />
      </div>
      {w.result ? (
        <CaseResult w={w} />
      ) : (
        <>
          <div className="foundItem">
            <Icon size={20} />
            <JP text={l.object} mini />
            の持ち主は？
          </div>
          <FloorPlan inn={inn} />
          <div className="hintLabels">
            <div>
              <Waves /> 海 <Mountain /> 山
            </div>
            <div>
              <Leaf /> 紅茶 <Coffee /> コーヒー
            </div>
          </div>
          <div className="investigateList">
            {w.steps.map(({ id }, i) => {
              const c = cards[id],
                heard = inn.heard[i],
                selected = inn.filters[i]
              function mark() {
                change(i, 'hear')
              }
              return (
                <section className="sPanel witness" key={id}>
                  <div className="witnessHead">
                    <Art face n={faces[i]} />
                    <b>{witnesses[i]}</b>
                    <Sound stopLabel="停止" line={c} heard={mark} label="聞く" />
                    <Sound stopLabel="停止" line={c} slow heard={mark} />
                    <button
                      aria-label={witnesses[i] + 'の字幕'}
                      className="round seeClue"
                      onClick={() => change(i, 'hint')}
                      aria-pressed={heard === 2}
                    >
                      <Eye size={18} />
                    </button>
                  </div>
                  {heard === 2 && (
                    <div className="spokenClue">
                      <JP text={c.jp} mini />
                      <small>字幕あり ・ 復習に追加</small>
                    </div>
                  )}
                  <div className="clueFilters" aria-label={details[i]}>
                    {attributes[i].map((label, j) => {
                      const I = i === 0 ? DoorClosed : i === 1 ? sights[j] : drinks[j]
                      return (
                        <button
                          key={j}
                          disabled={!heard}
                          aria-pressed={selected === j}
                          onClick={() => change(i, 'filter', j)}
                        >
                          <I size={16} />
                          {label}
                          {selected === j && <Check size={15} />}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
          <button className="primary deliver" ref={delivery} disabled={n < 3} onClick={deliver}>
            {n < 3 ? (
              <>
                <Search size={18} />
                手がかり {n} / 3
              </>
            ) : (
              <>
                <MapPin size={18} />
                {left[0].no} 号室に届ける
              </>
            )}
          </button>
          <p className="sHint" lang="zh-HK">
            聽完揀線索。撳眼睛可以睇字幕，嗰段會留低重溫。撳多次同一個條件就可以取消。
          </p>
        </>
      )}
    </SchoolPage>
  )
}
