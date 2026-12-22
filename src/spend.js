// What AI costs this learner, as a running meter. Every answer from the service
// brings its own amount and the sums so far, in millionths of a US dollar. The
// service keeps the accounts. This copy lives in memory until the sign-in ends.
const counted = (n) => Number.isSafeInteger(n) && n >= 0

export function amounts(header) {
  const list = (header || '').split(',').map((n) => (/^\d{1,15}$/.test(n) ? Number(n) : -1))
  if (![1, 4].includes(list.length) || !list.every(counted)) return null
  const [cost, today, month, total] = list
  return { cost, sums: list.length === 4 ? { today, month, total } : null }
}

const money = (mark, value, places) => {
  if (!value) return mark + '0'
  const least = 10 ** -places
  const text = Math.max(value, least).toLocaleString('en-US', {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  })
  return (value < least ? '<' : '') + mark + text
}
// One short answer costs a fraction of a cent, so small amounts keep four places.
export const usd = (micro, places = micro < 1e6 ? 4 : 2) => money('US$', micro / 1e6, places)
// Close enough to picture the amount: the rate is held between 7.75 and 7.85.
export const hkd = (micro) => {
  const text = money('HK$', (micro / 1e6) * 7.8, 2)
  return micro && !text.startsWith('<') ? '約 ' + text : text
}

// The sign-in already brings the sums, so that nothing has to be asked for them.
export function createMeter(start) {
  const paid = new WeakMap()
  const listeners = new Set()
  let round = { kind: '' }
  let talk = null
  let state = { round, sums: null, viewer: false, since: '' }
  function change(next) {
    state = { ...state, ...next }
    for (const tell of listeners) tell()
  }
  // Answers can overtake each other. A total only grows, so it tells which one is newer.
  const latest = (sums) => (state.sums && sums.total < state.sums.total ? state.sums : sums)
  function learn({ today, month, total, since, viewer }) {
    if (![today, month, total].every(counted)) return
    change({
      sums: latest({ today, month, total }),
      since: /^\d{4}-\d\d-\d\d$/.test(since) ? since : '',
      viewer: viewer === true,
    })
  }
  const meter = {
    watch(tell) {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    read: () => state,
    // What was paid in one round, or in one conversation.
    of: (key) => (key && paid.get(key)) || 0,
    // The learner asks for something. The voice that reads the answer belongs to the
    // same round, and so does what was dictated right before it.
    begin(kind) {
      if (round.kind !== 'listen') round = {}
      round.kind = kind
      change({ round })
      return round
    },
    // A room or a window opens, and nothing has been paid in it yet. Returns the way
    // back, so that the page behind a window shows its own amount again.
    clear() {
      const before = round
      round = { kind: '' }
      change({ round })
      return () => {
        round = before
        change({ round })
      }
    },
    // The conversation that requests belong to from now on.
    enter(key) {
      talk = key
      meter.clear()
    },
    // Called when a request leaves, so that a late answer counts where it was asked.
    open(own = round) {
      const keys = [own, talk].filter(Boolean)
      return (header) => {
        const news = amounts(header)
        if (!news) return
        for (const key of keys) paid.set(key, meter.of(key) + news.cost)
        change(news.sums ? { sums: latest(news.sums) } : {})
      }
    },
    async load(ask) {
      try {
        learn(await ask())
      } catch {
        // An older service keeps no accounts, and then nothing is shown. After a
        // lost connection the next answer brings the sums.
      }
    },
  }
  if (start) learn(start)
  return meter
}
