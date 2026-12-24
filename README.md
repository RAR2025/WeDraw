<p align="center">
  <img src="docs/images/wedraw-icon.png" alt="WeDraw icon" width="72" height="72" />
</p>

<h1 align="center">WeDraw</h1>

<p align="center">
  A collaborative whiteboard for small teams who need to sketch, discuss, and revisit ideas together.
</p>

<p align="center">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB" />
  <img alt="Node.js 22" src="https://img.shields.io/badge/Node.js-22-339933" />
  <img alt="PostgreSQL 17" src="https://img.shields.io/badge/PostgreSQL-17-4169E1" />
  <img alt="Prisma 7" src="https://img.shields.io/badge/Prisma-7-2D3748" />
  <img alt="pnpm workspace" src="https://img.shields.io/badge/pnpm-workspace-F69220" />
  <img alt="Tested with Playwright" src="https://img.shields.io/badge/Playwright-tested-2EAD33" />
</p>

![WeDraw canvas editor with drawing tools, shapes, and the properties panel](docs/images/editor-drawing.png)

WeDraw is a full-stack collaborative whiteboard: sign in, open a board from your dashboard, draw on an infinite canvas, and watch teammates' edits and cursors converge live. Edits are persisted to PostgreSQL, so a board survives reconnects and server restarts, and access is enforced server-side for every REST call and WebSocket write.

The root route is also a fully functional local-first guest whiteboard. Guest drawings stay in this browser through IndexedDB and never create backend users, boards, or collaboration sessions. Signing in is optional; cloud import is offered only after explicit confirmation.

## Screenshots

**Dashboard with the create-board dialog**

![WeDraw dashboard showing the create a board dialog](docs/images/dashboard-create-board.png)

**Real-time collaboration with live cursors and an editor roster**

![Three users collaborating on a board with cursors and a connected editor roster](docs/images/collaboration.png)

**Trash with 30-day retention**

![Trash page listing a deleted board with its expiry date](docs/images/trash.png)

**Mobile dashboard**

![WeDraw dashboard on a 375 pixel wide screen](docs/images/dashboard-mobile.png)

**Authentication**

| Sign in (mobile)                                          | Create account                                            |
| --------------------------------------------------------- | --------------------------------------------------------- |
| ![WeDraw sign-in screen on mobile](docs/images/login.png) | ![WeDraw create-account screen](docs/images/register.png) |

## Features

- **Guest and local-first mode** - `/` opens the full drawing canvas without authentication, `/local` is always available, and `y-indexeddb` restores local drawings across reloads and browser restarts. Guest data never leaves the browser unless the user explicitly exports or imports it into a cloud board.
- **Authentication** - Firebase email/password and Google sign-in, registration, password reset, sign-out, and protected routes.
- **Boards dashboard** - Owned and shared boards, favourites, recent boards, search, sorting, create, rename, duplicate, soft delete, restore, and permanent delete from Trash.
- **Infinite canvas** - Pan, zoom (10%-500%), trackpad and touch gestures, an adaptive dot grid, and consistent world coordinates at every zoom level.
- **Drawing and editing** - Freehand, rectangle, ellipse, diamond, line, arrow, text, and sticky note tools; selection, marquee, multi-select, move, resize, rotate, group, layer ordering, eraser, clipboard, and properties panel.
- **Personal undo/redo** - A `Y.UndoManager` scoped to local gestures, so undoing your own work never rolls back a collaborator's edits.
- **Real-time collaboration** - Yjs sync over authenticated WebSockets, conflict-free merging, live cursors, and an editor roster with reconnect support.
- **Durable autosave** - Sequenced binary updates and receipts in PostgreSQL with snapshot compaction; the editor reports Saving, Saved, Offline, and Save failed.
- **Sharing and permissions** - Owner-managed invitations with expiring links, editor/viewer roles, member role changes and removal, leave board, and immediate session invalidation on access changes. Owners can switch a board between private, link, and public access so anyone with the link opens it read-only without an account; public boards appear on the Explore page.
- **Version restore** - Owners can restore a retained checkpoint, which advances the board generation and reconnects live clients.

Planned in the [roadmap](docs/ROADMAP.md): pinned comments, PNG export, offline editing, horizontal scaling with Redis, release testing, and AWS deployment.

## Tech stack

| Layer    | Technology                                                                                                 |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| Frontend | React 19, Vite 7, TypeScript, Tailwind CSS 4, React Router 7, TanStack Query, Zustand, React Konva, Lucide |
| Realtime | Yjs, y-protocols, y-indexeddb, binary WebSocket sync, ephemeral awareness                                  |
| Backend  | Node.js 22, Express 5, TypeScript, Zod, Pino, Helmet, CORS, `ws`                                           |
| Data     | PostgreSQL 17, Prisma 7                                                                                    |
| Identity | Firebase Authentication (Web SDK + Admin SDK)                                                              |
| Email    | `EmailService` port with SMTP (Nodemailer) and null adapters                                               |
| Testing  | Vitest, Supertest, Playwright                                                                              |
| Tooling  | pnpm workspace, ESLint, Prettier, GitHub Actions, Docker Compose                                           |

