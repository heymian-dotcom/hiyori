// The project and region come only from a strictly validated, local URL fragment.
const byId = (id) => document.getElementById(id)
const copy = byId('copy')
const command = byId('command')
const status = byId('status')
function update() {
  // The optional third part is the game account that may see what everyone spends.
  const parts = /^#([a-z][a-z0-9-]{4,28}[a-z0-9])\/(tokyo|hk)(?:\/([A-Za-z0-9_][A-Za-z0-9_.-]{1,23}))?$/.exec(
    location.hash,
  )
  byId('invalid').hidden = !!parts
  byId('update').hidden = !parts
  copy.disabled = !parts
  byId('project').textContent = parts?.[1] || '未選擇'
  byId('region').textContent = '未選擇'
  byId('viewer').textContent = parts?.[3] || ''
  byId('viewerRow').hidden = !parts?.[3]
  byId('shell').removeAttribute('href')
  command.textContent = ''
  status.textContent = ''
  if (!parts) return
  const [, project, city, viewer] = parts
  const region = city === 'tokyo' ? 'asia-northeast1' : 'asia-east2'
  byId('region').textContent = (city === 'tokyo' ? '東京 ' : '香港 ') + region
  byId('shell').href = 'https://shell.cloud.google.com/?show=terminal&project=' + project
  // Only the service and its tools. The recordings are large and look like a hang.
  command.textContent =
    'cd ~ && d=$(mktemp -d) && git clone --depth 1 --filter=blob:none --sparse https://github.com/heymian-dotcom/hiyori.git "$d" && ' +
    'git -C "$d" sparse-checkout set server scripts && python3 "$d/scripts/hiyori_cloud.py" ' +
    project + ' --region ' + region + ' --upgrade-progress' + (viewer ? ' --viewer ' + viewer : '')
}
copy.addEventListener('click', async () => {
  if (copy.disabled) return
  try {
    await navigator.clipboard.writeText(command.textContent)
    status.textContent = '已複製。請打開下面嘅 Cloud Shell。'
  } catch {
    command.closest('details').open = true
    const range = document.createRange()
    range.selectNodeContents(command)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    status.textContent = '請長按已選取嘅指令，揀「複製」。'
    command.scrollIntoView({ block: 'center' })
  }
})
window.addEventListener('hashchange', update)
update()
