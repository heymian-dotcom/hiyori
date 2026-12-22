import { catalogVersion } from './catalogVersion.js'

const fields = { good_ja: 100, focus_ja: 140, rewrite_ja: 240, why_yue: 170, retry_ja: 100 }
const exact = (obj, keys) =>
  obj &&
  typeof obj === 'object' &&
  Object.keys(obj).length === keys.length &&
  keys.every((key) => Object.hasOwn(obj, key))
export const states = {
  met: '伝わった',
  partial: 'あと一歩',
  missing: 'まだ伝えていない',
  conflict: '状況と合わない',
  unclear: '要確認',
}
export const messages = {
  offline: 'オフラインです。接続を確認してください。',
  network: '通信が途切れました。接続を確認してください。',
  timeout: '時間内に応答がありませんでした。',
  invalid_code: '学習コードを確認してください。',
  session_expired: 'ログインの有効期限が切れました。もう一度ログインしてください。',
  daily_limit: '本日の上限に達しました。香港時間の午前0時にリセットされます。',
  minute_limit: '1分ほど待ってからお試しください。',
  login_limit: 'ログイン回数が多いため、1分ほど待ってからお試しください。',
  catalog_changed: '教材が更新されました。ページを再読み込みするか、自己評価に進んでください。',
  request_expired: '送信日時を確認できません。端末の時計を確認してください。',
  duplicate: 'この送信はすでに受け付けました。結果は再取得できません。',
  invalid_request: '問題または入力内容を確認してください。',
  invalid_feedback: '添削結果を確認できなかったため、表示しませんでした。',
  refused: 'この回答は添削できませんでした。練習用の文だけでお試しください。',
  incomplete: '添削結果が途中で終わりました。',
  cancelled: '待機を取り消しました。',
  logout_failed: '端末からログアウトしました。サーバー側の失効は確認できませんでした。',
  unavailable: '現在、添削は利用できません。お手本と自己評価は使えます。',
}

export class CoachError extends Error {
  constructor(code, remaining) {
    super(Object.hasOwn(messages, code) ? code : 'unavailable')
    this.remaining = remaining
  }
}

export function activeCoach(config, loc, portable) {
  if (portable || loc.protocol === 'file:') return false
  if (config.mode === 'mock') return ['127.0.0.1', 'localhost'].includes(loc.hostname)
  return config.mode === 'live' && loc.protocol === 'https:'
}

export const validBalance = (value) => value === 'unlimited' || (Number.isSafeInteger(value) && value >= 0)
export function verifiedReply(data, request, goals) {
  const f = data?.feedback
  if (
    !exact(data, ['request_id', 'remaining_today', 'feedback']) ||
    data.request_id !== request.request_id ||
    !exact(f, ['checks', ...Object.keys(fields)]) ||
    !validBalance(data.remaining_today) ||
    !Array.isArray(f?.checks) ||
    f.checks.length !== goals.length ||
    f.checks.some(
      (c, i) =>
        !exact(c, ['goal_id', 'state', 'quote']) ||
        c.goal_id !== 'g' + (i + 1) ||
        typeof c.state !== 'string' ||
        !Object.hasOwn(states, c.state) ||
        typeof c.quote !== 'string' ||
        [...c.quote].length > 120 ||
        !request.answer_ja.includes(c.quote) ||
        (c.state === 'missing' && c.quote),
    ) ||
    Object.entries(fields).some(
      ([name, max]) => typeof f[name] !== 'string' || !f[name].trim() || [...f[name]].length > max,
    )
  )
    throw new CoachError('invalid_feedback')
  return data
}

// RFC 9562 UUIDv7. The timestamp lets the server reject a stale replay
// even after its short-lived deduplication record has been deleted.
export function requestId(now = Date.now()) {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  for (let i = 5; i >= 0; i--) {
    bytes[i] = now % 256
    now = Math.floor(now / 256)
  }
  bytes[6] = 0x70 | (bytes[6] & 0x0f)
  bytes[8] = 0x80 | (bytes[8] & 0x3f)
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export function submission(id, level, answer, uuid = requestId()) {
  return { exercise_id: id, catalog_version: catalogVersion, level, answer_ja: answer, request_id: uuid }
}

export async function send(config, endpoint, { controller, token, data, scenario, paid, keepalive = false }) {
  if (navigator.onLine === false) throw new CoachError('offline')
  const auth = token ? { Authorization: 'Bearer ' + token } : {}
  const demo = config.mode === 'mock' && scenario ? { 'X-Hiyori-Demo': scenario } : {}
  const timer = setTimeout(() => controller.abort(), endpoint === 'coach' ? 24000 : 9000)
  try {
    const response = await fetch(config.origin + '/v1/' + endpoint, {
      method: endpoint === 'session' ? 'GET' : 'POST',
      headers: { ...(data && { 'Content-Type': 'application/json' }), ...auth, ...demo },
      body: data && JSON.stringify(data),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
      keepalive,
    })
    if (response.ok && endpoint === 'logout') return
    paid?.(response.headers.get('X-Hiyori-Spend'))
    let body
    try {
      body = await response.json()
    } catch {
      if (controller.signal.aborted) throw new CoachError('timeout')
      if (response.ok) throw new CoachError('invalid_feedback')
    }
    if (!response.ok) {
      const fallback = {
        401: 'session_expired',
        409: 'duplicate',
        422: 'invalid_request',
        429: 'minute_limit',
        504: 'timeout',
      }
      throw new CoachError(
        typeof body?.code === 'string' && Object.hasOwn(messages, body.code)
          ? body.code
          : fallback[response.status],
        validBalance(body?.remaining_today) ? body.remaining_today : undefined,
      )
    }
    if (!validBalance(body?.remaining_today)) throw new CoachError('invalid_feedback')
    if (endpoint === 'login' || endpoint === 'demo') {
      if (
        typeof body.token !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
        !(Date.parse(body.expires_at) > Date.now())
      )
        throw new CoachError('session_expired')
    }
    return body
  } catch (e) {
    if (e instanceof CoachError) throw e
    throw new CoachError(controller.signal.aborted ? 'timeout' : 'network')
  } finally {
    clearTimeout(timer)
  }
}
