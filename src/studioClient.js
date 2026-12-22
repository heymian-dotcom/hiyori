import { requestId } from './coachClient.js'

export const studioMessages = {
  offline: ['オフラインです。接続を確認してください。', '而家冇網絡。'],
  network: ['通信が途切れました。もう一度お試しください。', '連線斷咗，再試一次。'],
  timeout: ['時間内に返事がありませんでした。もう一度お試しください。', 'AI 太耐冇回覆，再試一次。'],
  session_expired: ['ログインの有効期限が切れました。', '登入過咗期，請重新登入。'],
  daily_limit: ['本日の上限に達しました。', '今日嘅次數用完喇。'],
  minute_limit: ['少し待ってからお試しください。', '太密喇，等陣再試。'],
  budget_spent: ['チームのAI予算を使い切りました。', '團隊 AI 預算用完喇，請搵管理員。其他練習照常玩得。'],
  upgrade: ['サーバーの更新待ちです。', '新 AI 功能要等管理員更新伺服器先用得。'],
  not_allowed: ['このアカウントでは見られません。', '呢頁只有管理員指定嘅帳戶睇到。'],
  disabled: ['AIは現在お休みです。', 'AI 暫停緊，其他練習照常玩得。'],
  refused: ['この内容には答えられませんでした。', 'AI 答唔到呢個內容，換個講法試吓。'],
  invalid_request: ['入力内容を確認してください。', '內容太長或者格式唔啱。'],
  invalid_feedback: ['うまく作れませんでした。もう一度お試しください。', '今次整得唔好，再試一次。'],
  cancelled: ['取り消しました。', '已經取消。已送出嘅要求照計使費。'],
  unavailable: ['現在、利用できません。', '暫時用唔到，遲啲再試。'],
  microphone: ['声を聞き取れませんでした。', '聽唔到聲，行近啲再講一次。'],
  misread: ['読み上げがうまくいきませんでした。', 'AI 讀得唔準，再試一次。'],
  image: ['写真を読み込めませんでした。', '讀唔到呢張相，試吓另一張。'],
}
const known = (code) => (Object.hasOwn(studioMessages, code) ? code : 'unavailable')
// After this long the phone reads the sentence instead. The recording is still
// on its way and already paid for, so it is kept for the next tap.
const speechWait = 15000
const speechLimit = 28000
const waits = { lesson: 46000, story: 46000, write: 46000, photo: 42000, drill: 42000 }

export class StudioError extends Error {}

