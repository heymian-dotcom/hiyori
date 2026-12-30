// Local-only browser harness. Substitute the SDK in an isolated build, never in the public artifact.
import { build } from 'vite'
import { fileURLToPath } from 'node:url'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const folder = await mkdtemp(join(tmpdir(), 'travel-members-test-'))
const path = join(folder, 'demo.json')
const sdk = join(folder, 'fake.js')
await writeFile(
  path,
  JSON.stringify({
    apiKey: 'AIza' + '0'.repeat(35),
    projectId: 'demo-travel-local',
    appId: '1:543210987654:web:0123456789abcdef',
  }),
)
await writeFile(
  sdk,
  [
    'export const initializeApp=()=>({}), initializeAuth=()=>({currentUser:null}), inMemoryPersistence=true, browserPopupRedirectResolver=null',
    'export class GoogleAuthProvider{setCustomParameters(){}}',
    'export const onAuthStateChanged=(auth,func)=>{auth.change=func;return ()=>{}}',
    'export async function signInWithPopup(auth){const uid=window.testUser; auth.currentUser={uid,getIdToken:async()=>"fixture-"+uid};await auth.change(auth.currentUser)}',
    'export async function signOut(auth){auth.currentUser=null;await auth.change(null)}',
  ].join('\n'),
)
process.env.TRAVEL_WEB_CONFIG = path
process.env.TRAVEL_MEMBERS = '1'
await build({
  configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
  resolve: { alias: { 'firebase/app': sdk, 'firebase/auth': sdk } },
  logLevel: 'error',
  build: { outDir: join(folder, 'dist') },
})
console.log(join(folder, 'dist'))
