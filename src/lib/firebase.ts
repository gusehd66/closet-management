import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const requiredEnvKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const

const missingKeys = requiredEnvKeys.filter((key) => !import.meta.env[key])

if (missingKeys.length > 0) {
  console.warn(
    `[firebase] Missing env keys: ${missingKeys.join(', ')}. Fill your .env.local file before using the app.`
  )
}

const normalizeBucket = (bucketRaw: string): string => {
  const trimmed = bucketRaw.trim()
  if (!trimmed) {
    return ''
  }

  return trimmed
    .replace(/^gs:\/\//, '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
}

const normalizedBucket = normalizeBucket(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '')

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: normalizedBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)

if (normalizedBucket) {
  console.info(`[firebase] Using storage bucket: ${normalizedBucket}`)
}
