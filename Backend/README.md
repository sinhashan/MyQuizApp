# MyQuizApp backend

This is a Cloudflare Worker API. It runs locally on port `8787`, verifies Firebase
ID tokens, reads private quiz content and images from the existing R2 bucket,
and stores only temporary exam and series-mock attempt summaries in D1.

## Local setup

Requirements: Node.js 24+ and npm.

```powershell
cd Backend
npm install
npm run typecheck
```

The ignored `Backend/.env` contains local Worker settings. Keep secrets only in
`.env`; do not commit them or copy them into `.env.example`. If setting up a new
machine, copy `.env.example` to `.env` and set a random `ASSET_SIGNING_SECRET`
of at least 32 characters. `FIREBASE_PROJECT_ID` is the public project ID
(`myquizapp-81df3`); Firebase ID-token verification itself does not require a
service-account key. FCM sending uses a separate least-privilege service
account key stored only as a Cloudflare Worker secret (see Push notifications).

The configured Firebase project, D1 database (`myquizappdb`) and R2 bucket
(`quiz-app-all-data`) are existing resources. The college predictor uses the
cutoff files already in R2 and writes only a separate, versioned derived index
under `College_Cutoff_Data/predictor/`; it does not overwrite the source files.
The study path reads the `quiz-app-all-data` bucket through the
`ALL_BOOKS_BUCKET` binding in `wrangler.jsonc`. It expects a book manifest at
`All_Exam_Data/<EXAM_FOLDER>/<BOOK>/index.json` (for example
`All_Exam_Data/JEE/Physics_DC_Pandey/index.json`) and each chapter's PDF and
exercise JSON under its manifest folder. Chapter manifests may reference
assets either as full public R2 URLs or as paths relative to the book or
chapter folder; both resolve to the same storage key. The API serves those
files only to authenticated app users; chapter answers and solved markers
remain in the user's local app database and are included in the existing
Google Drive backup.
For books whose name does not identify their subject, add a `subject` field
(`PHYSICS`, `CHEMISTRY`, `MATHEMATICS`, or `BIOLOGY`) to the book index.
Sign in to the Cloudflare account that owns those resources:

```powershell
npx wrangler login
```

`npm run dev` runs the Worker on your PC and connects it to the configured
Cloudflare D1 database and R2 bucket. Sign in with `npx wrangler login` first.
It listens on all network interfaces so a physical device on the same LAN can
reach it. **D1 is writable**: temporary attempt summaries and active mock-test sessions
created while testing are stored in that cloud database. Do not use
this mode if the database contains data you do not intend to change.

Use `npm run dev:local` only when you want Wrangler's simulated local D1/R2
resources; local R2 starts empty. `npm run dev:cloud` remains available as an
alias for `npm run dev`.

## D1 migrations

The canonical D1 schema is applied from `database/migrations/` in filename
order. `db:init:local` applies pending migrations to Wrangler's local D1;
`db:init:cloud` applies pending migrations to the configured remote development
database. Most migrations are additive; migration `0007` deliberately removes
the retired standalone daily/weekly quiz tables and their temporary result data.
It does not affect mock-series tables or permanent device/Drive history.

Exam, practice, mock-series, and date-based mock-test result summaries are
retained in D1. They contain test identity, completion time, score, question
counts, and elapsed time; answer selections and solutions are not persisted in
D1. Study progress stores only chapter status and completed/total question
counts. Detailed exam review responses are kept in private R2 for 24 hours;
the scheduled Worker cleanup removes those details but preserves the D1
summary. Study progress and detailed study answers remain available on-device
and can be manually backed up to Google Drive.
The `0002_expire_attempt_responses` migration gives existing response records
an expiry based on their original submission time.

The current attempt-summary tables are `PY_exam_test` for exam/Home test
attempts, `practice_attempts` for practice, and `mock_test` for date-indexed
mock tests. `published_series_tests` is the catalog of published sequential
series content; `series_attempts` stores those series' timed sessions/results.
Attempt categories retain BITSAT and COMEDK separately from the broader JEE
catalog grouping. A date-indexed mock test can be completed once per user,
exam, cadence, and date; the app links completed dates to their saved review.

For isolated local tests using simulated D1:

```powershell
npm run db:init:local
npm run dev:local
```

To apply pending migrations to the existing Cloudflare D1 database, confirm it
is the intended development database before running:

```powershell
npm run db:init:cloud
```

This remote command requires `wrangler login` and changes the Cloudflare D1
schema. It is intentionally not run automatically during startup.
If the D1 database is recreated, update its ID in the `env.development`
`d1_databases` binding in `wrangler.jsonc` before applying migrations. The
Cloudflare dashboard URL is not an environment variable.
`0004_compact_mock_quiz_storage` replaced the former daily/weekly quiz tables.
`0007_remove_legacy_daily_quizzes` removes their remaining temporary quiz and
attempt tables; permanent mock-test history remains on-device and in Drive
backups. Confirm the configured D1 database before running the remote command.

## Push notifications (Android)

