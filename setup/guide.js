// The project fragment stays in the browser. No account names, keys or codes belong here.
const byId = (id) => document.getElementById(id)
const button = byId('copy')
function update() {
  const id = location.hash.slice(1)
  const ok = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)
  const project = ok ? id : 'YOUR_PROJECT_ID'
  byId('noProject').hidden = ok
  byId('project').textContent = ok ? project : '未選擇'
  byId('command').textContent =
    'd=$(mktemp -d) && git clone -q --depth 1 https://github.com/heymian-dotcom/hiyori.git "$d" && cd "$d" && python3 scripts/hiyori_cloud.py ' +
    project
  button.disabled = !ok
  byId('status').textContent = ''
  byId('shell').href = 'https://shell.cloud.google.com/?show=terminal' + (ok ? '&project=' + project : '')
  byId('billing').href =
    'https://console.cloud.google.com/billing/linkedaccount' + (ok ? '?project=' + project : '')
  byId('secret').href =
    'https://console.cloud.google.com/security/secret-manager' +
    (ok ? '/secret/hiyori-coach-openai/versions?project=' + project : '')
}
window.addEventListener('hashchange', update)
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