async function post(config, token, path, body, { signal, wait = 34000, method = 'POST', paid } = {}) {
  if (navigator.onLine === false) throw new StudioError('offline')
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal?.addEventListener('abort', stop)
  const timer = setTimeout(stop, wait)
  try {
    const response = await fetch(config.origin + '/v1/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
    })
    // Also with a refusal: an answer that could not be used was still produced.
    paid?.(response.headers.get('X-Hiyori-Spend'))
    if (response.ok) return path === 'speech' ? await response.blob() : await response.json()
    const { code } = await response.json().catch(() => ({}))
    if (response.status === 404) throw new StudioError('upgrade')
    if (response.status === 401) throw new StudioError('session_expired')
    throw new StudioError(known(code || (response.status === 504 ? 'timeout' : '')))
  } catch (err) {
    if (err instanceof StudioError) throw err
    throw new StudioError(signal?.aborted ? 'cancelled' : controller.signal.aborted ? 'timeout' : 'network')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

function missing(error) {
  const promise = Promise.reject(error)
  promise.catch(() => {})
  return Object.assign(promise, { text: error.text })
}

export function studioClient(config, token, meter) {
  const clips = new Map()
  // Sentences the service could not read, and until when not to ask it at all.
  const unread = new Map()
  let quiet = 0
  let open = true
  return {
    status: (options) => post(config, token, 'ai/status', null, { ...options, method: 'GET', wait: 9000 }),
    spend: (options) => post(config, token, 'spend', null, { ...options, method: 'GET', wait: 9000 }),
    team: (options) => post(config, token, 'spend/team', null, { ...options, method: 'GET', wait: 15000 }),
    async ask(kind, level, data, options) {
      const reply = await post(
        config,
        token,
        'ai',
        { kind, level, request_id: requestId(), data },
        { ...options, wait: waits[kind], paid: meter?.open() },
      )
      if (!reply || typeof reply.result !== 'object' || !reply.result) throw new StudioError('invalid_feedback')
      return reply.result
    },
    // One charge per sentence and voice while the page is open. A failure carries
    // the text, so that the phone can read it. When a failure is already known,
    // the promise has the text too, and nobody waits for the same answer twice.
    // The amount counts for the given round, or else for the current one.
    speak(text, voice, slow = false, round) {
      const key = voice + (slow ? '~' : ':') + text
      const known = unread.get(key)
      if (known && Date.now() < Math.max(known.until, quiet)) return missing(known.error)
      if (!clips.has(key) && Date.now() < quiet) return missing(Object.assign(new StudioError('unavailable'), { text }))
      if (!clips.has(key)) {
        const body = { text, voice, slow, request_id: requestId() }
        const clip = post(config, token, 'speech', body, { wait: speechLimit, paid: meter?.open(round) }).then(
          (blob) => URL.createObjectURL(blob),
        )
        let timer
        const late = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new StudioError('timeout')), speechWait)
        })
        clip.then(
          (url) => {
            clearTimeout(timer)
            unread.delete(key)
            if (open) clips.set(key, clip)
            else URL.revokeObjectURL(url)
          },
          () => clearTimeout(timer),
        )
        const made = Promise.race([clip, late]).catch((error) => {
          clips.delete(key)
          if (!['session_expired', 'cancelled'].includes(error.message)) {
            error.text = text
            unread.set(key, { error, until: Date.now() + 120000 })
            if (['unavailable', 'upgrade', 'disabled', 'budget_spent'].includes(error.message))
              quiet = Date.now() + 120000
          }
          throw error
        })
        made.catch(() => {})
        clips.set(key, made)
      }
      return clips.get(key)
    },
    async listen(blob, options) {
      const type = /mp4|aac|m4a/.test(blob.type)
        ? 'mp4'
        : /ogg/.test(blob.type)
          ? 'ogg'
          : /wav/.test(blob.type)
            ? 'wav'
            : 'webm'
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let text = ''
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
      const reply = await post(
        config,
        token,
        'transcribe',
        { audio: btoa(text), type, request_id: requestId() },
        { ...options, paid: meter?.open() },
      )
      if (typeof reply?.text !== 'string' || !reply.text.trim()) throw new StudioError('microphone')
      return reply.text.trim()
    },
    close() {
      open = false
      for (const clip of clips.values()) clip.then(URL.revokeObjectURL).catch(() => {})
      clips.clear()
    },
  }
}

const kata = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
const digits = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const units = { 十: 10, 百: 100, 千: 1000 }
// 二十五, 25 and 1万2千 are written differently by lessons and by transcripts.
function asNumber(text) {
  if (!/[十百千万]/.test(text)) return [...text].map((c) => digits[c] ?? c).join('')
  let total = 0,
    group = 0,
    current = null
  for (const part of text.match(/\d+|./g)) {
    if (part === '万') {
      total += (group + (current ?? (group ? 0 : 1))) * 10000
      group = 0
      current = null
    } else if (units[part]) {
      group += (current ?? 1) * units[part]
      current = null
    } else current = (current ?? 0) * 10 + Number(digits[part] ?? part)
  }
  return String(total + group + (current ?? 0))
}
const bare = (s) =>
  kata(s.normalize('NFKC').toLowerCase())
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/[\s、。，．,.!?！？「」『』・…~〜ー-]/g, '')
    .replace(/ぜろ/g, '0')
    .replace(/[〇一二三四五六七八九十百千万\d]+/g, asNumber)

// Compare what was heard with the model sentence. Kanji and its reading both
// count, because a transcript may use either.
export function compareSpeech(target, heard) {
  const words = target
    .split(/([一-龥々]+\([ぁ-んー]+\)[ぁ-ん]*|[ァ-ヶー]+)/g)
    .filter((s) => s && bare(s.replace(/\([^)]*\)/g, '')))
  let rest = bare(heard)
  const parts = words.map((text) => {
    const forms = [text.replace(/\([^)]*\)/g, ''), text.replace(/[一-龥々]+\(([^)]*)\)/g, '$1')].map(bare)
    for (const form of forms) {
      const at = rest.indexOf(form)
      if (at >= 0 && at <= 12) {
        rest = rest.slice(at + form.length)
        return { text, ok: true, size: form.length }
      }
    }
    return { text, ok: false, size: forms[0].length }
  })
  const total = parts.reduce((n, x) => n + x.size, 0) || 1
  const score = Math.round((100 * parts.reduce((n, x) => n + (x.ok ? x.size : 0), 0)) / total)
  return { parts, score }
}