FCM HTTP v1 is used for Android notifications. Social challenge pushes are
triggered after challenge creation/acceptance; mock-test announcements and
admin messages are sent through the uploader's authenticated CLI. Challenge
and mock-test data remain in Cloudflare; FCM carries only routing metadata.
Push delivery is best-effort and requires the user to grant Android notification
permission.

In Firebase Console, enable **Project settings → Cloud Messaging → Firebase
Cloud Messaging API (V1)**. Create a dedicated Google Cloud service account with
the least-privilege Firebase Cloud Messaging sending role, then create a key.
Store the JSON key only as the Cloudflare Worker secret
`FCM_SERVICE_ACCOUNT_JSON`; never add it to app configuration or source control.
Set `ADMIN_PUBLISH_TOKEN` as a second Cloudflare secret and the same value in
`Upload-Image-CloudFlare/backend/.env`. Use at least 32 random characters.

The Worker uses the existing `MOCK_TEST_BUCKET` binding and the D1 migration
`0021_push_notifications.sql`. Apply pending development migrations with
`npm run db:init:cloud`, then deploy with `npm run deploy:development`.
After installing the new Android build, users who permit notifications register
their device token and subscribe to the `all_users` FCM topic. Tokens are stored
in D1 per signed-in Firebase UID and are removed when a user signs out.

## Run and check the API

```powershell
npm run dev
```

The API is available at `http://localhost:8787/api`. Check:

- `GET http://localhost:8787/api/health` — Worker/API responds.
- `GET http://localhost:8787/api/ready` — D1 schema and R2 binding are ready. A `503` means to check the local `.env`, apply the schema
  to the intended D1 database, and confirm the Cloudflare R2 binding works.

The authenticated study-library routes are
`GET /api/content/study/index?exam=jee-mains`,
`GET /api/content/study/chapter?book=...&chapter=...`, and
`GET /api/content/study/pdf?book=...&chapter=...`. Authenticated study
progress is available through `GET` and `POST /api/content/study/progress`;
only chapter aggregate counts and status are synchronized.

For the Expo frontend, set `EXPO_PUBLIC_API_URL` in `Frontend/.env` to the API
URL plus `/api`. Use `http://localhost:8787/api` for a browser on this computer,
`http://10.0.2.2:8787/api` for an Android emulator, or your computer's reachable
LAN IP on port `8787` for a physical device. The backend `dev` command listens
on the LAN, and a physical device's origin must be in
`CORS_ORIGINS` when it sends an `Origin` header. Restart Expo after changing
its `.env`.
Signed PDF links in development use the API host from the incoming request, so
they work with localhost, emulator, and LAN URLs without editing `SERVER_URL`.

The frontend reads the backend address from `EXPO_PUBLIC_API_URL`; change that
single setting in `Frontend/.env` when switching between local development and
a deployed Worker. No API-client source changes are needed.

## Prepare the college predictor index

The predictor reads only compact indexes from the backend. Build those indexes
from the source college JSON files already in the remote R2 bucket; the local
`College_Cutoff_Data` folder is not used by the app or this command.

```powershell
cd Backend
npm run colleges:build-predictor-index
```

The command requires `npx wrangler login` and uses the `development`
Cloudflare environment by default. It reads the R2 college catalog and source
files, writes versioned partitions under
`College_Cutoff_Data/predictor/v2/builds/`, then publishes the manifest last.
JoSAA rounds are indexed; CSAB special rounds and ranks that cannot be parsed
as positive integers are excluded. If an institute/branch has no usable latest
year cutoff, the index keeps its latest earlier usable cutoff. Rank comparisons
use CRL for Open seats and category rank for reserved seats, except where the
source notes explicitly identify all cutoffs as CRL ranks.

After confirming the command reports that the index is ready, deploy the API:

```powershell
npm run deploy:development
```

When the R2 cutoff data is refreshed, run the index command again. Each build
uses a new versioned prefix so an interrupted build cannot replace the active
manifest. Old index versions are not deleted automatically; do not remove the
version referenced by `College_Cutoff_Data/predictor/v2/manifest.json`.

## Firebase Authentication

The Android app uses Firebase Authentication with Google as its only sign-in
provider. In Firebase Console, enable Google under **Authentication → Sign-in
method**, set a support email, and add the Android app signing SHA-1 and SHA-256
fingerprints under **Project settings → Your apps → Android app**. Add the
fingerprints for both development and release signing certificates.

