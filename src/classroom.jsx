import React, { useState } from 'react'
import { ChevronRight, Check, Headphones, BookOpen, ChevronDown, MessageCircle } from 'lucide-react'
import { Art, JP, Play, useStudy } from './ui'
import { groups } from './senpai'
import { lessons } from './course'
import { startRound, reviewDeck } from './study'

const series = lessons.filter((l) => l.focus)
const examples = [
  [
    '叫人做／俾人做',
    '課長(かちょう)は私(わたし)に資料(しりょう)を',
    '読(よ)ませた。',
    '課長叫我睇資料。',
    '課長安排，我去讀。使役亦可以表示許可，要睇上下文。',
  ],
  [
    '受到人哋嘅動作',
    '私(わたし)の資料(しりょう)が課長(かちょう)に',
    '読(よ)まれた。',
    '我份資料俾課長睇咗。',
    '今次係課長讀，句子焦點係份資料。受身可以表達中性事實。',
  ],
  [
    '被要求去做',
    '私(わたし)は課長(かちょう)に資料(しりょう)を',
    '読(よ)まされた。',
    '課長要我睇資料，唔睇唔得。',
    '同第一句一樣係我讀，但今次由我嘅角度講，帶少少無奈。',
  ],
]
const forms = [
  ['五段', '書く', '書かせる', '書かれる', '書かせられる', '書かされる'],
  ['五段', '待つ', '待たせる', '待たれる', '待たせられる', '待たされる'],
  ['五段', '言う', '言わせる', '言われる', '言わせられる', '言わされる'],
  ['五段', '直す', '直させる', '直される', '直させられる'],
  ['一段', '見る', '見させる', '見られる', '見させられる'],
  ['不規則', 'する', 'させる', 'される', 'させられる'],
  ['不規則', '来る', '来させる', '来られる', '来させられる'],
]
export function ClassroomLink() {
  const { p } = useStudy()
  return (
    <a className="mentorLink" href="#courses/senpai">
      <Art id="senpai" />
      <div>
        <h2>前輩嘅日語特訓</h2>
        <span>使役、受身、使役受身 · 同事吹水</span>
      </div>
      <b>
        {p.record?.kind === 'grammar'
          ? '繼續聽力賽'
          : series.filter((l) => p.done.includes(l.number)).length + ' / ' + series.length + ' 課'}
        <ChevronRight size={19} />
      </b>
    </a>
  )
}
function Compare() {
  const [verb, choose] = useState(0)
  const form = forms[verb]
  return (
    <section className="compare">
      <h2>
        <BookOpen size={23} />
        同一個「読む」，邊個讀？
      </h2>
      <div className="voiceGrid">
        {examples.map(([title, subject, action, zh, why], i) => (
          <section className="panel sample" key={i}>
            <div className="row">
              <h3>{groups[i]}</h3>
              <Play id={'yomu' + i} label="聽例句" />
            </div>
            <b>{title}</b>
            <div className="model">
              <JP text={subject} />
              <strong>
                <JP text={action} />
              </strong>
            </div>
            <p>{zh}</p>
            <p>{why}</p>
            {i === 2 && (
              <div className="fullForm">
                <Play id="yomu3" label="完整講法" />
                <JP text="読(よ)ませられた" />
              </div>
            )}
          </section>
        ))}
      </div>
      <details className="panel verbs">
        <summary>
          <span>動詞點變？</span>五段、一段、する、来る
          <ChevronDown size={18} />
        </summary>
        <div className="pills">
          {forms.map((row, i) => (
            <button key={i} lang="ja" aria-pressed={verb === i} onClick={() => choose(i)}>
              {row[1]}
            </button>
          ))}
        </div>
        <p>
          <b>{form[0]}動詞</b>　
          {['五段', '一段'].includes(form[0])
            ? form[0] === '五段'
              ? '尾音轉去「あ段」，う 變 わ，再接 せる、れる、せられる。'
              : '去掉 る，再接 させる、られる、させられる。'
            : verb === 6
              ? '来る 讀 くる，下列三個變化嘅「来」都讀 こ。'
              : '確認する、説明する 呢類動詞，只需要變最後嘅 する。'}
        </p>
        <div className="formGrid">
          {groups.slice(0, 3).map((label, i) => (
            <div key={label}>
              <small>{label}</small>
              <b lang="ja">{form[i + 2]}</b>
              {i === 2 && form[5] && <span>口語短形 · {form[5]}</span>}
            </div>
          ))}
        </div>
        <small>常見五段動詞可以縮短使役受身，但 す 結尾嘅五段動詞、一段動詞、する 同 来る 要記完整形。</small>
      </details>
    </section>
  )
}
export function Classroom() {
  const { p, today, start } = useStudy()
  const [group, set] = useState('全部')
  const resume = p.record?.kind === 'grammar'
  return (
    <>
      <div className="row returnBar">
        <a className="link" href="#courses">
          全部情境課程
        </a>
        <span>
          {series.filter((l) => p.done.includes(l.number)).length} / {series.length} 課
        </span>
      </div>
      <section className="mentorHeader">
        <Art id="senpai" />
        <div>
          <small>埼玉出身 · 五十幾歲 · 內部審計</small>
          <h1>同 Wasureta 前輩練日文</h1>
          <p>「忘れた」係呢位虛構前輩嘅暱稱。試吓聽佢講工作趣事，再用自然、有禮貌嘅日文接話。</p>
        </div>
        <button
          className="primary"
          onClick={() => start(resume ? p.record : startRound('grammar', reviewDeck(p, today, 'grammar')))}
        >
          <Headphones size={21} />
          {resume ? '繼續聽力賽' : '三兄弟聽力賽'}
        </button>
      </section>
      <Compare />
      <section id="conversations">
        <h2>
          <MessageCircle size={23} />
          同前輩對話
        </h2>
        <div className="pills">
          {['全部', ...groups].map((g) => (
            <button key={g} aria-pressed={g === group} onClick={() => set(g)}>
              {g}
            </button>
          ))}
        </div>
        <div className="lessonList">
          {series
            .filter((l) => group === '全部' || group === l.focus)
            .map((l) => (
              <button
                key={l.number}
                className="panel lessonRow"
                onClick={() => start({ ...startRound('lesson', l.turns, l.number), classroom: true })}
              >
                <div>
                  <span className={'level ' + l.level}>{l.level}</span>
                  <small>{l.focus}</small>
                  <h3>{l.title}</h3>
                  <p>{l.scene}</p>
                </div>
                {p.done.includes(l.number) ? <Check color="#278568" /> : <ChevronRight />}
              </button>
            ))}
        </div>
      </section>
    </>
  )
}
