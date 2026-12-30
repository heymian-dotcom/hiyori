import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export function memberNumber(project, uid) {
  return createHash('sha256')
    .update('tabibiyori/v1/' + project + '/' + uid)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase()
}

// Only the owner CLI and the verified Google endpoint possess this signing secret.
// The browser presents the pass separately on every request. No grant database.
export function issue(secret, number) {
  if (!/^[A-F0-9]{24}$/.test(number) || !secret || !/^[a-f0-9]{64}$/i.test(secret))
    throw Error('Invalid grant configuration')
  return (
    'TB1-' +
    createHmac('sha256', Buffer.from(secret, 'hex'))
      .update('travel/ai/v1/' + number)
      .digest('base64url')
  )
}
export function permits(secret, number, pass) {
  if (typeof pass !== 'string' || !/^TB1-[a-zA-Z0-9_-]{43}$/.test(pass)) return false
  return timingSafeEqual(Buffer.from(issue(secret, number)), Buffer.from(pass))
}
