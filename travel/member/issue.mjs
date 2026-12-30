import { execFileSync } from 'node:child_process'
import { issue } from './functions/grants.js'
import { webConfig } from './config.js'
import { readFileSync } from 'node:fs'

// Run interactively in the owner's authenticated Cloud Shell, never in Pages/CI.
// Only the resulting personal game pass is shown. No name, email or API key is required.
try {
  const operation = process.argv[2]
  const { projectId } = webConfig(JSON.parse(readFileSync(new URL('./web.json', import.meta.url), 'utf8')))
  const { stdin, stdout } = process
  if (!stdin.isTTY || !stdout.isTTY || !/^[A-Fa-f0-9]{24}$/.test(operation)) throw Error()
  const signingKey = execFileSync(
    'gcloud',
    ['secrets', 'versions', 'access', 'latest', '--secret=TRAVEL_PASS_SECRET', '--project=' + projectId],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim()
  stdout.write('個人 AI 通行碼，請私下交畀持有人\n' + issue(signingKey, operation.toUpperCase()) + '\n')
} catch {
  console.error(
    '未能發碼。請喺旅遊版專案嘅 Cloud Shell 確認 web.json、Secret Manager 權限同 24 位旅人編號。',
  )
  process.exitCode = 1
}
