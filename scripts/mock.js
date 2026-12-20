// Local demo only. Start both processes from clean, explicit environments.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { syncCatalog } from './catalog.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const server = resolve(root, 'server')
const env = Object.fromEntries(
  ['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'LANG'].flatMap(
    (key) => (process.env[key] ? [[key, process.env[key]]] : []),
  ),
)
env.PYTHONUTF8 = '1'
env.PYTHONNOUSERSITE = '1'
const windows = process.platform === 'win32'
const venv = resolve(server, '.venv', 'demo')
const python = resolve(venv, windows ? 'Scripts/python.exe' : 'bin/python')
const marker = resolve(venv, 'dependencies.txt')
const pins = readFileSync(resolve(server, 'requirements-mock.txt'), 'utf8')
const checked = (cmd, args) => {
  const run = spawnSync(cmd, args, { cwd: server, env, stdio: 'inherit' })
  if (run.status !== 0) throw Error('Check Python 3.12 and pip or uv, then retry.')
}
syncCatalog()
if (!existsSync(python) || !existsSync(marker) || readFileSync(marker, 'utf8') !== pins) {
  console.log('Preparing the local Python demo…')
  mkdirSync(resolve(server, '.venv'), { recursive: true })
  const uv = spawnSync('uv', ['--version'], { env, stdio: 'ignore' }).status === 0
  if (uv) {
    if (!existsSync(python)) checked('uv', ['venv', '--python', '3.12', venv])
    checked('uv', ['pip', 'install', '--python', python, '-r', 'requirements-mock.txt'])
  } else {
    if (!existsSync(python))
      checked(windows ? 'py' : 'python3.12', [...(windows ? ['-3.12'] : []), '-m', 'venv', venv])
    checked(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', 'requirements-mock.txt'])
  }
  writeFileSync(marker, pins)
}
const children = new Set()
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill('SIGTERM')
  process.exitCode = code
}
function start(command, args, cwd, settings) {
  const child = spawn(command, args, { cwd, env: { ...env, ...settings }, stdio: 'inherit' })
  children.add(child)
  child.on('error', () => stop(1))
  child.on('exit', (code) => {
    children.delete(child)
    stop(code ?? 1)
  })
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
start(python, ['-m', 'coach'], server, { PORT: '8765', COACH_MODE: 'mock' })
start(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
  root,
  { HIYORI_COACH_MODE: 'mock' },
)
console.log('デモ  http://127.0.0.1:5173/#call/aoki  ・  http://127.0.0.1:5173/#courses/bridge/49')
