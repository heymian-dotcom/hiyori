import { TheaterLink } from './theater'
import { useState } from 'react'
import { isNoteMode } from './notebook'
import { DojoLink } from './dojo-page'
import { Playlist } from './playlist'
import {
  ArrowRight,
  Play,
  LockKeyhole,
  Check,
  ChevronRight,
  BookOpen,
  Search,
  ChevronDown,
  ChevronUp,
  Mic,
  Bookmark,
  Layers,
  BookMarked,
} from 'lucide-react'
import { useApp, Stars, Sound, JP, Gloss, two } from '../ui'
import { levels, plain, kana } from '../content'
import { latin } from '../search'
import { due } from '../game'
import { units, words, grammar, cards, norm, byUnit } from './course'
import { dueList, weakItems, cleared, unitScore, bossOpen, pair } from './engine'
import { series, activities, district, bossIcon, guardian, modes, sample, task, keyOf } from './questions'
import {
  Art,
  LinkBox,
  SchoolPage,
  Topline,
  Return,
  Resume,
  ReviewLink,
  LevelRow,
  Grade,
  Keep,
  Line,
} from './common'

function TownRoute() {
  const { profile: p, go, train } = useApp()
  const s = p.school,
    route = units.filter((u) => u.level === s.grade)
  const n = route.filter((u) => cleared(p, u.id)).length
  return (
    <>
      <div className="routeSummary">
        <span>{s.grade} コース</span>
        <progress value={n} max={10} />
        <b>{n} / 10 課</b>
      </div>
      <div className="townRoute">
        {district.map((title, i) => {
          const twoUnits = route.slice(i * 2, i * 2 + 2),
            key = twoUnits[1].id,
            ready = bossOpen(p, key)
          return (
            <section key={i} className="townArea">
              <div className="row townZone">
                <b>{two(i + 1)}</b>
                <h2>{title}</h2>
                <span>{twoUnits.filter((x) => cleared(p, x.id)).length} / 2</span>
              </div>
              {twoUnits.map((u, j) => (
                <button className="sPanel areaUnit" key={u.id} onClick={() => go('lesson/' + u.id)}>
                  <Art
                    n={
                      [
                        [9, 0],
                        [14, 4],
                        [13, 1],
                        [11, 8],
                        [10, 15],
                      ][i][j]
                    }
                  />
                  <span className="studyLinkBody">
                    <small>第 {two(u.number)} 課</small>
                    <b>{u.name}</b>
                    {p.prefs.zh && <small lang="zh-HK">{u.zh}</small>}
                  </span>
                  <span className="uRating">
                    {cleared(p, u.id) ? <Check size={17} /> : null}
                    {unitScore(p, u.id)} / 12 ★
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
              <LinkBox
                art={bossIcon[i]}
                face
                className="bossLink"
                title={guardian[i]}
                sub={ready ? '門番バトル ・ 3 ライフ' : '両方の課で4つずつクリア'}
                disabled={!ready}
                side={
                  ready ? (
                    s.stars[key + '.boss'] ? (
                      <Stars n={s.stars[key + '.boss']} />
                    ) : (
                      <Play size={19} />
                    )
                  ) : (
                    <LockKeyhole size={18} />
                  )
                }
                onClick={() => train('boss', key)}
              />
            </section>
          )
        })}
      </div>
    </>
  )
}
const fields = [
  [1, '単語帳', '500 詞・例句・翻卡', 'words'],
  [0, '文法図鑑', '100 組文型同例句', 'patterns'],
  [2, 'なりきり会話', '聽對方講，自己回應', 'echo'],
  [14, '例文暗記', '睇廣東話，試講整句', 'speak'],
  [8, '漢字の読み', '揀正確假名讀音', 'write'],
  [3, '文法ドリル', '揀啱句型同助詞', 'sentence'],
  [1, '文脈・語彙', '喺新句子揀適合嘅詞', 'usage'],
  [6, '★ 文の組み立て', '排好四截，揀出星號位置', 'syntax'],
  [4, '聴解ラボ', '聽通告、留言同意見', 'listen'],
  [5, '読解ラボ', '短文同推論', 'read'],
  [9, '五十音', '平假名同片假名', 'kana'],
  [11, '旅のフレーズ帳', '東京、大阪同應急用語', 'book'],
]
export function Learn({ tab }) {
  const { profile: p, go, train } = useApp()
  const field = tab === 'drills'
  return (
    <SchoolPage className="studyWide">
      <Topline title="学びの教室" icon={9} sub="自由揀課。每區兩課，各過四關就可挑戰關主。">
        <Grade />
      </Topline>
      <Resume />
      <div className="studyTabs">
        <button aria-pressed={!field} onClick={() => go('learn')}>
          コース
        </button>
        <button aria-pressed={field} onClick={() => go('learn/drills')}>
          分野別
        </button>
        <button onClick={() => go('memory')}>おさらい</button>
        <button onClick={() => go('notes')}>自分のカード</button>
      </div>
      <LevelRow />
      {field ? (
        <div className="grid2 fieldGrid">
          {fields.map(([n, label, sub, k]) => (
            <LinkBox
              key={k}
              title={label}
              art={n}
              sub={p.prefs.zh ? <span lang="zh-HK">{sub}</span> : p.school.grade}
              onClick={() => (Object.hasOwn(activities, k) ? train(k) : go(k))}
            />
          ))}
        </div>
      ) : (
        <TownRoute />
      )}
      <TheaterLink />
      <DojoLink />
      <div className="grid2 fieldGrid">
        <ReviewLink />
        <LinkBox art={1} title="マイカード" sub="用課堂筆記整自己嘅題庫" onClick={() => go('notes')} />
      </div>
    </SchoolPage>
  )
}
function StudyGate({ u }) {
  const { profile: p, train, go } = useApp()
  const stars = p.school.stars
  const mate = pair(u.id),
    boss = mate[1],
    index = boss.number / 2 - 1,
    other = mate.find((unit) => unit !== u)
  return (
    <section>
      <div className="sTitle">
        <h2>4つのチャレンジ</h2>
        <b>{unitScore(p, u.id)} / 12 ★</b>
      </div>
      <p className="sHint" lang="zh-HK">
        每關答啱至少一半就有星。全對攞三星，重玩保留最高紀錄。
      </p>
      <div className="grid2 tracks">
        {series.map((k, i) => (
          <LinkBox
            key={k}
            art={[1, 0, 2, 4][i]}
            title={activities[k]}
            sub={['5問 · ことば 01–05', '5問 · ことば 06–10', '4問 · 話す・穴埋め', '2問 · 読む・聞く'][i]}
            side={
              <div className="trackPrize">
                <Stars n={stars[u.id + '.' + k]} />
                <Play size={15} />
              </div>
            }
            onClick={() => train(k, u.id)}
          />
        ))}
      </div>
      <LinkBox
        className="bossLink courseBoss"
        title={guardian[index]}
        art={bossIcon[index]}
        face
        sub={
          bossOpen(p, boss.id)
            ? '門番に挑戦！'
            : '第 ' + two(mate[0].number) + '・' + two(boss.number) + ' 課の全8ステージで解放'
        }
        side={bossOpen(p, boss.id) ? <Play size={18} /> : <LockKeyhole size={19} />}
        disabled={!bossOpen(p, boss.id)}
        onClick={() => train('boss', boss.id)}
      />
      <div className="row spread">
        <button className="sPlain" onClick={() => go('lesson/' + other.id)}>
          第{two(other.number)}課 ・ {other.name} <ChevronRight size={14} />
        </button>
        <span className="tinyScore">{series.filter((k) => !!stars[other.id + '.' + k]).length} / 4</span>
      </div>
    </section>
  )
}
function Item({ c, openDefault = false }) {
  const { profile: p, train, sound } = useApp()
  const [open, set] = useState(openDefault)
  const isWord = !!c.example
  return (
    <article className={'sPanel libraryItem ' + (open ? 'showItem' : '')}>
      <div className="itemLine">
        {isWord && <Sound line={c} iconOnly />}
        <button
          className="itemMain"
          aria-expanded={open}
          onClick={() => {
            if (open) sound.stop()
            set(!open)
          }}
        >
          <span>
            {isWord ? <JP text={c.jp} id={c.key} /> : <b>{c.pattern}</b>}
            {p.prefs.zh && !open && (
              <small lang="zh-HK">{isWord ? c.zh : c.arc ? c.hint : byUnit[c.unit].zh}</small>
            )}
          </span>
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
        <Keep c={c} />
      </div>
      {open && (
        <div className="itemExample">
          {isWord ? (
            <>
              <div className="row spread">
                <div>
                  <b>{c.reading}</b>
                  <Gloss>{c.zh}</Gloss>
                </div>
                <Sound line={c} slow />
              </div>
              <Line line={c.example} small />
            </>
          ) : (
            <>
              <Gloss>{c.note}</Gloss>
              <Line line={c.prompt} small />
              <Line line={c} small />
            </>
          )}
          <div className="row wrap">
            <button
              className="outline"
              onClick={() =>
                train(isWord ? 'speak' : 'echo', c.level, [task(isWord ? 'recite' : 'talk', c.key)])
              }
            >
              <Mic size={16} /> 話してみる
            </button>
            <button
              className="sPlain"
              onClick={() =>
                train(isWord ? 'flash' : 'sentence', c.level, [
                  task(isWord ? 'reverse' : c.arc ? 'line' : 'gap', c.key),
                ])
              }
            >
              1 問テスト <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </article>
  )
}
function CardLaunch({ list, isWord = true }) {
  const { profile: p, train } = useApp()
  const slice = (kind, mode) =>
    train(
      kind,
      p.school.grade,
      sample(list, 10).map((w) => task(mode, w.key)),
    )
  return (
    <div className="row wrap listStart">
      <button
        className="primary"
        disabled={!list.length}
        onClick={() => (isWord ? slice('flash', 'card') : slice('echo', 'talk'))}
      >
        {isWord ? <Layers size={18} /> : <Mic size={18} />}
        {isWord ? 'カードで覚える' : '会話で使う'}
      </button>
      <button
        className="outline"
        disabled={!list.length}
        onClick={() => (isWord ? slice('flash', 'reverse') : slice('sentence', 'gap'))}
      >
        <Play size={16} /> {Math.min(10, list.length)} 問テスト
      </button>
      <Playlist list={list} words={isWord} />
    </div>
  )
}
export function Lesson({ u }) {
  const { go } = useApp()
  return (
    <SchoolPage className="studyWide">
      <Return to="learn">コース</Return>
      <Topline
        icon={[9, 14, 13, 11, 10][Math.floor((u.number - 1) / 2)]}
        title={u.name}
        sub={u.level + ' ・ 第 ' + two(u.number) + ' 課　' + u.zh}
      />
      <Resume />
      <div className="sPanel previewIntro">
        <div>
          <b>先に覚える？</b>
          <p lang="zh-HK">先揭卡背 10 個詞，或者直接挑戰。文法同例句喺下面。</p>
        </div>
        <button className="outline" onClick={() => go('words/' + u.id)}>
          <BookOpen size={18} />
          単語を見る
        </button>
      </div>
      <StudyGate u={u} />
      <div className="sTitle">
        <h2>
          <BookMarked size={19} />
          文法と会話
        </h2>
        <small>タップで例文</small>
      </div>
      <div className="schoolStack">
        {u.grammar.map((g) => (
          <Item key={g.key} c={g} />
        ))}
      </div>
      <div className="sTitle">
        <h2>
          <Layers size={20} />
          この課の単語
        </h2>
        <small>10 語</small>
      </div>
      <CardLaunch list={u.words} />
      <div className="grid2 vocabularyGrid">
        {u.words.map((w) => (
          <Item key={w.key} c={w} />
        ))}
      </div>
    </SchoolPage>
  )
}
export function Library({ patterns, u }) {
  const { profile: p, go, sound } = useApp()
  const [find, search] = useState('')
  const [favs, filter] = useState(false)
  const [count, more] = useState(16)
  const [grade, level] = useState(u?.level || p.school.grade)
  const [unit, chapter] = useState(u?.id || '')
  const list = (patterns ? grammar : words).filter(
    (c) =>
      (!unit || c.unit === unit) &&
      (grade === 'all' || grade === c.level) &&
      (!favs || p.school.liked.includes(c.key)) &&
      (!find ||
        norm(
          [
            plain(c.jp),
            kana(c.jp),
            c.zh,
            c.pattern,
            c.note,
            c.example?.zh,
            c.example ? plain(c.example.jp) : '',
            latin[c.key],
          ].join(' '),
        ).includes(norm(find))),
  )
  function change(f, v) {
    sound.stop()
    more(16)
    f(v)
  }
  return (
    <SchoolPage className="studyWide">
      <Return to={u ? 'lesson/' + u.id : 'learn/drills'}>{u ? u.name : '分野別の練習'}</Return>
      <Topline
        icon={patterns ? 0 : 1}
        title={patterns ? '文法図鑑' : '単語帳'}
        sub={patterns ? '文型、接續、對話同解說' : '聽讀音、揭例句，再自己背返出嚟。'}
      >
        <button className="sPlain" onClick={() => go(patterns ? 'words' : 'patterns')}>
          {patterns ? '単語帳' : '文法図鑑'}
          <ChevronRight size={16} />
        </button>
      </Topline>
      <div className="bankFilters">
        <div className="sSearch">
          <Search size={18} />
          <input
            type="search"
            aria-label="検索"
            placeholder="日本語、かな、中文、romaji"
            value={find}
            onChange={(e) => change(search, e.target.value)}
          />
        </div>
        <select
          aria-label="単語のレベル"
          value={grade}
          onChange={(e) => {
            change(level, e.target.value)
            chapter('')
          }}
        >
          {[...levels, 'all'].map((l) => (
            <option key={l} value={l}>
              {l === 'all' ? '全級' : l}
            </option>
          ))}
        </select>
        <select aria-label="単元" value={unit} onChange={(e) => change(chapter, e.target.value)}>
          <option value="">全ての課</option>
          {units
            .filter((u) => grade === 'all' || u.level === grade)
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.level}・{two(u.number)} {u.name}
              </option>
            ))}
        </select>
        <button
          aria-pressed={favs}
          aria-label="お気に入りのみ"
          className="round townSave"
          onClick={() => change(filter, !favs)}
        >
          <Bookmark size={18} fill={favs ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="row spread wrap bankHead">
        <b>
          {list.length} {patterns ? '文型' : '語'}
        </b>
        <CardLaunch list={list} isWord={!patterns} />
      </div>
      {!list.length && (
        <div className="sBlank">
          <Art n={8} />
          <b>見つかりませんでした</b>
          <small lang="zh-HK">試吓轉全級、取消收藏篩選或改關鍵字。</small>
          <button
            className="outline"
            onClick={() => {
              level('all')
              search('')
              filter(false)
              chapter('')
            }}
          >
            すべて表示
          </button>
        </div>
      )}
      <div className="grid2 vocabularyGrid">
        {list.slice(0, count).map((c) => (
          <Item key={c.key} c={c} />
        ))}
      </div>
      {count < list.length && (
        <button className="outline moreBank" onClick={() => more(count + 24)}>
          もっと見る <ChevronDown size={16} />
        </button>
      )}
    </SchoolPage>
  )
}
function taskTitle(t, notes) {
  if (isNoteMode(t.mode)) return notes.find((n) => n.id === t.id)?.jp
  const c = cards[t.id]
  return c.text || c.pattern || byUnit[c.unit]?.name || 'おやつ屋さん'
}
export function Memory({ tab }) {
  const { profile: p, day, go, train } = useApp()
  const [limit, show] = useState(16)
  const s = p.school
  const list = dueList(p, day),
    weak = weakItems(p)
  const travel = due(p, day)
  const rank = Object.values(s.memory)
  const future = rank
    .filter((m) => m.due > day)
    .map((m) => m.due)
    .sort()[0]
  const section = ['weak', 'saved'].includes(tab) ? tab : 'due'
  const tasks = section === 'weak' ? weak : list
  const saved = section === 'saved',
    n = saved ? s.liked.length : tasks.length
  return (
    <SchoolPage className="studyMid">
      <Return to="learn">教室</Return>
      <Topline title="おさらい手帳" icon={0} sub="答錯即日重溫，答啱後隔 1、3、7、14 日再練。" />
      <div className="sPanel memoryStats">
        <div>
          <b>{rank.length}</b>
          <small>練習した項目</small>
        </div>
        <div>
          <b>{rank.filter((m) => m.rank >= 3).length}</b>
          <small>7日以上の間隔</small>
        </div>
        <div>
          <b>{future ? future.slice(5).replace('-', '/') : '—'}</b>
          <small>次の予定</small>
        </div>
      </div>
      <div className="studyTabs">
        {[
          ['due', '今日', list.length],
          ['weak', '苦手', weak.length],
          ['saved', '保存', s.liked.length],
        ].map(([k, label, count]) => (
          <button key={k} aria-pressed={section === k} onClick={() => go('memory/' + k)}>
            {label} {count}
          </button>
        ))}
      </div>
      <p className="sHint" lang="zh-HK">
        {saved
          ? '喺生字、句子同讀解按書籤，之後可以隨機重練。'
          : section === 'weak'
            ? '曾經答錯，未去到相隔七日重溫嘅項目。'
            : '每種技能分開計。揭卡記得意思，唔會取消聽力或口講。'}
      </p>
      {n > 0 && (
        <button
          className="primary wideAction"
          onClick={() => train(saved ? 'favorite' : section === 'weak' ? 'wrong' : 'review')}
        >
          まとめて練習 ・ {Math.min(10, n)} 問 <ArrowRight size={17} />
        </button>
      )}
      {!n ? (
        <div className="sBlank">
          <Art n={saved ? 1 : 15} />
          <b>{saved ? 'お気に入りはまだありません' : '今はおさらいなし！'}</b>
          <button className="outline" onClick={() => go('words')}>
            単語帳へ
          </button>
        </div>
      ) : (
        <div className="schoolStack">
          {saved
            ? s.liked.slice(0, limit).map((id) => {
                const c = cards[id]
                return c.example || c.pattern ? (
                  <Item c={c} key={id} />
                ) : (
                  <div className="row" key={id}>
                    <LinkBox
                      art={id.endsWith('l') ? 4 : 5}
                      title={c.text || byUnit[c.unit]?.name || 'おやつ屋さん'}
                      sub={
                        c.level +
                        ' ・ ' +
                        (c.prop !== undefined
                          ? '聞き込み'
                          : c.word
                            ? '動詞の変身'
                            : id.endsWith('l')
                              ? '聴解'
                              : '読解')
                      }
                      onClick={() =>
                        train('favorite', c.level, [
                          task(
                            c.prop !== undefined
                              ? 'clue'
                              : c.word
                                ? 'verb'
                                : c.tray
                                  ? 'order'
                                  : id.endsWith('l')
                                    ? 'listen'
                                    : 'read',
                            id,
                          ),
                        ])
                      }
                    />
                    <Keep c={c} />
                  </div>
                )
              })
            : tasks.slice(0, limit).map((t) => (
                <button
                  className="sPanel dueTask"
                  key={keyOf(t)}
                  onClick={() => train('review', s.grade, [t])}
                >
                  <span className="skillPill">{modes[t.mode]}</span>
                  <span className="studyLinkBody">
                    <b>{taskTitle(t, s.notes)}</b>
                    <small>
                      {isNoteMode(t.mode) ? '自分のカード' : cards[t.id].level}　
                      {t.rank === 0
                        ? 'もう一度'
                        : t.due <= day
                          ? '復習日'
                          : t.due.slice(5).replace('-', '/')}{' '}
                      · ミス {t.misses}
                    </small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))}
          {n > limit && (
            <button className="outline" onClick={() => show(limit + 24)}>
              もっと見る
            </button>
          )}
        </div>
      )}
      {travel.length > 0 && (
        <LinkBox
          className="tripReview"
          art={11}
          title="旅の復習"
          sub={travel.length + ' 件'}
          onClick={() => go('review')}
        />
      )}
    </SchoolPage>
  )
}
