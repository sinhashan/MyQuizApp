# Frontend

## Study path

The fourth **Study** tab reads book/chapter manifests and chapter assets from
the authenticated backend study-library API. The exam choice is saved on the
device. Per-question solved status, selected options, and answer/solution
visibility are saved locally and included with other app records when the user
backs up through **Dashboard → Backup** or the Study tab's **Backup** button.
Backup uploads a copy to Google Drive; it does not remove local data. The path
shows chapters available in the configured R2 book indexes. Subjects without
an uploaded book index remain empty until their study content is added.

## Quiz history and Google Drive backup

- Exam attempts are written to the device's SQLite database before cloud submission. Mock-series results, selected answers, and available review data are saved locally after the server accepts a result and appear in Dashboard and mock-test history. Exam review responses remain available locally after the server's 24-hour review window.
- Records are partitioned by Firebase UID. Android/iOS use SQLite; web uses AsyncStorage as a compatibility fallback.
- Local storage is app-private but is not encrypted by this implementation. Clearing app data or uninstalling may remove history, so back up before changing devices or reinstalling.
- Backups are manual. Each backup sends only records that are new or changed, compressed into private files in Google Drive's `appDataFolder`. No access token is stored by the app.
- Restore only imports records for the signed-in Firebase UID and merges newer records. It does not erase or replace local history.
- Shared history is a separate, owner-authorized transfer: the sender creates an encrypted file and sends its recovery code separately. The recipient confirms import while signed into their own account; imported records remain labeled in a separate Shared history section and are never submitted as the recipient's own quiz attempts.
- Deleting a shared record removes only that device's copy. It does not affect the sender's history or Drive backup.

### One-time setup

1. In the Google Cloud project used by Firebase, enable the Google Drive API.
2. In Google Auth Platform > Data access, add `https://www.googleapis.com/auth/drive.appdata` and save the change.
3. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `Frontend/.env` to the existing Web OAuth client ID for this Firebase project. Do not put an OAuth client secret in the app.
4. Rebuild and install the Android development client (`npx expo run:android`); Expo Go does not include the native Google Sign-In module.

### User steps

1. Sign in to MyQuizApp.
2. From Home, tap the cloud icon, then **Back up now**. Approve the Google Drive access prompt with the Google account that matches the quiz account's email.
3. On a replacement device, sign in with the same quiz account and Google account, open the same screen, and tap **Restore from Drive**.

### Sharing history with another account

1. The history owner signs in, opens **Quiz data backup**, and taps **Create and share transfer file**.
2. Share the generated `.myquizbackup` file with the intended recipient. Send the displayed 64-character recovery code separately using a trusted channel; anyone with both can read the quiz history.
3. The recipient signs into their own MyQuizApp account, opens **Quiz data backup**, chooses the shared file, enters the recovery code, reviews the record count, and confirms import.
4. Imported records appear under **Shared history**, separate from the recipient's own attempts. The recipient can delete their local copy without changing the sender's copy.

Shared transfer is currently Android-only and requires a rebuilt native app. The transfer includes saved question content, selected answers, and review data. Only share it with someone authorized to see those details.

Drive backup currently works in the Android app. Shared transfer also requires the Android app. An internet connection and Google Drive authorization are required for Drive backup/restore; local records remain on the device when offline.

