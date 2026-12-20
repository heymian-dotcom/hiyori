// Only the owner's private message contains the roster and the unredeemed link.
// No fragment selects a saved profile, backend address or existing session.
export const groupPrefix = 'play/join/'
export function groupLink(path) {
  if (typeof path !== 'string' || path.length > 784 || !path.startsWith(groupPrefix)) return null
  const parts = path.slice(groupPrefix.length).split('/')
  if (parts.length !== 2 || !/^[\w-]{24}$/.test(parts[1])) return null
  const names = parts[0].toLowerCase().split('.')
  if (
    names.length < 2 ||
    names.length > 30 ||
    names.some((name) => !/^[a-z0-9][a-z0-9_-]{1,23}$/.test(name)) ||
    new Set(names).size !== names.length
  )
    return null
  return { names, invite: parts[1] }
}
