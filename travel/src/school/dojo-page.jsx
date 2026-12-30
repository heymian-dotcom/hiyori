import { useState } from 'react'
import { Play, ChevronDown, ShieldCheck, Swords, ArrowRight, Trophy } from 'lucide-react'
import { useApp, JP, Gloss } from '../ui'
import { belts, beltEarned, beltKey } from './dojo'
import { Art, LevelRow, Resume, Return, LinkBox, Keep, SchoolPage, Line } from './common'

const colors = ['青帯', '赤帯', '黒帯']
export function Belt({ n, earned = false }) {
  return (
    <span className={'belt b' + n + (earned ? ' collected' : '')}>
      {earned && <ShieldCheck size={16} />}
      {colors[n]}
    </span>
  )
}
export function DojoLink() {
  const { profile: p, go } = useApp()
  const grade = p.school.grade
  const n = belts[grade].filter((b) => beltEarned(p, grade, b.index)).length
  return (
    <LinkBox
      className="dojoLink"
      face
      art={7}
      title="動詞道場"
      sub={belts[grade].map((b) => b.name.split('・')[0]).join(' ・ ')}
      side={
        <span className="beltCount">
          <Trophy size={15} />
          {n}/3
        </span>
      }
      onClick={() => go('dojo')}
    />
  )
}
export function VerbModel({ c }) {
  return (
    <>
      <div className="verbShift">
        <JP text={c.word} mini />
        <ArrowRight size={16} />
        <mark>
          <JP text={c.answer} ruby mini />
        </mark>
      </div>
      <Gloss>{c.note}</Gloss>
      <Line line={c}>
        <Keep c={c} />
      </Line>
    </>
  )
}
export function Dojo() {
  const { profile: p, train, sound } = useApp(),
    s = p.school
  const [open, set] = useState(null)
  const done = Object.entries(belts).reduce(
    (n, [l, list]) => n + list.filter((b) => beltEarned(p, l, b.index)).length,
    0,
  )
  return (
    <SchoolPage className="studyMid">
      <Return to="games">ゲーム横丁</Return>
      <div className="dojoHero">
        <div>
          <small>
            <Swords size={18} /> {done} / 15 本
          </small>
          <h1>動詞道場</h1>
          <p>ことばを変身させよう</p>
        </div>
        <Art n={7} face />
      </div>
      <Resume />
      <LevelRow />
      <p className="sHint" lang="zh-HK">
        揀一組挑戰，自己打字或撳假名。5 題答啱 4 題就有腰帶，首次過關再送 15 XP 同 10
        金幣。想先溫書可以揭開例句。
      </p>
      <div className="schoolStack">
        {belts[s.grade].map((b) => {
          const score = s.scores[beltKey(s.grade, b.index)] || 0
          const show = open === b.name
          return (
            <section key={b.name} className="sPanel dojoGroup">
              <div className="row spread">
                <Belt n={b.index} earned={beltEarned(p, s.grade, b.index)} />
                <small>ベスト ・ {score} pt</small>
              </div>
              <h2>{b.name}</h2>
              {p.prefs.zh && (
                <p className="sHint" lang="zh-HK">
                  {b.zh}
                </p>
              )}
              <div className="row spread wrap">
                <button
                  className="sPlain"
                  aria-expanded={show}
                  onClick={() => {
                    sound.stop()
                    set(show ? null : b.name)
                  }}
                >
                  例文を見る <ChevronDown size={16} />
                </button>
                <button className="primary" onClick={() => train('dojo', s.grade, String(b.index))}>
                  挑戦する <Play size={16} />
                </button>
              </div>
              {show && (
                <div className="verbModels">
                  {b.verbs.map((c) => (
                    <div key={c.key}>
                      <small>{c.form}</small>
                      <VerbModel c={c} />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </SchoolPage>
  )
}
