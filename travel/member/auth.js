import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  browserPopupRedirectResolver,
  inMemoryPersistence,
} from 'firebase/auth'
const config = __TRAVEL_WEB__
let auth, listen, unsubscribe
const endpoint = 'https://asia-northeast1-' + config.projectId + '.cloudfunctions.net/tabiCoach'
let ticket = null
export function watchMember(set) {
  listen = async (user) => {
    ticket = null
    set(null)
    if (!user) return
    const source = new TextEncoder().encode('tabibiyori/v1/' + config.projectId + '/' + user.uid)
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', source))
    const number = Array.from(bytes.slice(0, 12), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    if (listen && auth.currentUser === user) set({ scope: 'member-' + number, number })
  }
  if (auth) unsubscribe = onAuthStateChanged(auth, listen)
  return () => {
    listen = null
    unsubscribe?.()
    ticket = null
  }
}
export function enter() {
  // Never initialise the Google/Firebase flow while a guest is just practising.
  if (!auth) {
    auth = initializeAuth(initializeApp(config, 'travel'), {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    })
    unsubscribe = onAuthStateChanged(auth, listen)
  }
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return signInWithPopup(auth, provider)
}
export const leave = () => {
  ticket = null
  return signOut(auth)
}
export const hasPass = (number) => !!number && number === ticket?.number
export const forget = () => {
  ticket = null
}
export async function request({ number, pass, turn, signal }) {
  const user = auth?.currentUser
  if (!user || !number) throw Error('google')
  if (!pass && !hasPass(number)) throw Error('pass')
  const supplied = pass || ticket.pass
  if (!/^TB1-[A-Za-z0-9_-]{43}$/.test(supplied)) throw Error('pass')
  const token = await user.getIdToken()
  if (signal.aborted || auth.currentUser !== user) throw Error('google')
  const response = await fetch(endpoint, {
    method: 'POST',
    mode: 'cors',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(
      turn ? { action: 'turn', pass: supplied, ...turn } : { action: 'verify', pass: supplied },
    ),
    signal,
  })
  if (!response.ok) {
    if ([401, 403].includes(response.status)) ticket = null
    throw Error(response.status === 401 ? 'google' : response.status === 403 ? 'pass' : 'retry')
  }
  const data = await response.json()
  if (signal.aborted || auth.currentUser !== user) throw Error('google')
  if (!turn) {
    if (data.ok !== true) throw Error('pass')
    ticket = { number, pass: supplied }
  }
  return data
}
