import { useState } from 'react'
import {
  ChevronDown,
  Plus,
  Trash2,
  Pencil,
  ClipboardPaste,
  Layers,
  Search,
  TextCursorInput,
  Check,
  Play,
} from 'lucide-react'
import { useApp, Dialog } from '../ui'
import { norm } from './course'
import { sample, task } from './questions'
import { addNote, editNote, noteReading, parseList, removeNote, saveList } from './notebook'
import { Art, Return, SchoolPage, Topline, Resume } from './common'

const fields = [
  ['jp', '日本語', '例　黒板'],
  ['kana', '読み方（任意）', 'こくばん'],
  ['zh', '意思・提示', '黑板'],
]
const example = '黒板｜こくばん｜黑板\n鉛筆｜えんぴつ｜鉛筆\nお元気ですか。｜你好嗎？'
function Editor({ item, bulk, decks, finish, cancel, defaultDeck }) {
  const { profile: p } = useApp(),
    s = p.school
  const [draft, edit] = useState(item || { jp: '', kana: '', zh: '' })
  const [deck, setDeck] = useState(item?.deck || defaultDeck)
  const [error, warn] = useState(''),
    [text, type] = useState('')
  const { items, errors } = parseList(text, deck, s.notes)
  const written = items.filter(noteReading).length
  const changed = item && fields.some(([k]) => item[k] !== draft[k].trim())
  function submit(e) {
    e.preventDefault()
    try {
      const n = { ...draft, deck }
      if (bulk) finish(saveList(p, text, deck), deck, items.length + ' 枚追加しました')
      else if (item) finish(editNote(p, item.id, n), deck, 'カードを更新しました')
      else finish(addNote(p, n), deck, 'カードを追加しました')
    } catch {
      warn('日文同意思必須填寫，請檢查有冇重複。每欄最多 120 字，上限 300 張。')
    }
  }
  return (
    <form className="noteForm" onSubmit={submit}>
      <label>
        グループ（任意）
        <input
          placeholder="例　火曜クラス・第 3 課"
          value={deck}
          list="noteGroups"
          onChange={(e) => setDeck(e.target.value)}
          maxLength={32}
          autoComplete="off"
        />
      </label>
      <datalist id="noteGroups">
        {decks.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      {bulk ? (
        <>
          <label>
            単語リスト
            <textarea
              rows={5}
              value={text}
              maxLength={120000}
              placeholder={example}
              onChange={(e) => {
                type(e.target.value)
                warn('')
              }}
              spellCheck="false"
            />
          </label>
          <p className="sHint" lang="zh-HK">
            每行一張「日文｜假名｜意思」或「日文｜意思」。可以直接貼試算表嘅兩欄或三欄。
          </p>
          {errors.length > 0 ? (
            <div role="alert" lang="zh-HK">
              {errors.slice(0, 3).map((s) => (
                <p key={s}>{s}</p>
              ))}
              {errors.length > 3 && <small>另有 {errors.length - 3} 行要修改。</small>}
            </div>
          ) : (
            items.length > 0 && (
              <div className="pastePreview">
                <b>
                  {items.length} 枚 ・ 書き取り {written} 枚
                </b>
                {items.slice(0, 3).map((n, i) => (
                  <div key={i}>
                    {n.jp} {n.kana && '（' + n.kana + '）'} · {n.zh}
                  </div>
                ))}
                {items.length > 3 && <small>ほか {items.length - 3} 枚</small>}
              </div>
            )
          )}
        </>
      ) : (
        fields.map(([k, label, placeholder]) => (
          <label key={k}>
            {label}
            <input
              value={draft[k]}
              onChange={(e) => {
                edit({ ...draft, [k]: e.target.value })
                warn('')
              }}
              maxLength={120}
              required={k !== 'kana'}
              placeholder={placeholder}
              autoComplete="off"
            />
          </label>
        ))
      )}
      <p className="sHint" lang="zh-HK">
        填假名可以練默書。卡片只儲喺呢個瀏覽器同你下載嘅備份，冇合成語音。請勿填寫私隱資料。
      </p>
      {changed && (
        <p className="sHint" lang="zh-HK">
          更改內容會重新安排呢張卡嘅重溫。
          {s.work?.steps.some((t) => t.id === item.id) && '含有呢張卡嘅練習會結束。'}
        </p>
      )}
      {error && (
        <p role="alert" lang="zh-HK">
          {error}
        </p>
      )}
      <button className="primary" disabled={bulk && (!items.length || errors.length > 0)} type="submit">
        {item ? <Check size={18} /> : <Plus size={18} />}
        {item ? '変更を保存' : bulk ? items.length + ' 枚を追加' : 'カードを追加'}
      </button>
      <button className="sPlain" type="button" onClick={cancel}>
        キャンセル
      </button>
    </form>
  )
}
export function Notes() {
  const { profile: p, update, train, notify } = useApp()
  const s = p.school
  const [erase, confirm] = useState(null),
    [open, reveal] = useState(null),
    [edit, set] = useState(null)
  const [deck, select] = useState(''),
    [find, search] = useState(''),
    [limit, show] = useState(20)
  const decks = [...new Set(s.notes.map((n) => n.deck).filter(Boolean))]
  const list = s.notes.filter(
    (n) => (!deck || deck === n.deck) && norm([n.jp, n.kana, n.zh].join(' ')).includes(norm(find)),
  )
  const written = list.filter(noteReading)
  function finish(next, name, message) {
    update(next)
    select(name.trim())
    search('')
    show(20)
    set(null)
    notify(message)
  }
  function practice(items, mode) {
    // Prefer new cards and the weakest skill in the selected class.
    const rank = (n) => s.memory[n.id + '.' + mode]?.rank ?? -1
    const tasks = sample(items)
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 10)
      .map((n) => task(mode, n.id))
    train('notes', s.grade, tasks)
  }
  return (
    <SchoolPage className="studyMid">
      <Return to="learn">教室</Return>
      <Topline icon={0} title="マイカード" sub="上堂抄低嘅詞同句子，返屋企分組翻卡、練默書。" />
      <Resume />
      <div className="sPanel noteHead">
        <div className="row spread">
          <b>カードを作る</b>
          <small>{s.notes.length} / 300 枚</small>
        </div>
        <div className="noteButtons">
          <button className="outline" disabled={s.notes.length >= 300} onClick={() => set('one')}>
            <Plus size={18} />1 枚ずつ
          </button>
          <button className="primary" disabled={s.notes.length >= 300} onClick={() => set('list')}>
            <ClipboardPaste size={18} />
            まとめて追加
          </button>
        </div>
        <small lang="zh-HK">支援直接貼上試算表，每行一張卡。資料只存喺本機。</small>
      </div>
      {!s.notes.length ? (
        <div className="sBlank classDemo">
          <Art n={1} size={84} />
          <b>最初のカードを作ろう</b>
          <p lang="zh-HK">輸入一個詞、讀音同意思，試吓用廣東話提示講返句日文。</p>
          <div>
            黒板 <i>こくばん</i> 黑板
          </div>
          <button className="sPlain" onClick={() => set('list')}>
            リストを貼り付ける <ClipboardPaste size={17} />
          </button>
        </div>
      ) : (
        <>
          <div className="sTitle">
            <h2>練習する</h2>
            <b>{list.length} 枚</b>
          </div>
          <div className="noteFilter">
            <div className="sSearch">
              <Search size={17} />
              <input
                type="search"
                aria-label="カードを検索"
                placeholder="検索"
                value={find}
                onChange={(e) => {
                  search(e.target.value)
                  show(20)
                }}
              />
            </div>
            <select
              aria-label="グループ"
              value={deck}
              onChange={(e) => {
                select(e.target.value)
                show(20)
              }}
            >
              <option value="">全グループ</option>
              {decks.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="noteButtons">
            <button className="primary" disabled={!list.length} onClick={() => practice(list, 'mine')}>
              <Layers size={17} />
              暗記 ・ {Math.min(10, list.length)}
            </button>
            <button
              className="outline"
              disabled={!written.length}
              onClick={() => practice(written, 'mineWrite')}
            >
              <TextCursorInput size={17} />
              書き取り ・ {Math.min(10, written.length)}
            </button>
          </div>
          <p className="sHint" lang="zh-HK">
            每次最多 10 題，優先練新卡同弱項。填咗假名讀音或者全假名嘅卡可以默書，讀音限 40 字。
          </p>
          {!list.length && (
            <button
              className="sPlain"
              onClick={() => {
                search('')
                select('')
              }}
            >
              すべて表示
            </button>
          )}
          <div className="schoolStack">
            {list.slice(0, limit).map((n) => (
              <div className="sPanel myNote" key={n.id}>
                <button aria-expanded={open === n.id} onClick={() => reveal(open === n.id ? null : n.id)}>
                  <span>
                    {n.deck && <small>{n.deck}</small>}
                    {n.jp}
                    {open === n.id && (
                      <>
                        <small>{n.kana}</small>
                        <small lang="zh-HK">{n.zh}</small>
                      </>
                    )}
                  </span>
                  <ChevronDown size={16} />
                </button>
                <button
                  className="round"
                  aria-label="このカードを練習"
                  onClick={() => train('notes', s.grade, [task('mine', n.id)])}
                >
                  <Play size={16} />
                </button>
                <button className="round" aria-label="カードを編集" onClick={() => set(n)}>
                  <Pencil size={16} />
                </button>
                <button className="round" aria-label="カードを削除" onClick={() => confirm(n)}>
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          {list.length > limit && (
            <button className="outline moreBank" onClick={() => show(limit + 20)}>
              もっと見る
            </button>
          )}
        </>
      )}
      {edit && (
        <Dialog
          title={edit === 'one' ? 'カードを作る' : edit === 'list' ? 'まとめて追加' : 'カードを編集'}
          close={() => set(null)}
        >
          <Editor
            item={edit.id ? edit : null}
            bulk={edit === 'list'}
            decks={decks}
            defaultDeck={deck}
            finish={finish}
            cancel={() => set(null)}
          />
        </Dialog>
      )}
      {erase && (
        <Dialog title="このカードを消しますか？" close={() => confirm(null)}>
          <p className="deletingNote">{erase.jp}</p>
          <p lang="zh-HK">
            呢張卡同佢嘅重溫記錄會被刪除。
            {s.work?.steps.some((t) => t.id === erase.id) && '含有呢張卡嘅練習會結束，其他卡嘅記錄保留。'}
          </p>
          <div className="row">
            <button className="outline" onClick={() => confirm(null)}>
              キャンセル
            </button>
            <button
              className="primary"
              onClick={() => {
                if (deck && !s.notes.some((n) => n.deck === deck && n.id !== erase.id)) select('')
                update(removeNote(p, erase.id))
                confirm(null)
              }}
            >
              削除する
            </button>
          </div>
        </Dialog>
      )}
    </SchoolPage>
  )
}
