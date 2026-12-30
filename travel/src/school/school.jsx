import { Theater } from './theater'
import { Detective, Investigation } from './detective'
import { useApp } from '../ui'
import { Notes } from './notes'
import { Dojo } from './dojo-page'
import { Home, Collection } from './home'
import { Learn, Lesson, Library, Memory } from './learn'
import { Session } from './practice'
import { ExamHub, Exam, Score } from './jlpt'
import { Games, Board } from './games'
import { Album, ChallengeRoom, LunchRoom } from './festival'
import { byUnit } from './course'

export function School({ section, id, extra }) {
  const { profile: p } = useApp(),
    u = Object.hasOwn(byUnit, id) ? byUnit[id] : null
  const report = section === 'score' ? p.school.history.find((r) => String(r.start) === id) : null
  switch (section) {
    case 'theater':
      return <Theater />
    case 'detective':
      return <Detective />
    case 'dojo':
      return <Dojo />
    case 'cafe':
      return <LunchRoom />
    case 'duel':
      return <ChallengeRoom id={id} date={extra} />
    case 'sweets':
      return <Album />
    case 'games':
      return <Games />
    case 'hunt':
    case 'match':
      return <Board hunt={section === 'hunt'} />
    case 'jlpt':
      return <ExamHub />
    case 'exam':
      return p.school.test ? <Exam t={p.school.test} /> : <ExamHub />
    case 'score':
      return report ? <Score report={report} /> : <ExamHub />
    case 'collection':
      return <Collection />
    case 'learn':
      return <Learn tab={id} />
    case 'lesson':
      return u ? <Lesson u={u} /> : <Learn />
    case 'words':
    case 'patterns':
      return <Library patterns={section === 'patterns'} u={u} />
    case 'memory':
      return <Memory tab={id} />
    case 'notes':
      return <Notes />
    case 'session':
      return p.school.work?.inn ? (
        <Investigation w={p.school.work} />
      ) : p.school.work ? (
        <Session />
      ) : (
        <Learn />
      )
    default:
      return <Home />
  }
}
