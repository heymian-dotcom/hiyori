// Web Crypto keys and decrypted content live only in the open game.
// Each save gets a new IV. Passwords never enter storage, a URL or an export.
import { cleanName, forOlderService, profileData, validName, validPassword } from './progress.js'

const format = 'hiyori-personal-1'
const skillFormat = 'hiyori-personal-2'
// Kana, step lessons and AI days. An older page would silently drop them.
const stepFormat = 'hiyori-personal-3'
// Keep the old storage key. Readers that discard new fields must not open upgraded saves.
const prefix = format + ':'
const encode = (s) => new TextEncoder().encode(s)
const random = (size) => crypto.getRandomValues(new Uint8Array(size))
const base64 = (value) => {
  let str = ''
  const bytes = new Uint8Array(value)
  for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(str)
}
const binary = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
const aad = (id, version = format) => encode(version + ':' + id)
const keyId = async (name) =>
  base64(await crypto.subtle.digest('SHA-256', aad(cleanName(name).toLowerCase())))
const fail = (reason) => {
  throw Error(reason)
}
async function derive(password, salt) {
  if (!validPassword(password)) fail('invalid_registration')
  const base = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function seal(key, name, salt, id, profile, sync) {
  const iv = random(12)
  const data = profileData(profile)
  const version = forOlderService(data).trimmed
    ? stepFormat
    : sync || data.skillMemory || ['reply', 'order', 'ending'].includes(data.record?.kind)
      ? skillFormat
      : format
  const body = encode(JSON.stringify({ name, profile: data, sync }))
  const value = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(id, version) },
    key,
    body,
  )
  return JSON.stringify({ format: version, id, salt: base64(salt), iv: base64(iv), value: base64(value) })
}

async function unseal(raw, password) {
  try {
    if (typeof raw !== 'string' || raw.length > 1_000_000) fail('invalid_backup')
    const data = JSON.parse(raw)
    const salt = binary(data.salt),
      iv = binary(data.iv)
    if (![format, skillFormat, stepFormat].includes(data.format) || salt.length !== 16 || iv.length !== 12)
      fail('invalid_backup')
    const key = await derive(password, salt)
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad(data.id, data.format) },
      key,
      binary(data.value),
    )
    const { name, profile, sync } = JSON.parse(new TextDecoder().decode(bytes))
    if (!validName(name) || data.id !== (await keyId(name))) fail('invalid_backup')
    return { name, profile: profileData(profile), key, salt, id: data.id, sync }
  } catch {
    fail('invalid_backup')
  }
}

function read(storage, key) {
  try {
    return storage.getItem(key)
  } catch {
    fail('storage')
  }
}
async function replace(storage, key, expected, raw) {
  const write = () => {
    if (read(storage, key) !== expected) fail(expected === null ? 'name_taken' : 'progress_changed')
    try {
      storage.setItem(key, raw)
    } catch {
      fail('storage')
    }
  }
  // Return a promise even when the storage check throws, so the web lock
  // is released after a failed duplicate signup or an offline conflict.
  if (globalThis.navigator?.locks?.request) await navigator.locks.request('hiyori-write', async () => write())
  else write()
}
function openLocal(storage, raw, { key, name, salt, id, profile }) {
  return {
    name,
    profile,
    kind: 'device',
    async save(p) {
      const updated = await seal(key, name, salt, id, p)
      await replace(storage, prefix + id, raw, updated)
      raw = updated
    },
    backup: () => raw,
  }
}

export function hasLocal() {
  try {
    return Object.keys(localStorage).some((name) => name.startsWith(prefix))
  } catch {
    return false
  }
}
export async function hasLocalFor(name) {
  if (!hasLocal() || !globalThis.crypto?.subtle) return false
  return read(localStorage, prefix + (await keyId(name))) !== null
}
export async function signupLocal(name, password, profile, storage = localStorage) {
  if (!globalThis.crypto?.subtle) fail('unsupported')
  name = cleanName(name)
  if (!validName(name)) fail('invalid_registration')
  const id = await keyId(name)
  const salt = random(16),
    key = await derive(password, salt)
  const raw = await seal(key, name, salt, id, profile)
  await replace(storage, prefix + id, null, raw)
  return openLocal(storage, raw, { key, name, salt, id, profile })
}
export async function loginLocal(name, password, storage = localStorage) {
  if (!globalThis.crypto?.subtle) fail('unsupported')
  const id = await keyId(name),
    raw = read(storage, prefix + id)
  let data
  try {
    data = await unseal(raw, password)
  } catch {
    fail('invalid_credentials')
  }
  if (data.id !== id) fail('invalid_credentials')
  return openLocal(storage, raw, data)
}
export async function restoreFile(raw, password) {
  const { name, profile } = await unseal(raw, password)
  return { name, profile }
}
export async function encryptBackup(name, password, profile) {
  if (!globalThis.crypto?.subtle) fail('unsupported')
  const salt = random(16)
  return seal(await derive(password, salt), name, salt, await keyId(name), profile)
}

// Each signed-in tab owns a separate pending save. Acknowledging one write must
// never remove another tab's work. Only a successful sign-in can offer recovery.
export async function openRecovery(name, password, origin, revision, storage = localStorage) {
  const id = await keyId(name)
  const scope = 'hiyori-sync-1:' + (await keyId(origin + '/' + name)) + ':'
  const slot = scope + base64(random(16))
  const previous = []
  const slots = Array.from({ length: storage.length }, (_, i) => storage.key(i))
  for (const item of slots.filter((s) => s?.startsWith(scope))) {
    const raw = read(storage, item)
    try {
      const data = await unseal(raw, password)
      if (data.id !== id || data.sync?.origin !== origin || !Number.isSafeInteger(data.sync.revision))
        continue
      previous.push({
        raw,
        profile: data.profile,
        revision: data.sync.revision,
        remove() {
          if (read(storage, item) === raw) storage.removeItem(item)
        },
      })
    } catch {
      // Leave data from a previous password untouched.
    }
  }
  const salt = random(16)
  const key = await derive(password, salt)
  let version = 0,
    stored = -1
  return {
    previous,
    get cached() {
      return stored === version
    },
    get version() {
      return version
    },
    async save(profile) {
      const current = ++version
      const raw = await seal(key, name, salt, id, profile, { revision: revision(), origin })
      if (current === version) {
        storage.setItem(slot, raw)
        stored = current
      }
    },
    clear() {
      version++
      try {
        storage.removeItem(slot)
      } catch {
        // Storage may have been disabled after login.
      }
    },
  }
}

export function download(raw) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'Hiyori-' + new Date().toISOString().slice(0, 10) + '.hiyori'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
