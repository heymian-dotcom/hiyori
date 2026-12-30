import { readFileSync, writeFileSync } from 'node:fs'
import { scenes, plain, cities } from '../src/content.js'
const file = new URL('../member/functions/itinerary.json', import.meta.url)
const slim = scenes.map((s) => [
  s.id,
  {
    level: s.level,
    place: cities[s.city] + '・' + plain(s.location),
    host: s.host,
    topic: s.title,
    goal: s.goal,
    first: plain(s.lines[0].jp),
  },
])
const canonical = JSON.stringify(Object.fromEntries(slim), null, 2) + '\n'
if (process.argv.includes('--write')) writeFileSync(file, canonical)
else if (readFileSync(file, 'utf8') !== canonical)
  throw Error('Run node travel/scripts/member-catalog.js --write')
