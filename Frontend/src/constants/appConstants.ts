// App-wide constants. Secrets belong in .env (see .env.example), not here.
const firebaseProjectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? 'myquizapp-81df3';

export const appConstants = {
  appName: 'MyQuizApp',
  version: '1.0.0',
  // Backend API base URL. Override via EXPO_PUBLIC_API_URL in .env.
  apiUrl: process.env.EXPO_PUBLIC_API_URL ??
    'https://myquizapp-api-development.sinhashan41.workers.dev/api',
  firebaseApiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  firebaseProjectId,
  firebaseAppId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ??
    '1:557282755214:android:02bd9703dd06fc16223fdf',
  firebaseMessagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '557282755214',
  firebaseStorageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    'myquizapp-81df3.firebasestorage.app',
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  // Network.
  requestTimeoutMs: 10000,
  startupPrefetchBudgetMs: 900,
  // A guest (anonymous) session lasts 30 minutes on this device.
  guestSessionMs: 30 * 60 * 1000,
} as const;
