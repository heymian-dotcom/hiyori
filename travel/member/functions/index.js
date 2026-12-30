import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { onRequest } from 'firebase-functions/v2/https'
import { defineSecret, projectID } from 'firebase-functions/params'
import { http, makeCoach, openai } from './coach.js'

const app = initializeApp()
const signing = defineSecret('TRAVEL_PASS_SECRET')
const paid = defineSecret('TRAVEL_OPENAI_KEY')
const origin = 'https://heymian-dotcom.github.io'
export const tabiCoach = onRequest(
  {
    region: 'asia-northeast1',
    secrets: [signing, paid],
    invoker: 'public',
    minInstances: 0,
    maxInstances: 2,
    concurrency: 4,
    timeoutSeconds: 35,
    memory: '256MiB',
    cors: false,
  },
  async (req, res) => {
    const run = makeCoach({
      project: projectID.value(),
      validate: (token) => getAuth(app).verifyIdToken(token, true),
      signingKey: () => signing.value().trim(),
      respond: (job) => openai(job, paid.value().trim()),
    })
    return http(run, origin)(req, res)
  },
)
