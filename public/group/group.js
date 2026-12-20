// This private composer is separate from the link sent to learners.
// No third-party URL, clipboard read, API key, browser storage or auto-send.
const byId = (id) => document.getElementById(id)
const api = 'https://hiyori-coach-280226917634.asia-northeast1.run.app'
const game = 'https://heymian-dotcom.github.io/hiyori/?v=8#play/join/'
const raw = location.hash.slice(1)
history.replaceState(null, '', location.pathname + location.search)

async function copy(id, feedback, message) {
  try {
    await navigator.clipboard.writeText(byId(id).textContent)
    byId(feedback).textContent = message
  } catch {
    const element = byId(id)
    element.closest('details').open = true
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    element.scrollIntoView({ block: 'center' })
    byId(feedback).textContent = '長按揀好嘅文字，再撳「複製」。'
  }
}

async function status(group_id) {
  byId('check').disabled = true
  const state = byId('state')
  const abort = new AbortController()
  const timeout = setTimeout(() => abort.abort(), 14000)
  const options = {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: abort.signal,
  }
  state.textContent = '核對東京服務中…'
  state.className = ''
  try {
    const response = await fetch(api + '/v1/groups/status', {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group_id }),
    })
    const result = await response.json()
    if (
      (response.status === 404 && result.code === 'bad_route') ||
      (response.ok && result.state === 'pending')
    ) {
      state.textContent = '未開通群組。現時只可以喺手機儲存進度。'
      byId('instructions').hidden = false
    } else if (response.ok && result.state === 'ready') {
      state.textContent = '群組連結已開通。'
      byId('delivery').textContent = '同事可以用連結註冊雲端帳戶。用過嘅名要輸入原本嘅密碼先可以登入。'
      byId('message').textContent = invitationText(true)
      const mode = await fetch(api + '/v1/capabilities', options)
      const policy = (await mode.json()).corrections
      if (!mode.ok || !['disabled', 'limited', 'unlimited'].includes(policy)) throw Error()
      state.className = 'ready'
      state.textContent +=
        policy === 'unlimited'
          ? '已設定不限次數批改。未測試付費回答。'
          : policy === 'limited'
            ? '目前仍有批改上限。'
            : 'AI 批改暫未啟用。'
      byId('instructions').hidden = policy === 'unlimited'
    } else if (response.ok && result.state === 'expired') {
      state.textContent = '呢批邀請已到期。註冊咗嘅同事仍然可以正常登入。'
      byId('instructions').hidden = true
      byId('send').hidden = true
    } else throw Error()
  } catch {
    state.textContent = '暫時核對唔到開通狀態。請檢查網絡，再撳「重新檢查」。'
  } finally {
    clearTimeout(timeout)
    byId('check').disabled = false
  }
}

function invitationText(ready = false) {
  const names = raw.split('/')[0].split('.')
  return (
    '🇯🇵 日本語日和｜一齊練職場日文！\n\n' +
    names.join('、') +
    '，撳下面條 link 揀自己個名，設定最少 10 個字嘅密碼就玩得，唔使另外攞碼。\n' +
    (ready
      ? '每人嘅進度會分開儲存。已經註冊就揀「ログイン」。\n\n'
      : '見到「この端末で始める」可以先儲喺手機。開通雲端後，用同一個瀏覽器撳返呢條 link 就可以轉移進度。\n\n') +
    '只限我哋群組，請勿外傳 🙏\n' +
    game +
    raw
  )
}

async function start() {
  if (raw.length > 774) return
  const parts = raw.split('/')
  const names = parts[0].split('.')
  if (
    parts.length !== 2 ||
    !/^[\w-]{24}$/.test(parts[1]) ||
    names.length < 2 ||
    names.length > 30 ||
    names.some((name) => !/^[a-z0-9][a-z0-9_-]{1,23}$/.test(name)) ||
    new Set(names).size !== names.length
  )
    return
  const id = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts[1]))
  const group_id = Array.from(new Uint8Array(id), (b) => b.toString(16).padStart(2, '0')).join('')
  for (const name of names) {
    const item = document.createElement('li')
    item.textContent = name
    byId('roster').append(item)
  }
  byId('message').textContent = invitationText()
  byId('command').textContent =
    'd=$(mktemp -d) && git clone -q --depth 1 https://github.com/heymian-dotcom/hiyori.git "$d" && cd "$d" && python3 scripts/hiyori_cloud.py hiyori-learning --region asia-northeast1 --team ' +
    names.join(',') +
    ' --group-id ' +
    group_id
  byId('copyMessage').onclick = () => copy('message', 'copied', '已複製成段邀請，去 WhatsApp 群組貼上就得。')
  if (navigator.share) {
    byId('share').hidden = false
    byId('share').onclick = async () => {
      try {
        await navigator.share({ text: byId('message').textContent })
      } catch (error) {
        if (error.name !== 'AbortError')
          byId('copied').textContent = '請撳「複製成段 WhatsApp 邀請」再貼去群組。'
      }
    }
  }
  byId('copyCommand').disabled = false
  byId('copyCommand').onclick = () =>
    copy('command', 'commandStatus', '已複製開通指令。只貼去 Google Cloud Shell。')
  byId('check').onclick = () => status(group_id)
  byId('owner').hidden = false
  byId('invalid').hidden = true
  status(group_id)
}
start().catch(() => {
  byId('invalid').textContent = '請用 Safari 或 Chrome 重新打開原本嘅管理員連結。'
})
