// The public and offline builds do not need the coach client, UI or styles.
import React from 'react'

export const members = null

export function CoachSession({ children }) {
  return children
}

export function Coach() {
  return null
}
export const AiLink = Coach
export const AskAi = Coach
export const TeamEntry = Coach
export function SpeakCheck({ fallback }) {
  return fallback
}
export function AiHub() {
  return (
    <section className="panel studioClosed">
      <h1>AI 練習</h1>
      <p lang="zh-HK">呢個離線版本冇連接 AI。用網上團隊版登入，就可以同 AI 傾偈、整課堂同改作文。</p>
      <a className="link" href="#courses/step">
        ステップコースで練習
      </a>
    </section>
  )
}
