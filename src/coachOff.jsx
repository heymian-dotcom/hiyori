// The public and offline builds do not need the coach client, UI or styles.
export function CoachSession({ children }) {
  return children
}

export function Coach() {
  return null
}
