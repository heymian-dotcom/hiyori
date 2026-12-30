import { norm } from './course.js'

const limit = 300
export const isNoteMode = (mode) => mode === 'mine' || mode === 'mineWrite'
const clean = (text, n = 120) =>
  typeof text === 'string' && text.length <= n && text === text.trim() && !/[\u0000-\u001f]/u.test(text)
export const validNote = (n) =>
  !!n &&
  typeof n.id === 'string' &&
  /^n\d{1,15}$/.test(n.id) &&
  ['jp', 'kana', 'zh'].every((k) => clean(n[k])) &&
  !!n.jp &&
  !!n.zh &&
  (n.deck === undefined || clean(n.deck, 32))

// Classroom input is plain text. Never send a student's own notes to a speech service.
export function noteReading(note) {
  const s = norm(note.kana || note.jp)
  return /^[ぁ-ゖー]{1,40}$/u.test(s) ? s : ''
}
function row(raw, deck) {
  return {
    jp: raw.jp.trim(),
    kana: (raw.kana || '').trim(),
    zh: raw.zh.trim(),
    ...(deck?.trim() ? { deck: deck.trim() } : {}),
  }
}
const fingerprint = (n) => JSON.stringify([n.jp.normalize('NFKC'), n.zh.normalize('NFKC')])
function duplicate(list, n) {
  return list.some((b) => fingerprint(n) === fingerprint(b))
}

export function parseList(text, deck, existing) {
  const items = [],
    errors = []
  const used = new Set(existing.map(fingerprint))
  for (const [i, line] of text.split(/\r\n|\r|\n/).entries()) {
    if (!line.trim()) continue
    if (items.length + existing.length >= limit) {
      errors.push('加埋現有卡，最多 300 張。')
      break
    }
    // Preserve empty spreadsheet cells, including a blank reading in the middle.
    const fields = line.split(line.includes('\t') ? '\t' : /[|｜]/)
    const parsed = row(
      { jp: fields[0], kana: fields.length === 3 ? fields[1] : '', zh: fields.at(-1) },
      deck,
    )
    const key = fingerprint(parsed)
    if (![2, 3].includes(fields.length) || !validNote({ id: 'n0', ...parsed }))
      errors.push('第 ' + (i + 1) + ' 行要有日文同意思，每欄最多 120 字。')
    else if (used.has(key)) errors.push('第 ' + (i + 1) + ' 行嘅日文同意思已經有喇。')
    else {
      items.push(parsed)
      used.add(key)
    }
  }
  return { items, errors }
}
function append(p, rows, stamp) {
  const seen = new Set(p.school.notes.map((n) => n.id))
  if (rows.length < 1 || rows.length + seen.size > limit) throw Error('capacity')
  const fresh = rows.map((item) => {
    while (seen.has('n' + stamp)) stamp++
    const note = { ...item, id: 'n' + stamp++ }
    if (!validNote(note)) throw Error('note')
    seen.add(note.id)
    return note
  })
  return { ...p, school: { ...p.school, notes: [...fresh, ...p.school.notes] } }
}
export function saveList(p, text, deck, stamp = Date.now()) {
  const { errors, items } = parseList(text, deck, p.school.notes)
  if (errors.length) throw Error('rows')
  return append(p, items, stamp)
}
export function addNote(p, raw, stamp = Date.now()) {
  const note = row(raw, raw.deck)
  if (duplicate(p.school.notes, note)) throw Error('duplicate')
  return append(p, [note], stamp)
}
function forget(s, id) {
  const memory = { ...s.memory }
  delete memory[id + '.mine']
  delete memory[id + '.mineWrite']
  const work = s.work?.steps.some((t) => t.id === id) ? null : s.work
  return { ...s, memory, work }
}
export function removeNote(p, id) {
  return { ...p, school: { ...forget(p.school, id), notes: p.school.notes.filter((n) => n.id !== id) } }
}
export function editNote(p, id, raw) {
  const note = { ...row(raw, raw.deck), id },
    s = p.school
  const old = s.notes.find((n) => n.id === id)
  if (
    !old ||
    !validNote(note) ||
    duplicate(
      s.notes.filter((n) => n.id !== id),
      note,
    )
  )
    throw Error('note')
  const contentChanged = ['jp', 'kana', 'zh'].some((k) => note[k] !== old[k])
  return {
    ...p,
    school: {
      ...(contentChanged ? forget(s, id) : s),
      notes: s.notes.map((n) => (n.id === id ? note : n)),
    },
  }
}
