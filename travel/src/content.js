import tokyo from './data/tokyo.js'
import osaka from './data/osaka.js'
import { parse } from './data/parse.js'
export { cities, levels, plain, kana, parts } from './data/parse.js'
export const scenes = [...parse(tokyo), ...parse(osaka)]
export const index = Object.fromEntries(scenes.map((s) => [s.id, s]))
export const routeList = (city, level) => scenes.filter((s) => s.city === city && s.level === level)
