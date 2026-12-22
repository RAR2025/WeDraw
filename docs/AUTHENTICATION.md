# Firebase authentication

CollabDraw uses Firebase for credentials and sessions. The API verifies the Firebase ID token and uses its UID to create or update one PostgreSQL user. Email is profile data. `GET /api/v1/users/me` returns the application user ID, email, and display name. All three come from server-side identity resolution.

## Local Auth emulator

Follow the PostgreSQL setup in [README](../README.md) and apply the migration with `pnpm db:migrate`. Keep your existing `DATABASE_URL` in `apps/server/.env` and set these values there:

```dotenv
FIREBASE_PROJECT_ID=demo-collabdraw
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

Copy `apps/web/.env.example` to `apps/web/.env` if needed and use:

```dotenv
VITE_FIREBASE_PROJECT_ID=demo-collabdraw
VITE_FIREBASE_API_KEY=demo-key
VITE_FIREBASE_AUTH_DOMAIN=demo-collabdraw.firebaseapp.com
VITE_FIREBASE_APP_ID=demo-app
VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
```

Start the emulator from the workspace root:

```powershell
npx --yes firebase-tools@15.0.0 emulators:start --only auth --project demo-collabdraw
```

In another terminal run `pnpm dev`, then open [sign in](http://localhost:5173/login). The [Emulator UI](http://127.0.0.1:4000/auth) lists local accounts. For Google sign-in use the emulator's mock provider popup. Password reset links appear in the emulator terminal. The emulator uses a dedicated demo project and the server rejects emulator settings in production. [Firebase Auth Emulator documentation](https://firebase.google.com/docs/emulator-suite/connect_auth)

Seed fixtures are PostgreSQL-only and have reserved `seed:` UIDs. Create a separate account through the UI to test session flows.

## Hosted Firebase project

1. Register a Web app under **Project settings** in the [Firebase console](https://console.firebase.google.com/). Copy the web app's `projectId`, `apiKey`, `authDomain`, and `appId` into the corresponding `VITE_FIREBASE_*` variables. Configure the same project ID on the API.
2. In **Authentication → Sign-in method**, enable **Email/Password** and **Google**, and select a support email for Google. Under **Authentication → Settings → Authorized domains**, add the frontend hostname. For local development with hosted Firebase, authorize `localhost` and open [http://localhost:5173/login](http://localhost:5173/login). If you use `127.0.0.1`, the IP must be authorized separately. Enable email enumeration protection where available. [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin) · [Authorized domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting) · [Email and password authentication](https://firebase.google.com/docs/auth/web/password-auth)
3. Supply Application Default Credentials to the API. For local Windows development, put the service account JSON in the workspace-root `.secrets/` folder and set `GOOGLE_APPLICATION_CREDENTIALS=../../.secrets/your-service-account.json` in `apps/server/.env`. The project ignores this folder, and Vite blocks it from being served. For hosted deployments, supply credentials through the deployment environment. Leave both emulator settings blank. [Firebase Admin SDK setup](https://firebase.google.com/docs/admin/setup)
4. Firebase's default hosted handler can complete password resets. To use CollabDraw's reset screen instead, configure the password reset email action URL as `https://your-host/reset-password` in **Authentication → Templates**. The SPA reads the Firebase action code from the link. [Custom email action handlers](https://firebase.google.com/docs/auth/custom-email-handler)

## Integration checks

Set `TEST_DATABASE_URL` to the URL of a **separate test database**. Apply migrations there by temporarily setting `DATABASE_URL` to that URL in the same PowerShell session. Use the same emulator and project as above.

```powershell
$env:TEST_DATABASE_URL = Read-Host 'Enter the disposable PostgreSQL test database URL'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:TEST_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
pnpm db:migrate
npx --yes firebase-tools@15.0.0 emulators:exec --only auth --project demo-collabdraw "pnpm test"
```

The command starts the Auth emulator before running Vitest and stops it afterward. If the emulator is already running, use `pnpm test` directly. To check the browser flow separately, use the same emulator command with `pnpm test:e2e`.

Without `TEST_DATABASE_URL`, database integration cases are skipped. Authentication integration and browser cases require both test variables. The emulator tests create disposable users. Close this PowerShell session after testing to clear the overrides.