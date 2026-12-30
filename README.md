<div align="center">
  <img src="apps/web/public/wedraw-icon.png" alt="" width="76" />
  <h1>WeDraw</h1>
  <p><strong>An infinite whiteboard for sketching ideas and working through them together.</strong></p>
  <p>Draw in your browser with no account, or sign in to share a board and edit it live with your team.</p>
  <p>
    <a href="#feature-gallery">Feature gallery</a> ·
    <a href="#try-the-guest-canvas">Run it locally</a> ·
    <a href="#run-the-full-stack">Set up collaboration</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="https://github.com/RAR2025/WeDraw/releases">Releases</a>
  </p>
</div>

<p align="center">
  <a href="docs/images/board-workflow.png">
    <img src="docs/images/board-workflow.png" width="820" alt="WeDraw canvas with an onboarding flow, connected shapes, sticky notes, and the Properties panel" />
  </a>
</p>

## Feature gallery

<table>
  <tr>
    <th align="left">Format canvas text</th>
    <th align="left">Export a drawing</th>
  </tr>
  <tr>
    <td>
      <a href="docs/images/feature-text-formatting.png"><img src="docs/images/feature-text-formatting.png" width="400" alt="Dark-mode editor with bold, italic, underlined, and highlighted text selected" /></a>
    </td>
    <td>
      <a href="docs/images/feature-export.png"><img src="docs/images/feature-export.png" width="400" alt="WeDraw export dialog with PNG, SVG, PDF, and 2× PNG resolution options" /></a>
    </td>
  </tr>
  <tr>
    <td>Style a text box or sticky note without leaving the canvas.</td>
    <td>Export the whole board or a selection as PNG, SVG, or PDF.</td>
  </tr>
</table>

<details>
  <summary><strong>Watch the 8-second editor demo</strong></summary>

  <p>Select two review notes, move them together, and open the export panel from the drawing menu.</p>
  <p align="center">
    <img src="docs/images/editor-demo.gif" width="680" alt="Animated capture of WeDraw selecting and moving two notes, then opening the export dialog" />
  </p>
</details>

The screenshots and demo were captured in the running WeDraw editor. Select a screenshot to view it at full size.

## What you can do

| Sketch locally                                                                                      | Work together                                                                                                    | Share the result                                                                                            |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Pan and zoom the canvas. Draw freehand, add shapes and arrows, and format text and sticky notes.    | Edit the same board over WebSockets with live cursors and personal undo and redo.                                | Choose private, link, or public access and invite editors or viewers.                                       |
| Select, group, move, rotate, or resize elements together. Guest boards reopen from browser storage. | Pin comments to the board, review checkpoints, and restore a saved version. Cloud boards autosave to PostgreSQL. | Export the board or a selection as PNG, SVG, or PDF. Guest drawings can also be exported as editable files. |

## Try the guest canvas

Install Node.js **22.13+** and pnpm **12.30.1**, then run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @wedraw/shared build
pnpm --filter @wedraw/web dev
```

Open [localhost:5173](http://localhost:5173). The guest canvas runs without Firebase or PostgreSQL and saves the drawing in IndexedDB in your browser. You can also open [/local](http://localhost:5173/local) directly.

## Run the full stack

You'll need PostgreSQL 17 through Docker Compose or your own instance. For hosted boards and sign-in, use a Firebase project or the local Firebase Auth emulator. [Firebase setup](docs/AUTHENTICATION.md)

### Configure PostgreSQL

In PowerShell, run the following from the repository root. The block creates both local environment files only when neither exists. If you already have either file, copy the missing template and make sure the password and port in the server's `DATABASE_URL` match your PostgreSQL instance.

```powershell
if (!(Test-Path -LiteralPath .env) -and !(Test-Path -LiteralPath apps/server/.env)) {
  $dbPassword = [guid]::NewGuid().ToString('N')
  (Get-Content -LiteralPath .env.example) -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$dbPassword" |
    Set-Content -LiteralPath .env -Encoding utf8
  (Get-Content -LiteralPath apps/server/.env.example) -replace '^DATABASE_URL=$', "DATABASE_URL=postgresql://wedraw:${dbPassword}@127.0.0.1:5432/wedraw?schema=public" |
    Set-Content -LiteralPath apps/server/.env -Encoding utf8
  Remove-Variable dbPassword
}
```

On macOS or Linux, copy `.env.example` to `.env` and `apps/server/.env.example` to `apps/server/.env`, then fill in `POSTGRES_PASSWORD` and `DATABASE_URL`.

### Start WeDraw

```sh
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Use [API status](http://localhost:5173/status) to check the connection and open [Sign in](http://localhost:5173/login) to access the dashboard. The seed creates development board fixtures. [Auth setup and test accounts](docs/AUTHENTICATION.md)

<details>
<summary>Environment, routing, and shutdown</summary>

| File                                                    | Configuration                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [Root environment template](.env.example)               | PostgreSQL password and host port for Docker Compose                                                         |
| [Server environment template](apps/server/.env.example) | Database URL, API bind address and CORS, Firebase Admin, snapshot thresholds, invitations, and optional SMTP |
| [Web environment template](apps/web/.env.example)       | API proxy, API base URL, Firebase Web SDK, and local emulator URL                                            |

Vite proxies `/api` to Express on port 3001. For a separate API origin, set `VITE_API_BASE_URL` and include the web origin in `CORS_ORIGINS`. A same-origin deployment should also forward WebSocket upgrades on `/api/v1/collaboration`. Liveness and readiness are available at `/api/health` and `/api/ready`. [Transport and access](docs/ARCHITECTURE.md#transport-and-access)

Stop the dev processes with Ctrl+C. Run `docker compose stop` to stop PostgreSQL while retaining its volume. Keep credentials in local environment files or your deployment secret store.

</details>

## How it fits together

| Workspace         | Responsibility                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | React, Vite, and Konva render the editor. Zustand owns the viewport and tools, and TanStack Query loads board metadata. |
| `apps/server`     | Express verifies Firebase sessions and board access, serves REST, and runs the collaboration rooms.                     |
| `packages/shared` | Shared TypeScript and Zod contracts for the web app and API.                                                            |
| `tests/e2e`       | Playwright journeys for the canvas, dashboard, authentication, and collaboration.                                       |

Guest boards use Yjs and IndexedDB. Shared boards exchange Yjs updates over WebSockets. The server persists accepted updates to PostgreSQL before acknowledging saves, and Prisma manages the schema and migrations. [System design](docs/ARCHITECTURE.md) · [Database and recovery](docs/DATABASE.md)

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @wedraw/e2e exec playwright install chromium
pnpm test:e2e
```

Database-backed tests use `TEST_DATABASE_URL`. Authenticated browser journeys also use `TEST_AUTH_EMULATOR_HOST`. The guest canvas and health journeys can run without those services.

[Product requirements](docs/PRD.md) · [Roadmap](docs/ROADMAP.md) · [Progress and verification](docs/PROGRESS.md)
