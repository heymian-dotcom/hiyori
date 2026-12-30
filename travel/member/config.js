import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// This is the Firebase Web App identifier that Firebase publishes to browsers.
// Paid credentials, grant signing keys and arbitrary endpoint URLs cannot be injected here.
export function webConfig(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    Object.keys(input).sort().join(',') !== 'apiKey,appId,projectId' ||
    typeof input.apiKey !== 'string' ||
    !/^AIza[A-Za-z0-9_-]{35}$/.test(input.apiKey) ||
    typeof input.appId !== 'string' ||
    !/^1:\d{5,24}:web:[a-f0-9]{10,64}$/.test(input.appId) ||
    typeof input.projectId !== 'string' ||
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(input.projectId)
  ) {
    throw new Error('Invalid Firebase Web config. Only apiKey, appId and projectId are allowed.')
  }
  const { projectId, apiKey, appId } = input
  return { projectId, apiKey, appId, authDomain: projectId + '.firebaseapp.com' }
}
export function membership(enabled) {
  const file = process.env.TRAVEL_WEB_CONFIG || new URL('./web.json', import.meta.url)
  const config = enabled ? webConfig(JSON.parse(readFileSync(file, 'utf8'))) : null
  const target = fileURLToPath(new URL(config ? './client.jsx' : '../src/member.jsx', import.meta.url))
  return { target, config }
}