## Architecture

![WeDraw architecture diagram](docs/images/architecture.svg)

- `apps/web` is the React SPA. Konva renders the canvas, Zustand owns viewport and tool state, TanStack Query caches REST records, and Yjs holds the board document.
- `apps/server` is an Express modular monolith with identity, boards, sharing, collaboration, versions, and email modules. It verifies Firebase ID tokens, resolves board roles from PostgreSQL, and hosts the Yjs WebSocket rooms.
- `packages/shared` holds the Zod schemas and inferred TypeScript types used by both applications.
- PostgreSQL is the durable source of truth: board metadata, memberships, sequenced Yjs updates and receipts, snapshots, versions, invitations, and comments.

Every write is authorized against PostgreSQL inside its transaction, and accepted updates are persisted before they are acknowledged or broadcast. See the [architecture document](docs/ARCHITECTURE.md) for the full design and decision log, and the [database design](docs/DATABASE.md) for the schema and persistence rules.

## Repository structure

```text
WeDraw/
├─ apps/
│  ├─ web/            React SPA: auth, dashboard, editor, invitations
│  └─ server/         Express API, WebSocket collaboration, Prisma schema
├─ packages/
│  └─ shared/         Shared Zod contracts and TypeScript types
├─ tests/
│  └─ e2e/            Playwright browser journeys
├─ docs/              Product, architecture, database, roadmap, progress
├─ design/            Brief and design system notes
└─ compose.yaml       Local PostgreSQL 17 service
```

## Getting started

### Prerequisites

- Node.js 22.13 or newer
- pnpm 12.18.0
- Docker Desktop (Linux container mode) for PostgreSQL, or your own PostgreSQL 17 instance
- A Firebase project for hosted sign-in, or the Firebase Auth emulator for local development

### Local setup on Windows

Use PowerShell. Run these commands from the workspace root.

```powershell
node --version
npm install --global pnpm@12.18.0
pnpm --version
pnpm install --frozen-lockfile
```

Create local configuration once. The commands generate a random development database password and preserve existing env files. If you already configured the root `.env`, use its matching PostgreSQL password and port in the server's `DATABASE_URL`.

```powershell
if (!(Test-Path -LiteralPath .env) -and !(Test-Path -LiteralPath apps/server/.env)) {
  $dbPassword = [guid]::NewGuid().ToString('N')
  (Get-Content -LiteralPath .env.example) -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$dbPassword" |
    Set-Content -LiteralPath .env -Encoding utf8
  (Get-Content -LiteralPath apps/server/.env.example) -replace '^DATABASE_URL=$', "DATABASE_URL=postgresql://wedraw:${dbPassword}@127.0.0.1:5432/wedraw?schema=public" |
    Set-Content -LiteralPath apps/server/.env -Encoding utf8
  Remove-Variable dbPassword
}
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [API status](http://localhost:5173/status). The page should show **API connected**. Sign in at [http://localhost:5173/login](http://localhost:5173/login) to reach the dashboard at `/dashboard`; boards open in the editor layout at `/board/:boardId`. For account setup, follow [Firebase authentication](docs/AUTHENTICATION.md).

You can also call the endpoints directly:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:3001/api/ready
```

Vite proxies `/api` to the local Express server. If you change the API port, copy `apps/web/.env.example` to `apps/web/.env` and update `API_PROXY_TARGET`. For a separate deployed API origin, set `VITE_API_BASE_URL` to its API prefix at build time and allow the frontend origin in `CORS_ORIGINS`. For the default same-origin production setup, route `/api` to Express and serve the built SPA for other paths.

Docker Compose runs PostgreSQL. The API checks PostgreSQL readiness when a database URL is configured. Prisma deploys the checked-in schema and the development seed creates a demo board and role fixtures. The frontend and API can run with their default settings for the health check alone.

Stop `pnpm dev` with Ctrl+C. Run `docker compose stop` to stop PostgreSQL and retain its data volume.

### On other platforms

Install the same Node.js and pnpm versions, start PostgreSQL 17 (for example with `docker compose up -d --wait`), and replace the PowerShell configuration block above by copying `.env.example` to `.env` and `apps/server/.env.example` to `apps/server/.env` with your own database credentials. The remaining pnpm commands are platform-independent.

## Environment variables

Root `.env` (consumed by Docker Compose):

| Variable            | Purpose                                         |
| ------------------- | ----------------------------------------------- |
| `POSTGRES_PASSWORD` | Password for the local `wedraw` PostgreSQL role |
| `POSTGRES_PORT`     | Host port for PostgreSQL (default `5432`)       |

`apps/server/.env` (API):

