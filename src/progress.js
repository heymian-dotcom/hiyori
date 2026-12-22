import { emptyProfile, studyTopics, dailyTargets, skillNames, studioKinds } from './study.js'
import { stepSize } from './core/index.js'
import { kanaIds } from './kana.js'
import { stages, lessons, turns } from './course.js'
import { calls } from './calls.js'
import { endings } from './senpai.js'

export const avatars = ['shiba', 'pin-port', 'pin-press', 'pin-n1', 'pin-tokyo', 'Amanda', 'Iris']
export const speakers = ['Amanda', 'Iris']
export const legacyKey = 'hiyori-v1'
export const guestKey = 'hiyori-guest-v2'
export const cleanName = (value) => value.normalize('NFKC').trim()
export const validName = (name) => /^[\p{L}\p{N}._-]{2,24}$/u.test(name) && /[\p{L}\p{N}]/u.test(name)
export const validPassword = (value) =>
  [...value.trim()].length >= 10 && [...value].length <= 128 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(value)
const ids = new Map(turns.map((item) => [item.id, item]))
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const integer = (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1_000_000_000
const date = (x) =>
  typeof x === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  !x.startsWith('0000') &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x
const only = (value, fields) => isObject(value) && Object.keys(value).every((key) => fields.includes(key))
const lessonKey = (key) => String(Number(key)) === key && lesson(Number(key))
const bool = (x) => typeof x === 'boolean'
const lesson = (x) => integer(x) && x > 0 && !!lessons[x - 1]
const list = (values, check, limit = 5000) =>
  Array.isArray(values) && values.length <= limit && values.every(check)
const check = (ok) => {
  if (!ok) throw Error('invalid_progress')
}

function checkRound(r) {
  const allowed = {
    lesson: ['listen', 'reply', 'speak', 'read', 'order', 'blank', 'match'],
    grammar: ['listen', 'ending'],
    read: ['read'],
    usage: ['usage'],
    flash: ['flash'],
    speak: ['speak'],
    listen: ['listen'],
    reply: ['reply'],
    order: ['order'],
    ending: ['ending'],
    blank: ['blank'],
    match: ['match'],
  }
  check(
    only(r, [
      'kind',
      'lesson',
      'hard',
      'steps',
      'at',
      'selected',
      'answers',
      'classroom',
      'assist',
      'input',
      'misses',
    ]) &&
      typeof r.kind === 'string' &&
      Object.hasOwn(allowed, r.kind),
  )
  for (const k of ['classroom', 'assist', 'hard']) check(r[k] === undefined || bool(r[k]))
  check(r.kind === 'lesson' ? lesson(r.lesson) : r.lesson === null)
  check(
    list(
      r.steps,
      (s) => {
        const t = ids.get(s?.id)
        if (
          !t ||
          !only(s, ['id', 'mode', 'order']) ||
          !allowed[r.kind].includes(s.mode) ||
          (r.lesson && r.lesson !== t.number)
        )
          return false
        const size = {
          order: t.chunks?.length,
          read: lessons[t.number - 1].reading?.choices?.length,
          usage: t.usage?.choices?.length,
          ending: endings[t.id]?.length,
          listen: 3,
          speak: 3,
          reply: 3,
          flash: 3,
          blank: t.core && 3,
          match: t.core && stepSize(t, 'match'),
        }[s.mode]
        return size && list(s.order, (v) => integer(v) && v < size, size) && new Set(s.order).size === size
      },
      50,
    ),
  )
  check(integer(r.at) && !!r.steps[r.at] && list(r.answers, bool, 50) && r.answers.length === r.at)
  const choices = r.steps[r.at].order
  check(r.selected === null || choices.includes(r.selected))
  for (const k of ['input', 'misses']) check(r[k] === undefined || list(r[k], (n) => choices.includes(n), 12))
}

export function profileData(source) {
  check(isObject(source) && integer(source.xp) && stages.includes(source.level))
  const p = emptyProfile()
  // Whitelist game fields. No component state, microphone data or login data belongs in a save.
  for (const key of [
    ...Object.keys(p),
    'proposals',
    'skillMemory',
    'speed',
    'studyTopic',
    'dailyTarget',
    'speaker',
    'avatar',
    'kana',
    'ai',
  ]) {
    if (Object.hasOwn(source, key)) p[key] = source[key]
  }
  check(
    integer(p.rounds) &&
      list(p.saved, (id) => ids.has(id), ids.size) &&
      list(p.done, lesson, lessons.length) &&
      list(p.gold, lesson, lessons.length),
  )
  for (const key of ['rewards', 'advancedDays', 'fileDays', 'dailyCases']) check(list(p[key], date))
  for (const key of ['done', 'saved', 'gold', 'rewards']) check(new Set(p[key]).size === p[key].length)
  const map = (obj, valid) =>
    check(
      isObject(obj) && Object.keys(obj).length <= 5000 && Object.entries(obj).every(([k, v]) => valid(k, v)),
    )
  map(p.days, (k, v) => date(k) && integer(v))
  map(
    p.calls,
    (k, v) =>
      Object.hasOwn(calls, k) && only(v, ['day', 'best']) && date(v.day) && integer(v.best) && v.best <= 3,
  )
  map(p.callProgress, (k, v) => Object.hasOwn(calls, k) && list(v, bool, 2))
  map(p.marks, (k, v) => lessonKey(k) && !!lessons[Number(k) - 1]?.meeting && integer(v) && v <= 3)
  if (p.kana !== undefined) map(p.kana, (k, v) => kanaIds.includes(k) && integer(v) && v <= 3)
  if (p.ai !== undefined)
    map(
      p.ai,
      (k, v) => studioKinds.includes(k) && only(v, ['day', 'count']) && date(v.day) && integer(v.count) && v.count > 0,
    )
  if (p.proposals !== undefined)
    map(p.proposals, (k, v) => lessonKey(k) && !!lessons[Number(k) - 1]?.meeting && date(v))
  map(
    p.files,
    (k, v) =>
      lessonKey(k) &&
      only(v, ['stars', 'gold', 'last']) &&
      integer(v.stars) &&
      v.stars <= 3 &&
      bool(v.gold) &&
      date(v.last),
  )
  for (const field of ['readings', 'usage', 'memory']) {
    map(
      p[field],
      (k, v) =>
        (field === 'readings' ? lessonKey(k) : ids.has(k)) &&
        only(v, ['rank', 'due', 'solved']) &&
        (v.solved === undefined || bool(v.solved)) &&
        integer(v.rank) &&
        v.rank <= 4 &&
        date(v.due),
    )
  }
  if (Object.hasOwn(p, 'skillMemory')) {
    map(p.skillMemory, (id, cards) => {
      if (!ids.has(id) || !isObject(cards) || !Object.keys(cards).length) return false
      return Object.entries(cards).every(
        ([mode, card]) =>
          Object.hasOwn(skillNames, mode) &&
          (mode !== 'order' || ids.get(id).chunks) &&
          (mode !== 'ending' || endings[id]) &&
          (!['blank', 'match'].includes(mode) || (ids.get(id).core && stepSize(ids.get(id), mode))) &&
          only(card, ['rank', 'due']) &&
          integer(card.rank) &&
          card.rank <= 4 &&
          date(card.due),
      )
    })
  }
  if (p.record !== null) checkRound(p.record)
  check(p.avatar === undefined || avatars.includes(p.avatar))
  check(p.speaker === undefined || speakers.includes(p.speaker))
  check(p.speed === undefined || [0.9, 1, 1.15].includes(p.speed))
  check(
    p.studyTopic === undefined ||
      (typeof p.studyTopic === 'string' && Object.hasOwn(studyTopics, p.studyTopic)),
  )
  check(p.dailyTarget === undefined || dailyTargets.includes(p.dailyTarget))
  return p
}

// What an earlier learning service can store. Format 1 has one review date for
// each conversation, format 2 one for each skill, and format 3 the N5 update.
// Used only until the owner upgrades, so the older parts keep syncing meanwhile.
const olderLessons = 78
export function forOlderService(p, format = 2) {
  const known = (id) => Number(String(id).split('-')[0]) <= olderLessons
  const keep = (map, test) => Object.fromEntries(Object.entries(map || {}).filter(([k, v]) => test(k, v)))
  const { kana, ai, skillMemory, ...rest } = p
  const single = ['reply', 'order', 'ending'].includes(p.record?.kind)
  const record = p.record?.steps.every((s) => known(s.id)) && !(single && format < 2) ? p.record : null
  const slim = {
    ...rest,
    level: p.level === 'N5' ? 'N4' : p.level,
    done: p.done.filter(known),
    saved: p.saved.filter(known),
    memory: keep(p.memory, known),
    ...(skillMemory && format > 1 && { skillMemory: keep(skillMemory, known) }),
    record,
  }
  const ordered = Object.fromEntries(Object.keys(p).flatMap((k) => (Object.hasOwn(slim, k) ? [[k, slim[k]]] : [])))
  return { profile: ordered, trimmed: JSON.stringify(ordered) !== JSON.stringify(p) }
}
// The oldest service that can keep all of this record.
export const recordFormat = (p) =>
  forOlderService(p, 1).trimmed ? (forOlderService(p, 2).trimmed ? 3 : 2) : 1

export function availableLegacy() {
  try {
    const db = JSON.parse(localStorage.getItem(legacyKey))
    const empty = emptyProfile()
    return speakers.filter(
      (s) =>
        db?.[s] && Object.entries(db[s]).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(empty[k])),
    )
  } catch {
    return []
  }
}

