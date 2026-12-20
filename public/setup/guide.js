// The project fragment stays in the browser. No account names, keys or codes belong here.
const byId = (id) => document.getElementById(id)
const button = byId('copy')
function update() {
  const parts = /^#([a-z][a-z0-9-]{4,28}[a-z0-9])(?:\/(tokyo|hk)(\/retry)?)?$/.exec(location.hash)
  const ok = !!parts
  const project = ok ? parts[1] : 'YOUR_PROJECT_ID'
  const tokyo = parts?.[2] === 'tokyo'
  const repair = !!parts?.[3]
  byId('title').textContent = repair ? '接續第 3 步上傳' : '用 Google Cloud 開通團隊版'
  byId('intro').textContent = repair
    ? '如果已經見到選項 11，可以直接揀 11。只有舊版選單先需要更新。'
    : '先完成第 1 至 4 步，拎到服務網址就可以接駁遊戲。之後再開 AI 同派邀請碼。'
  for (const id of ['choose', 'normalCopy', 'copyHelp']) byId(id).hidden = repair
  byId('repair').hidden = !repair
  document.querySelectorAll('[data-option]').forEach((node) => (node.textContent = repair ? '11' : '1'))
  byId('retryLink').hidden = !ok
  byId('retryLink').href = '#' + project + (tokyo ? '/tokyo' : '/hk') + (repair ? '' : '/retry')
  byId('retryLink').textContent = repair ? '返回一般安裝指引 →' : '開啟上傳修復指引 →'
  byId('region').disabled = !ok
  byId('region').value = tokyo ? 'tokyo' : 'hk'
  byId('selectedRegion').textContent = tokyo ? '東京 asia-northeast1' : '香港 asia-east2'
  byId('repairRegion').textContent = byId('selectedRegion').textContent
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
    (tokyo ? ' --region asia-northeast1' : '')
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
  if (event.oldURL.endsWith('/retry') || event.newURL.endsWith('/retry')) window.scrollTo(0, 0)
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
