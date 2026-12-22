// How this device plays and explains things. Kept out of the learning record on
// purpose: a change applies at once, offline, and never waits for the cloud.
import { useSyncExternalStore } from 'react'

const key = 'hiyori-prefs-1'
export const speedRange = { min: 0.5, max: 1.5, step: 0.05 }
export const speedPresets = [0.5, 0.6, 0.75, 0.9, 1, 1.15, 1.3]
export const supportModes = ['auto', 'full', 'tap']
const initial = { speed: null, support: 'auto', romaji: false }
const listeners = new Set()

const validSpeed = (n) => typeof n === 'number' && n >= speedRange.min && n <= speedRange.max
export function readPrefs(raw) {
  try {
    const saved = JSON.parse(raw) || {}
    return {
      speed: validSpeed(saved.speed) ? saved.speed : null,
      support: supportModes.includes(saved.support) ? saved.support : 'auto',
      romaji: saved.romaji === true,
    }
  } catch {
    return initial
  }
}
function load() {
  try {
    return readPrefs(localStorage.getItem(key))
  } catch {
    return initial
  }
}
let current = load()
export const getPrefs = () => current
export function setPrefs(change) {
  current = readPrefs(JSON.stringify({ ...current, ...change }))
  try {
    localStorage.setItem(key, JSON.stringify(current))
  } catch {
    // Private browsing: the choice still lasts for this visit.
  }
  listeners.forEach((fn) => fn(current))
}
export function watchPrefs(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const usePrefs = () => useSyncExternalStore(watchPrefs, getPrefs, getPrefs)

export const roundSpeed = (n) =>
  Math.round(Math.min(speedRange.max, Math.max(speedRange.min, n)) * 20) / 20
// "Slow" always means slower than the learner's own setting.
export const slowSpeed = (base) => (base > 0.75 ? 0.75 : Math.max(0.4, Math.round(base * 16) / 20))
export const speedLabel = (n) => String(Math.round(n * 100) / 100) + '×'

// Beginners get the Chinese straight away. Others tap for it, unless they choose.
export const wantsChinese = (support, level) =>
  support === 'full' || (support === 'auto' && ['N5', 'N4'].includes(level))