Copy the **Web client ID** (not its client secret) from the Google provider's
Web SDK configuration into `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in
`Frontend/.env`. The ID must belong to Firebase project `myquizapp-81df3`.
Copy the Firebase API key from the provided `google-services.json` into
`EXPO_PUBLIC_FIREBASE_API_KEY`. The other Firebase app settings are prefilled
for the registered Android app. Restart Expo after changing `.env`, then make
and install a new Android development build so native Google Sign-In picks up
the updated signing configuration.

For EAS cloud builds, add `EXPO_PUBLIC_FIREBASE_API_KEY`,
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, and the appropriate
`EXPO_PUBLIC_API_URL` as EAS project environment variables for each build
environment. Values in an ignored local `.env` file are not a substitute for
cloud build environment variables.

Firebase Authentication is the source of truth for account identity, email,
display name and profile photo. The backend verifies Firebase ID tokens with
Google's public signing keys; it does not store Firebase account profiles in
D1 or require a service-account private key. The app does not collect phone or
location profile fields. Temporary attempt summaries and session markers are
keyed by Firebase UID in Cloudflare D1 and expire after 24 hours. Detailed
history remains on-device unless the user manually backs it up to Drive. User
IDs from the previous authentication provider differ
from Firebase UIDs, so old quiz history is not automatically attached to Firebase accounts.

For images returned by the API, `SERVER_URL` in `Backend/.env` must use the
same host and port that the client can reach (without `/api`). For Android
emulators use `http://10.0.2.2:8787`; for physical devices use the computer's
LAN IP. `localhost` on a phone refers to the phone itself.

## Cloudflare resources and content

`wrangler.jsonc` binds the existing D1 database ID and R2 bucket. `npm run dev`
runs the Worker locally while connecting to those remote resources;
`npm run dev:local` uses simulated local resources. The API writes and deletes
only attempt-review objects under the `attempt-responses/` prefix; quiz content
and other bucket objects remain untouched. Keep `R2_BUCKET_NAME` aligned with
the hostname embedded in existing image URLs (currently `quiz-app-all-data`).

The study library reads Physics, Chemistry, Mathematics, and Biology chapter
PDFs directly from `Phy_Chem_Math_Bio_Notes/<SUBJECT>/` in the bound Cloudflare
R2 bucket. Authenticated `GET /api/content/notes/:subject/index` requests list
the PDFs from R2; `GET /api/content/notes/:subject/pdf?path=...` returns a
short-lived signed Worker URL. The Worker streams PDF bytes (including
single-range requests) from R2, so the app does not download notes from the
workspace or expose bucket credentials. Keep this key prefix and the subject
folder names unchanged when uploading chapters.

Exam syllabus PDFs are read from the top level of the `Syllabus/` folder in
the same bucket. Authenticated `GET /api/content/syllabus/index` requests list
the PDFs, and `GET /api/content/syllabus/pdf?path=...` returns a short-lived
signed Worker URL for viewing. Upload files such as `JEE_Syllabus.pdf`,
`NEET_Syllabus.pdf`, and `BITSAT_Syllabus.pdf` directly into `Syllabus/`.
Deploy the latest Worker before pointing the frontend at Cloudflare; changing
only `EXPO_PUBLIC_API_URL` cannot add these routes to an older deployment.
An older Worker responds with `Catalog not found` for the syllabus endpoint.

Mock-series tests are read from
`quiz-app-all-data/Weekly_Quiz_of_All_Chapters/All_Json_Files/<EXAM>/<CADENCE>/<NNNN>.json`
in the configured R2 bucket. The exam is one of `JEE`, `NEET`, `BITSAT`,
`CBSE`, or `AIIMS`; cadence is `DAILY`, `WEEKLY`, or `MONTHLY`; the filename
is a sequence number such as `0001.json`. The app checks available test
sequences through `/api/mock-series`, keeps server-side timers and temporary
score summaries in D1, and saves accepted results and selected answers in
device SQLite for dashboard history and Drive backup. The answer key is
reloaded from R2 when reviewing; keep published series files available.
For local development against the configured R2 bucket, run `npm run dev`,
not `npm run dev:local`.

The home-screen mock test calendar uses the separate `mock-test-data` R2 bucket.
Upload `All_Exam_Mock_Test/<EXAM>/index.json` and dated test JSON files at
`All_Exam_Mock_Test/<EXAM>/<CADENCE>/<DD-MM-YYYY>/<file>.json`. The index's
`DAILY`, `WEEKLY`, and `MONTHLY` maps define selectable dates; a date is shown
only while its indexed object exists and is non-empty. The API serves questions
without answer keys and exposes the review payload only after a test is
submitted. Scores, answers, solutions, and question content stay on the device;
D1 stores only the user's exam, cadence, test date, and completion timestamp.
The development Worker binds `MOCK_TEST_BUCKET` to `mock-test-data` in
`wrangler.jsonc`; configure it as an R2 binding rather than adding the dashboard
URL to `.env`.

Apply the D1 migration and deploy the updated Worker before using this flow:

```powershell
npm run db:init:cloud
npm run deploy:development
```

Migration `0007` removes temporary legacy daily/weekly results. Confirm the
configured D1 database before running the remote command. Readiness checks
schema and bucket access, not whether a test file has been uploaded.

## Commands

```powershell
npm run typecheck
npm run build
npm run db:init:local
npm run db:init:cloud
npm run dev
npm run dev:local
npm run dev:cloud
```

`npm run build` performs a Wrangler deployment dry run for the configured
development environment. Deployment itself is not part of local startup; do
not deploy until production-specific bindings, origins and secrets are set up.
