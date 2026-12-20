import React, { useState } from 'react'
import { ChevronRight, Check, Headphones, BookOpen, ChevronDown, MessageCircle } from 'lucide-react'
import { Art, Help, JP, Play, useStudy } from './ui'
import { WorldLink } from './world'
import { groups } from './senpai'
import { lessons } from './course'
import { startRound, reviewDeck } from './study'

const series = lessons.filter((l) => l.focus)
const examples = [
  [
    '人に何かをさせる',
    '課長(かちょう)は私(わたし)に資料(しりょう)を',
    '読(よ)ませた。',
    '課長叫我睇資料。',
    '課長安排，我去讀。使役亦可以表示許可，要睇上下文。',
  ],
  [
    '誰かに何かをされる',
    '私(わたし)の資料(しりょう)が課長(かちょう)に',
    '読(よ)まれた。',
    '我份資料俾課長睇咗。',
    '今次係課長讀，句子焦點係份資料。受身可以表達中性事實。',
  ],
  [
    '自分の意志に反してする',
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
      <Art id="wasureta" />
      <div>
        <h2>ワスレタ先輩の印刷工場</h2>
        <span>使役・受身・使役受身と雑談</span>
      </div>
      <b>
        {p.record?.kind === 'grammar'
          ? '続きから'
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
        「読む」のは誰？
      </h2>
      <div className="voiceGrid">
        {examples.map(([title, subject, action, zh, why], i) => (
          <section className="panel sample" key={i}>
            <div className="row">
              <h3>{groups[i]}</h3>
              <Play id={'yomu' + i} label="例文を聞く" />
            </div>
            <b>{title}</b>
            <div className="model">
              <JP text={subject} />
              <strong>
                <JP text={action} />
              </strong>
            </div>
            <p>
              {
                [
                  '読むのは私。課長が指示した場合と、読むことを許可した場合があります。',
                  '読むのは課長。資料を主語にして、起きたことを伝えます。',
                  '読むのは私。読みたくなかったという気持ちがにじみます。',
                ][i]
              }
            </p>
            <Help text={[zh, why]} />
            {i === 2 && (
              <div className="fullForm">
                <Play id="yomu3" label="長い形" />
                <JP text="読(よ)ませられた" />
              </div>
            )}
          </section>
        ))}
      </div>
      <details className="panel verbs">
        <summary>
          <span>活用を比べる</span>五段、一段、する、来る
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
              ? '最後の音をア段に変え（う ⇒ わ）、せる・れる・せられるを付けます。'
              : '「る」を取って、させる・られる・させられるを付けます。'
            : verb === 6
              ? '「来る」は「くる」。下の三つの形では「来」を「こ」と読みます。'
              : '「確認する」「説明する」などは、最後の「する」だけを変えます。'}
        </p>
        <div className="formGrid">
          {groups.slice(0, 3).map((label, i) => (
            <div key={label}>
              <small>{label}</small>
              <b lang="ja">{form[i + 2]}</b>
              {i === 2 && form[5] && <span>短縮形 · {form[5]}</span>}
            </div>
          ))}
        </div>
        <small>
          五段動詞の使役受身はよく短縮されます。「す」で終わる動詞、一段動詞、する・来るは短縮しません。
        </small>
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
          レッスン一覧
        </a>
        <span>
          {series.filter((l) => p.done.includes(l.number)).length} / {series.length} 課
        </span>
      </div>
      <section className="mentorHeader">
        <Art id="wasureta" />
        <div>
          <small>埼玉出身 · 50代 · ベトナムの印刷会社社長</small>
          <h1>ワスレタ先輩の日本語特訓</h1>
          <p>
            現地子会社を率いる佐伯社長。監査で質問すると「忘れたなあ」と話が横道にそれます。雑談を受け止めてから、聞きたいことに戻りましょう。
          </p>
        </div>
        <button
          className="primary"
          onClick={() => start(resume ? p.record : startRound('grammar', reviewDeck(p, today, 'grammar')))}
        >
          <Headphones size={21} />
          {resume ? '続きから' : '三兄弟の聞き分け'}
        </button>
      </section>
      <WorldLink press compact />
      <Compare />
      <section id="conversations">
        <h2>
          <MessageCircle size={23} />
          佐伯社長と話そう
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
