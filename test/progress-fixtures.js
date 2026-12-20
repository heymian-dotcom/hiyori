// Produce real saved games from the course engine for both JS and Python validators.
import { calls, completeCall } from '../src/calls.js'
import { lessons, stages, turns } from '../src/course.js'
import { endings } from '../src/senpai.js'
import { advance, caseAction, readingDeck, usageDeck } from '../src/field.js'
import {
  claim,
  completeProposal,
  emptyProfile,
  finish,
  readingRound,
  reviewDeck,
  startRound,
  usageRound,
} from '../src/study.js'

export function* gameStates() {
  const today = '2026-02-01'
  let p = {
    ...emptyProfile(),
    level: 'N4',
    studyTopic: 'finance',
    dailyTarget: 50,
    avatar: 'pin-tokyo',
    speaker: 'Iris',
    speed: 1.15,
  }
  yield p
  for (const l of lessons) {
    let r = startRound('lesson', l.turns, l.number, true)
    if (l.number === 1) r.classroom = true
    yield { ...p, record: r }
    while (r.at < r.steps.length) {
      const step = r.steps[r.at]
      if (step.mode === 'order') {
        const input = caseAction(r, 'add', step.order[0])
        yield { ...p, record: input }
      } else if (step.mode === 'read') {
        yield { ...p, record: caseAction(r, 'choose', 1) }
      }
      r = advance(r, true)
    }
    p = finish(p, r, today)
    if (l.meeting) p = completeProposal(p, today, l.number)
    yield p
  }
  for (const key of Object.keys(calls)) {
    p = completeCall(p, key, [true, false, true], today)
    yield { ...p, callProgress: { [key]: [true, false] } }
  }
  p = claim({ ...p, saved: turns.map((t) => t.id) }, today)
  for (const kind of ['listen', 'reply', 'speak', 'order', 'ending', 'flash']) {
    const t = kind === 'ending' ? turns.find((item) => endings[item.id]) : lessons[54].turns[0]
    const round = startRound(kind, [t])
    yield { ...p, record: round }
    if (kind === 'reply') yield { ...p, record: caseAction(round, 'choose', 2) }
    if (kind === 'order') yield { ...p, record: caseAction(round, 'add', 1) }
    yield finish(p, advance(round, false), today)
  }
  for (const level of stages) {
    const base = { ...p, level }
    const drills = ['grammar', 'listen', 'flash', 'speak'].map((k) =>
      startRound(k, reviewDeck(base, today, k)),
    )
    drills.push(readingRound(readingDeck(base, today)), usageRound(usageDeck(base, today)))
    for (let r of drills) {
      while (r.at < r.steps.length) {
        yield { ...base, record: r }
        r = advance(r, false)
      }
      yield finish(base, r, today)
    }
  }
}
