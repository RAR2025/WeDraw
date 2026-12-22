# CollabDraw

CollabDraw is a collaborative whiteboard project. The workspace includes a Firebase-backed sign-in flow, a board dashboard with durable board CRUD, and an API status page.

## Local setup on Windows

Use PowerShell, Node.js 22.13 or newer, pnpm 12.18.0, and Docker Desktop in Linux container mode. Run these commands from the workspace root.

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
  (Get-Content -LiteralPath apps/server/.env.example) -replace '^DATABASE_URL=$', "DATABASE_URL=postgresql://collabdraw:${dbPassword}@127.0.0.1:5432/collabdraw?schema=public" |
    Set-Content -LiteralPath apps/server/.env -Encoding utf8
  Remove-Variable dbPassword
}
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [API status](http://localhost:5173/status). The page should show **API connected**. Sign in at [http://localhost:5173/login](http://localhost:5173/login) to reach the dashboard at `/dashboard`; boards open in the editor layout at `/board/:boardId`. For account setup, follow [Firebase authentication](docs/AUTHENTICATION.md). You can also call the endpoints directly.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
Invoke-RestMethod http://127.0.0.1:3001/api/ready
```

Vite proxies `/api` to the local Express server. If you change the API port, copy `apps/web/.env.example` to `apps/web/.env` and update `API_PROXY_TARGET`. For a separate deployed API origin, set `VITE_API_BASE_URL` to its API prefix at build time and allow the frontend origin in `CORS_ORIGINS`. For the default same-origin production setup, route `/api` to Express and serve the built SPA for other paths.

Readiness checks PostgreSQL when a database URL is configured. Redis has a separate Compose health check. Prisma deploys the checked-in schema and the development seed creates a demo board and role fixtures. The frontend and API can run with their default settings for the health check alone.

The board API is authenticated with Firebase ID tokens and lives under `/api/v1/boards`: list (`GET`, with `filter`, `search`, `sort`, `order`, `page`, `pageSize`), create (`POST`), detail (`GET /:boardId`), rename (`PATCH /:boardId`), duplicate (`POST /:boardId/duplicate`), favourite (`PUT /:boardId/favourite`), soft delete (`DELETE /:boardId`), and restore (`POST /:boardId/restore`).

Stop `pnpm dev` with Ctrl+C. Run `docker compose stop` to stop the local containers and retain their data volumes.

## Commands

| Command           | Purpose                                                          |
| ----------------- | ---------------------------------------------------------------- |
| `pnpm dev`        | Start the API, web app, and shared package watcher               |
| `pnpm build`      | Build shared contracts, server, and frontend                     |
| `pnpm lint`       | Run ESLint                                                       |
| `pnpm typecheck`  | Check strict TypeScript across the workspace                     |
| `pnpm test`       | Run Vitest and Supertest                                         |
| `pnpm test:e2e`   | Start isolated test servers and run Playwright                   |
| `pnpm db:migrate` | Apply checked-in Prisma migrations using the server database URL |
| `pnpm db:seed`    | Upsert the PostgreSQL demo fixtures                              |

Install Chromium once before running browser tests.

```powershell
pnpm --filter @collabdraw/e2e exec playwright install chromium
pnpm test:e2e
```

See the [roadmap](docs/ROADMAP.md), [architecture](docs/ARCHITECTURE.md), and [progress log](docs/PROGRESS.md).
