// The project and optional distribution labels stay in the fragment.
// Never accept invitation codes, passwords or API credentials here.
const byId = (id) => document.getElementById(id)
const button = byId('copy')
function update() {
  const parts =
    /^#([a-z][a-z0-9-]{4,28}[a-z0-9])(?:\/(tokyo|hk)(\/(?:retry|check|team))?(?:\/([a-zA-Z0-9_,-]{3,749}))?)?$/.exec(
      location.hash.replace(/%2c/gi, ','),
    )
  const labels = parts?.[4]?.toLowerCase().split(',') || []
  const ok =
    !!parts &&
    (!labels.length ||
      (parts[3] === '/team' &&
        labels.length >= 2 &&
        labels.length <= 30 &&
        labels.every((name) => /^[a-z0-9][a-z0-9_-]{1,23}$/.test(name)) &&
        labels.length === new Set(labels).size))
  const project = ok ? parts[1] : 'YOUR_PROJECT_ID'
  const tokyo = parts?.[2] === 'tokyo'
  const team = ok && parts[3] === '/team'
  const batch = team && labels.length > 0
  const repair = ok && !!parts[3] && !team
  const check = ok && parts[3] === '/check'
  byId('title').textContent = check
    ? '查上次建置結果'
    : repair
      ? '接續第 3 步上傳'
      : '用 Google Cloud 開通團隊版'
  byId('intro').textContent = check
    ? '只查 Google 留低嘅記錄。唔會重新建置、改動資料庫或者呼叫 OpenAI。'
    : repair
      ? 'Docker 上傳失敗可以用選項 11 接續。如果 Google 建置都失敗，先用選項 12 查原因。'
      : '先完成第 1 至 4 步，拎到服務網址就可以接駁遊戲。之後再開 AI 同派邀請碼。'
  if (team) {
    byId('title').textContent = '管理團隊帳戶'
    byId('intro').textContent =
      '用原本嘅 Google 帳戶開選單。先核對服務，再派邀請碼或者啟用 AI，唔會重新安裝。'
  }
  if (batch) {
    byId('title').textContent = labels.length + ' 人邀請同 AI 批改'
    byId('intro').textContent = '一份私人文字檔，每人一個邀請碼。啟用後個人同全隊都可以不限次數批改。'
  }
  byId('roster').hidden = !batch
  byId('roster').replaceChildren(
    ...(batch ? labels : []).map((name) => {
      const item = document.createElement('li')
      item.textContent = name
      return item
    }),
  )
  byId('batchHelp').hidden = !batch
  byId('batchNext').hidden = !batch
  for (const id of ['choose', 'normalCopy', 'copyHelp']) byId(id).hidden = repair || team
  byId('teamStart').hidden = !team
  byId('teamSteps').hidden = !team || batch
  byId('teamHelp').hidden = !team || batch
  byId('manageLink').hidden = !ok || team || repair
  byId('inviteNumber').hidden = team
  byId('aiNumber').hidden = team
  if (team) byId('ai').before(byId('invite'))
  else byId('invite').before(byId('ai'))
  byId('repair').hidden = !repair
  byId('repairAction').hidden = check
  byId('checkAction').hidden = !check
  byId('checkResult').hidden = !check
  byId('normalSteps').hidden = check || team
  byId('menuHelp').hidden = check || team
  for (const id of ['install', 'address']) byId(id).hidden = check || team
  for (const id of ['ai', 'invite']) byId(id).hidden = check || batch
  button.textContent = check
    ? '複製檢查指令'
    : batch
      ? '複製啟用指令'
      : team
        ? '複製管理指令'
        : '複製安裝指令'
  const base = '#' + project + (tokyo ? '/tokyo' : '/hk')
  byId('manageLink').href = base + '/team'
  byId('manageAfter').href = base + '/team'
  byId('checkLink').hidden = !ok
  byId('checkLink').href = base + '/check'
  byId('backLink').href = base + '/retry'
  document.querySelectorAll('[data-option]').forEach((node) => (node.textContent = repair ? '11' : '1'))
  byId('retryLink').hidden = !ok
  byId('retryLink').href = base + (repair ? '' : '/retry')
  byId('retryLink').textContent = repair ? '返回一般安裝指引 →' : '開啟上傳修復指引 →'
  byId('region').disabled = !ok
  byId('region').value = tokyo ? 'tokyo' : 'hk'
  byId('selectedRegion').textContent = tokyo ? '東京 asia-northeast1' : '香港 asia-east2'
  byId('repairRegion').textContent = byId('selectedRegion').textContent
  byId('teamRegion').textContent = byId('selectedRegion').textContent
  byId('noProject').hidden = ok
  byId('project').textContent = ok ? project : '未選擇'
  document.querySelectorAll('[data-project]').forEach((node) => (node.textContent = ok ? project : '項目 ID'))
  byId('regionCode').textContent = tokyo ? 'asia-northeast1' : 'asia-east2'
  for (const [element, path] of Object.entries({
    projectPage: 'home/dashboard',
    budget: 'billing/budgets',
    runPage: 'run',
    buildPage: 'cloud-build/builds',
  })) {
    byId(element).href = 'https://console.cloud.google.com/' + path + (ok ? '?project=' + project : '')
  }
  byId('command').textContent =
    'd=$(mktemp -d) && git clone --depth 1 https://github.com/heymian-dotcom/hiyori.git "$d" && cd "$d" && python3 scripts/hiyori_cloud.py ' +
    project +
    (tokyo ? ' --region asia-northeast1' : '') +
    (check ? ' --check-build' : batch ? ' --team ' + labels.join(',') : team ? ' --manage' : '')
  button.disabled = !ok
  byId('status').textContent = ''
  byId('shell').href = 'https://shell.cloud.google.com/?show=terminal' + (ok ? '&project=' + project : '')
  byId('billing').href =
    'https://console.cloud.google.com/billing/linkedaccount' + (ok ? '?project=' + project : '')
  byId('secret').href =
    'https://console.cloud.google.com/security/secret-manager' +
    (ok ? '/secret/hiyori-coach-openai/versions?project=' + project : '')
}
document.querySelectorAll('button[data-step]').forEach((jump) => {
  jump.addEventListener('click', () => {
    const destination = byId(jump.dataset.step)
    destination.focus({ preventScroll: true })
    destination.scrollIntoView({ block: 'start' })
  })
})
byId('region').addEventListener('change', () => {
  if (!button.disabled) location.hash = byId('project').textContent + '/' + byId('region').value
})
window.addEventListener('hashchange', (event) => {
  update()
  if ([event.oldURL, event.newURL].some((url) => /\/(?:check|retry|team)(?:\/|$)/.test(url)))
    window.scrollTo(0, 0)
})
update()
button.addEventListener('click', async () => {
  if (button.disabled) return
  const command = byId('command')
  try {
    await navigator.clipboard.writeText(command.textContent)
    byId('status').textContent = '已複製。撳下面嘅掣，喺黑色終端貼上。'
  } catch {
    command.closest('details').open = true
    const range = document.createRange()
    range.selectNodeContents(command)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    byId('status').textContent = '請長按下面嘅指令，揀「複製」。'
    command.scrollIntoView({ block: 'center' })
  }
})