// Do not change an unprotected slot before the owner explicitly moves it and
// the destination acknowledges the entire snapshot. Keep the other slot intact.
export function legacySnapshot(name, storage = localStorage) {
  check(speakers.includes(name))
  const original = JSON.parse(storage.getItem(legacyKey))?.[name]
  const p = profileData(original)
  return {
    profile: { ...p, speaker: name, avatar: name },
    finish() {
      const db = JSON.parse(storage.getItem(legacyKey))
      if (JSON.stringify(db?.[name]) !== JSON.stringify(original)) throw Error('legacy_changed')
      storage.setItem(legacyKey, JSON.stringify({ ...db, [name]: emptyProfile() }))
    },
  }
}

// Serialize changes to each account. Never advance a revision on a failed
// request. A retry sends the unconfirmed snapshot first, then newer edits.
export function saveQueue(writer, changed, recovery) {
  let pending = null,
    next = null,
    running = null,
    failure = null,
    closed = false
  let checkpoint
  const keep = (profile) => {
    if (recovery) checkpoint = recovery.save(profile).catch(() => {})
  }
  async function drain() {
    while (!closed && (pending || next)) {
      if (!pending) {
        pending = next
        next = null
        keep(pending)
      }
      await writer(pending)
      pending = null
    }
  }
  function start() {
    if (closed || failure || running || (!pending && !next)) return
    changed('saving')
    running = drain()
      .catch(async (err) => {
        failure = err?.message || 'network'
        await checkpoint
      })
      .finally(() => {
        running = null
        if (closed) return
        if (failure) changed(failure)
        else if (pending || next) start()
        else {
          recovery?.clear()
          changed('saved')
        }
      })
  }
  return {
    put(profile) {
      if (closed) return
      next = profile
      if (running || failure) keep(profile)
      start()
    },
    async flush(retry = false) {
      if (retry) failure = null
      start()
      while (running) await running
      if (failure) {
        await checkpoint
        throw Error(failure)
      }
    },
    dirty() {
      return !!(pending || next || running)
    },
    discard() {
      if (recovery?.discard) recovery.discard()
      else recovery?.clear()
      this.close()
    },
    close() {
      closed = true
      next = null
      pending = null
    },
  }
}