| Variable                                                                  | Purpose                                                   |
| ------------------------------------------------------------------------- | --------------------------------------------------------- |
| `HOST`, `PORT`                                                            | Bind address and port (defaults `127.0.0.1:3001`)         |
| `CORS_ORIGINS`                                                            | Comma-separated allowed browser and WebSocket origins     |
| `LOG_LEVEL`, `SHUTDOWN_TIMEOUT_MS`                                        | Logging and graceful shutdown                             |
| `DATABASE_URL`                                                            | PostgreSQL connection string                              |
| `FIREBASE_PROJECT_ID`                                                     | Firebase project used to verify ID tokens                 |
| `FIREBASE_AUTH_EMULATOR_HOST`                                             | Local Auth emulator address, when used                    |
| `GOOGLE_APPLICATION_CREDENTIALS`                                          | Path to local Firebase Admin credentials                  |
| `SNAPSHOT_UPDATE_COUNT`, `SNAPSHOT_DOCUMENT_BYTES`, `SNAPSHOT_MAX_AGE_MS` | Document snapshot thresholds                              |
| `APP_WEB_URL`, `INVITATION_TTL_HOURS`                                     | Invitation link base URL and default expiry               |
| `EMAIL_PROVIDER`, `EMAIL_FROM`                                            | `smtp` sends through Nodemailer; `disabled` sends nothing |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`     | Required only for the SMTP (Nodemailer) adapter           |

`apps/web/.env` (frontend, optional):

| Variable                                                                                                 | Purpose                                       |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `API_PROXY_TARGET`                                                                                       | Dev proxy target for `/api`                   |
| `VITE_API_BASE_URL`                                                                                      | API prefix for a separate deployed API origin |
| `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_APP_ID` | Firebase Web SDK configuration                |
| `VITE_FIREBASE_AUTH_EMULATOR_URL`                                                                        | Local Auth emulator URL                       |

Never commit real credentials. `.env`, `.secrets/`, and service account keys are ignored by Git.

## Commands

| Command                             | Purpose                                                          |
| ----------------------------------- | ---------------------------------------------------------------- |
| `pnpm dev`                          | Start the API, web app, and shared package watcher               |
| `pnpm build`                        | Build shared contracts, server, and frontend                     |
| `pnpm lint`                         | Run ESLint                                                       |
| `pnpm typecheck`                    | Check strict TypeScript across the workspace                     |
| `pnpm test`                         | Run Vitest and Supertest                                         |
| `pnpm test:e2e`                     | Start isolated test servers and run Playwright                   |
| `pnpm db:migrate`                   | Apply checked-in Prisma migrations using the server database URL |
| `pnpm db:seed`                      | Upsert the PostgreSQL demo fixtures                              |
| `pnpm format` / `pnpm format:check` | Write or verify Prettier formatting                              |

## Testing

- **Unit tests** (Vitest) cover canvas geometry, element operations, the Yjs document adapter, viewport math, and shared contracts.
- **Integration tests** (Vitest + Supertest against PostgreSQL) cover authentication, board CRUD, sharing and roles, invitation lifecycle, durable update receipts, snapshots, and WebSocket authorization. Database-backed cases skip when `TEST_DATABASE_URL` is unset; Firebase-dependent cases also skip without `TEST_AUTH_EMULATOR_HOST`.
- **End-to-end tests** (Playwright) drive real browser journeys: health, auth, dashboard, editor tools, collaboration with three isolated contexts, autosave and reconnect, and permission checks.

Install Chromium once before running browser tests:

```powershell
pnpm --filter @wedraw/e2e exec playwright install chromium
pnpm test:e2e
```

E2E runs need `TEST_DATABASE_URL` and `TEST_AUTH_EMULATOR_HOST` for the authenticated journeys (see `tests/e2e/playwright.config.ts`). Screenshots in this README were captured from these Playwright runs.

## API

The Express API exposes:

- `GET /api/health`, `GET /api/ready` - liveness and readiness.
- `GET /api/v1/users/me` - identity bootstrap keyed by verified Firebase UID.
- `/api/v1/boards` - list (`filter`, `search`, `sort`, `order`, `page`, `pageSize`), create, detail, rename, duplicate, favourite, soft delete, and restore.
- `/api/v1/boards/:boardId/...` - members, invitations, role changes, removal, and leaving.
- `/api/v1/invitations/...` - invitation preview and acceptance.
- WebSocket collaboration on the same origin - first-message token authentication, then Yjs sync and awareness frames.

REST requests use Firebase ID tokens as bearer credentials, are validated with Zod, and return consistent JSON errors with request IDs.

## Documentation

| Document                                 | Contents                                                  |
| ---------------------------------------- | --------------------------------------------------------- |
| [PRD](docs/PRD.md)                       | Product scope and acceptance criteria                     |
| [Architecture](docs/ARCHITECTURE.md)     | System boundaries, transport, collaboration, decision log |
| [Database](docs/DATABASE.md)             | Schema, constraints, write and recovery rules             |
| [Authentication](docs/AUTHENTICATION.md) | Firebase project and emulator setup                       |
| [Roadmap](docs/ROADMAP.md)               | Phased delivery plan                                      |
| [Progress](docs/PROGRESS.md)             | Implemented work and verification log                     |
