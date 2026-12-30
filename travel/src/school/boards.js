// The two arcade boards grade the first attempt only. Corrections within a
// round reveal the answer but leave the item in today's spaced-review queue.
import { words, norm } from './course.js'
import { sample } from './questions.js'

export const boardSize = 5
export function adjacent(a, b) {
  const x = (i) => i % boardSize,
    y = (i) => Math.floor(i / boardSize)
  return (
    [a, b].every((i) => Number.isInteger(i) && i >= 0 && i < boardSize ** 2) &&
    Math.abs(x(a) - x(b)) + Math.abs(y(a) - y(b)) === 1
  )
}
function trail(random) {
  // Start from a Hamiltonian snake, then reverse a segment whenever the endpoint
  // touches an earlier square. Every step keeps the route connected and unique.
  const route = Array.from(
    { length: 25 },
    (_, i) => i + (Math.floor(i / 5) % 2 === 1 ? 4 - 2 * (i % 5) : 0),
  )
  for (let i = 0; i < 70; i++) {
    if (random() < 0.5) route.reverse()
    const neighbors = route.slice(2).filter((j) => adjacent(route[0], j))
    if (neighbors.length) {
      const first = neighbors[Math.floor(random() * neighbors.length)]
      route.unshift(...route.splice(0, route.indexOf(first)).reverse())
    }
  }
  return route
}
export function newHunt(level, random = Math.random) {
  const pool = sample(
    words.filter(
      (w) =>
        w.level === level &&
        norm(w.text) !== norm(w.reading) &&
        w.reading.length > 1 &&
        w.reading.length <= 6,
    ),
    undefined,
    random,
  )
  const route = trail(random)
  const fillers = pool.flatMap((w) => [...norm(w.reading)])
  const tiles = route.map(() => fillers[Math.floor(random() * fillers.length)])
  const targets = []
  for (const c of pool) {
    const text = norm(c.reading)
    if (targets.some((t) => t.text === text)) continue
    const cells = route.splice(0, text.length)
    if (random() < 0.5) cells.reverse()
    cells.forEach((spot, i) => (tiles[spot] = text[i]))
    targets.push({ id: c.key, text, cells })
    if (targets.length === 4) break
  }
  if (targets.length < 4) throw Error('level')
  return { targets, tiles }
}
export function trace(path, cell) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= 25 || path.at(-1) === cell) return path
  if (cell === path.at(-2)) return path.slice(0, -1)
  if (path.includes(cell) || (path.length && !adjacent(path.at(-1), cell))) return path
  return [...path, cell]
}
export const tracedText = (tiles, path) => path.map((cell) => tiles[cell]).join('')
export function newMatch(level, random = Math.random) {
  const pool = sample(
    words.filter((w) => w.level === level),
    12,
    random,
  )
  if (pool.length < 12) throw Error('level')
  return [0, 4, 8].map((i) => {
    const left = pool.slice(i, i + 4).map((w) => w.key)
    const right = sample(left, 4, random)
    if (right.every((k, n) => k === left[n])) right.push(right.shift())
    return [left, right]
  })
}
export function boardHit(b, id, solved, unit = 100) {
  const first = !Object.hasOwn(b.tries, id)
  const tries = first ? { ...b.tries, [id]: solved } : b.tries
  const chain = solved && first ? b.chain + 1 : 0
  return {
    ...b,
    tries,
    chain,
    best: Math.max(chain, b.best),
    points: b.points + (solved ? (first ? unit + 10 * (chain - 1) : 20) : 0),
  }
}
export const newBoard = () => ({ tries: {}, chain: 0, best: 0, points: 0 })
