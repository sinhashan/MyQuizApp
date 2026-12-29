# run and build 
- install for development => npx eas-cli@latest build --platform android --profile development


-  npx eas-cli@latest build --platform android --profile preview => app dekhne ke liye without running in laptop

- npx expo start -> start the app



# Firebase Google sign-in and Android builds

The app supports email/password sign-in (with email verification), Google
sign-in, and a 30-minute anonymous guest session through
Firebase Authentication. Before building, use Node.js 24.12 or newer:

1. In Firebase project `myquizapp-81df3`, enable Google under
   **Authentication → Sign-in method** and set a support email. Also enable
   **Email/Password** there so users can create accounts and confirm them by
   email link.
2. Confirm the Android app in **Project settings → Your apps** uses package
   `com.myquizapp`. Add the SHA-256 fingerprints for every EAS Android
   certificate used to sign development and release builds. Google sign-in
   also requires SHA-1; add that fingerprint if it is not already registered.
3. To view EAS signing fingerprints, run `npx eas-cli@latest credentials -p
   android`, select a build profile, and view its keystore credentials. Copy
   only the fingerprints; never share the keystore file or password.
4. Set the Google provider **Web client ID** in
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (client ID, not client secret).
5. Copy `Frontend/.env.example` to `Frontend/.env`. Set
   `EXPO_PUBLIC_FIREBASE_API_KEY` from `google-services.json`,
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` from Firebase, and
   `EXPO_PUBLIC_API_URL` to your backend URL.
6. EAS cloud builds do not automatically receive values from your local,
   git-ignored `Frontend/.env`. In the Expo dashboard, add the `EXPO_PUBLIC_*`
   values to the environment matching the profile you build:
   - `development` profile → **development**
   - `preview` profile → **preview**
   - `production` profile → **production**

   Also configure `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`,
   `EXPO_PUBLIC_FIREBASE_APP_ID`,
   `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, and
   `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`. These `EXPO_PUBLIC_*` values are
   included in the client bundle; do not put server secrets in them.

### Email, Google, and guest sign-in

The app supports three ways in:

1. **Email and password** — enable **Email/Password** under
   **Authentication → Sign-in method** in Firebase Console. New accounts must
   confirm a link Firebase emails them before they can log in; the app shows a
   "Check your email" screen with resend and re-check buttons. Firebase itself
   enforces email uniqueness, so a duplicate email gets a friendly
   "already registered" message.
2. **Google** — as described above.
3. **Guest (anonymous)** — a temporary 30-minute session on Android and iOS.

Account identity and display name are managed by Firebase Authentication.
Quiz attempt data remains in Cloudflare D1 and is keyed by Firebase UID.

### Guest sign-in: 30 minutes per device

The app supports a temporary anonymous Firebase guest account on Android
and iOS. In Firebase Console, confirm **Authentication → Sign-in method →
Anonymous** is enabled. The Backend records a SHA-256 hash of the platform
device identifier in D1. A guest session lasts 30 minutes and keeps counting
down while the app is closed, so reopening the app shows the remaining time
under the guest button. When a session expires, the same device may start a
fresh 30-minute session; a device with an active session cannot start another.
The API rejects guest requests after the session expires, and the app signs
the guest out when the timer expires. If the app is published, disclose this
persistent hashed device identifier in its privacy policy and Google Play
Data safety information.

Apply the additive D1 migration before deploying the updated API:

```powershell
cd Backend
npx wrangler d1 execute DB --file database/migrations/0001_anonymous_device_sessions.sql --remote --env development
npx wrangler d1 execute DB --file database/migrations/0008_app_accounts.sql --remote --env development
npm run deploy:development
```

Then rebuild/reinstall the native app because the guest flow uses the native
`expo-application` device identifier module. Firebase's Android ID may change
after a factory reset or signing-key change; Apple's vendor ID can change when
all apps from the vendor are removed. A determined user on a modified/rooted
device can also spoof device identifiers, so this is a strong ordinary-use
limit, not a hardware-backed guarantee against tampering.

### Choose an API URL the device can reach

The Expo dev server reads `EXPO_PUBLIC_API_URL` from `Frontend/.env` when it
starts. For a physical phone using the deployed backend, set it to:

```text
EXPO_PUBLIC_API_URL=https://myquizapp-api-development.sinhashan41.workers.dev/api
```

After changing `.env`, stop Expo and restart it with `npx expo start
--dev-client --clear`. A phone cannot reach a private/LAN address unless it is
on the same network and that address is reachable from the phone. For a local
backend, use your computer's LAN IP (not `localhost` or a VPN-only address).

### Read study PDFs inside the app

The in-app native PDF viewer uses `react-native-pdf` and its Expo config
plugins. After installing dependencies or changing these native modules,
rebuild and reinstall the Android development client; refreshing Metro or
reloading an older development build cannot add native modules:

```powershell
cd Frontend
npx eas-cli@latest build --platform android --profile development
npx expo start --dev-client
```

Install the newly built app on the phone, then open a chapter under Notes. The
PDF is streamed from the authenticated Cloudflare Worker and rendered inside
the app.

### Add the EAS Android signing fingerprints in Firebase

Google sign-in on an Android build is tied to both the Android package name and
the signing certificate. Register the fingerprints for the certificate that
signed the build you install:

1. In a terminal, run `npx eas-cli@latest credentials -p android`.
2. Select the `development` build profile, then view the Android keystore
   credentials. Copy its **SHA-1** and **SHA-256** fingerprints. Do not copy or
   share the keystore file or password.
3. In Firebase Console, open **Project settings** (gear) → **Your apps** →
   select Android app `com.myquizapp` → **Add fingerprint**.
4. Paste the SHA-1 value and save. Choose **Add fingerprint** again, paste the
   SHA-256 value, and save.
5. Also add the fingerprints for the `preview`/release keystores if you will
   install those builds. A build signed by a different keystore needs that
   keystore's fingerprints registered too.
6. Rebuild and reinstall the Android development app after adding fingerprints.
   Then test Google sign-in.

The local Android debug keystore is only for builds signed locally; it does not
replace the EAS development/release fingerprints for EAS cloud builds.
