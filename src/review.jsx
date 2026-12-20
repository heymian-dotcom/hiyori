import React from 'react'
import { RotateCcw } from 'lucide-react'
import { dueSkills, skillNames, startRound } from './study'
import { useStudy } from './ui'

// Both the results and the notebook practise exactly the skill the learner tapped.
export function SkillReview({ items }) {
  const { p, today, start } = useStudy()
  const byMode = new Map()
  for (const t of items) {
    for (const mode of dueSkills(p, t, today)) {
      if (!byMode.has(mode)) byMode.set(mode, [])
      byMode.get(mode).push(t)
    }
  }
  if (!byMode.size) return null
  return (
    <div className="skillReview" role="group" aria-label="要復習">
      <b>要復習</b>
      {[...byMode].map(([mode, deck]) => (
        <button
          className="secondary"
          key={mode}
          data-skill={mode}
          onClick={() => start(startRound(mode, deck))}
        >
          <RotateCcw size={15} />
          {skillNames[mode]}
          {deck.length > 1 && ' · ' + deck.length}
        </button>
      ))}
    </div>
  )
}
