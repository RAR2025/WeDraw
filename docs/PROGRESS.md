# WeDraw progress

## Phase 0 — Planning and agent configuration

The starting workspace was empty. File inspection found no source, package manifests, or Git metadata.

- Authored the [PRD](PRD.md), [architecture](ARCHITECTURE.md), [database design](DATABASE.md), and [roadmap](ROADMAP.md).
- Added [repository instructions](../AGENTS.md) and six repository-local agent skills.
- Phase 0 established the planning baseline for the implementation phases.

### Verification

All six skills passed the skill-creator validator. A documentation check verified all 12 requested files, 31 internal links, and the complete phase sequence from 0 through 14.

Project lint, type checking, tests, and build were not run because the workspace has no package manifests or application tooling.

For subsequent tasks, record the phase, delivered changes, decisions or links to decision entries, commands actually run and their outcomes, and pending work.

## Phase 1 — Workspace setup

- Initialized the strict TypeScript pnpm workspace at `apps/web`, `apps/server`, `packages/shared`, and `tests/e2e`. Added the lockfile, environment examples, and [PowerShell startup instructions](../README.md).
- Added an Express server with validated configuration, request IDs, Pino, Helmet, CORS, JSON error responses, and graceful shutdown. The React status page checks the live API through Vite's proxy.
- Added PostgreSQL and Redis Compose services with named volumes and health checks, Prisma migration deployment and a connectivity seed command, and a GitHub Actions verification workflow.
- Recorded workspace, proxy, and readiness decisions in the [architecture decision log](ARCHITECTURE.md#decision-log). Authentication and drawing begin in their roadmap phases.

### Verification

- `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, and `pnpm build` passed on Windows with Node.js 22.23.4 and pnpm 12.18.0. Vite reported two dependency annotation warnings from Zod and completed the build.
- `pnpm test` passed all six Vitest/Supertest cases. `pnpm test:e2e` passed both cases in Playwright Chromium. The browser check covered live API status, keyboard refresh, an unavailable response and recovery, and overflow at 320, 375, and 1440 pixels. Reviewed the 375 and 1440 pixel screenshots locally.
- `pnpm dev` served the web page, direct liveness and readiness, and proxied liveness over loopback.
- `docker compose config --quiet` passed and `docker compose up --wait` reported both services healthy in an isolated Docker Desktop project. `pnpm db:migrate` reported zero pending migrations and `pnpm db:seed` successfully executed its connectivity probe against PostgreSQL.
- GitHub Actions execution is pending a hosted repository. The local workspace has no Git metadata.

## Phase 2 — Authentication and database foundation

- Added the Prisma migration for users, boards, memberships, updates, snapshots, versions, invitations, and comments. Ownership comes from the board owner FK. PostgreSQL checks prevent delegated ownership and reject cross-board replies and restore references. The internal update writer allocates sequences under a board lock in the same transaction as the binary write.
- Added Firebase Google and email sign-in, registration, session persistence, password reset, sign-out, and a protected account page. The API verifies Firebase ID tokens, upserts by the verified UID, and exposes `GET /api/v1/users/me`. Board-role middleware resolves access from PostgreSQL.
- Added idempotent development fixtures, a local Auth emulator configuration, authentication and database integration coverage, and [Firebase setup instructions](AUTHENTICATION.md). See [ADR-007 and ADR-008](ARCHITECTURE.md#decision-log) for identity, ownership, sequencing, and readiness decisions.

### Verification

- Frozen install, lint, formatting, strict type checking, and build passed on Windows. Vite reported dependency annotation warnings and a frontend bundle size warning.
- Applied the migration to fresh PostgreSQL 17 containers. Ran the development seed twice and confirmed three fixture users and one fixture board. Migration deploy against the populated database reported no pending migrations.
- All 14 Vitest/Supertest cases passed with PostgreSQL and the Firebase Auth Emulator. Coverage includes denial paths, concurrent identity bootstrap, profile updates, role checks, referential integrity, and concurrent sequence allocation with rollback.
- Reviewed the sign-in screen at 375 px and registration at 1440 px using Chromium screenshots. Hosted Firebase configuration and sign-in were outside the local verification.
- All four Playwright cases passed, including protected-route redirects, email registration and login, persistence after reload, logout, password recovery, and the emulator's Google popup. `pnpm --filter @wedraw/server exec prisma validate` passed.

### Local Firebase credentials

- Moved the local service account into the ignored workspace-root `.secrets/` directory and configured its relative path in the server environment. The browser uses the Firebase Web SDK, and Express uses the Firebase Admin SDK with Application Default Credentials.
- Lint, type checking, and build passed. A read-only Firebase Admin lookup verified the relocated credential. A focused Vite check served the login page and returned HTTP 403 for the private key and the server env file. Skipped the full test suites at the user's request.

### Hosted Google sign-in hostname

- Confirmed the hosted Google provider is enabled and Firebase authorizes `localhost`. Set Vite's default dev hostname to `localhost`, kept Playwright's isolated host explicit, and distinguished Firebase hostname errors from disabled sign-in methods.
- A focused Chromium smoke check reached the live Google account sign-in page from localhost. `pnpm lint`, `pnpm -r run typecheck`, and `pnpm -r run build` passed. The root typecheck wrapper hit a Windows lock on the Prisma engine while the API was running, so recursive checks used the existing generated client. Full test suites were skipped.

## Phase 3 — Dashboard and board CRUD

- Added the `/api/v1/boards` REST module: paginated listing with `filter` (`all`, `owned`, `shared`, `favourite`, `recent`, `trash`), case-insensitive title search, sorting, creation, detail, rename, per-user favourite toggling, duplication, soft deletion, and restoration. Board ownership comes from the owner foreign key and is created with the board insert in one transaction. The existing membership middleware enforces roles: any member can read, favourite, or duplicate; only owners can rename, delete, or restore. Trash is owner-only and deleted boards are excluded from every other query.
- Added the `board_favourites` table (Phase 3 migration) so stars are per user. Duplication copies the current generation's snapshot and update tail into a new board owned by the caller, without copying memberships, favourites, comments, or versions. See [ADR-010 and ADR-011](ARCHITECTURE.md#decision-log).
- Added shared Zod contracts for board queries, requests, and responses, and wired the router into the Express app with JSON body limits and body-parser error mapping.
- Rebuilt the frontend around a SaaS dashboard: indigo light/dark design tokens, responsive sidebar with a mobile drawer, top navigation, profile dropdown, keyboard-accessible native dialogs and menus, toasts, board cards with deterministic previews, Favourites, Recent, My boards, and Shared with me sections, search, sorting, create/rename/duplicate/favourite/delete/restore flows, a Trash page, and an Account settings page with theme selection. All board state is served by TanStack Query with loading skeletons, empty states, and error states.
- Added the `/board/:boardId` editor route with a responsive editor layout, board metadata, working favourite control, and clearly disabled canvas tools until Phase 4.
- Updated the authentication e2e journey for the new dashboard destination and added `tests/e2e/dashboard.spec.ts` for desktop and mobile flows.

### Verification

- `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, and `pnpm build` passed on Windows with Node.js 22.23.4 and pnpm 12.18.0. Vite repeated the pre-existing Zod annotation warnings and the frontend bundle-size warning.
- Applied both migrations to the local PostgreSQL database and to a disposable `wedraw_test` database.
- `pnpm test` with the test database and Firebase Auth Emulator passed all 25 Vitest/Supertest cases. The new coverage includes shared board contracts, owner-only trash and restore, role denials, per-user favourites, pagination/search/sort, and independent duplication of snapshot/update content. Without those services, 12 cases pass and 13 integration cases skip.
- `pnpm test:e2e` with the emulator and test database passed all 6 Playwright cases: health, authentication (email and Google popup), and the dashboard journeys at 1440 px desktop and 375 px mobile. The dashboard tests cover create, Escape-to-close, rename, favourite, search, sort, duplicate, trash, restore, profile menu, theme switching, the editor route, and 320/375/1440 px overflow checks. Reviewed the captured dashboard, dialog, editor, trash, profile menu, and auth screenshots.
- Hosted Firebase sign-in and GitHub Actions were not exercised in this task.

## Phase 4 — Infinite canvas foundation

- Added the React Konva stage, responsive viewport, adaptive dot grid, and world-space shape rendering. Selection and presence have reserved overlay components. Board navigation, name, favourites, and theme still work in the editor.
- Added hand panning, Space and middle-button drag, arrow-key panning, pointer-anchored wheel zoom, trackpad scrolling and pinch zoom, and one- and two-finger touch gestures. Floating zoom controls clamp to 10%–500%, reset to the origin, and fit element bounds when available.
- Each mounted board creates a local Y.Doc and a typed element adapter. Zustand holds viewport and tool state separately. The board route lazy-loads the canvas runtime. See [ADR-012](ARCHITECTURE.md#decision-log).
- Drawing, selection, sharing, and undo/redo controls are disabled until their feature phases. The local canvas does not yet load or save board document updates.

### Verification

- Passed `pnpm lint`, `pnpm -r run typecheck`, and `pnpm -r run build`. Vite emitted its Zod annotation and entry bundle-size warnings, and the editor built into its own chunk.
- Passed all five focused viewport unit tests covering coordinate conversion, pointer and pinch anchoring, zoom limits, panning, resize centering, and fit calculations.
- A focused Chromium check in React Strict Mode passed middle-button and Space drag, wheel zoom, trackpad-style wheel panning and pinch, touch panning and pinch with emulated touch input, zoom limits, reset, fit to a Yjs element, and responsive resizing. Full test suites were skipped.

## Phase 5 — Drawing tools

- Added a strongly typed element model as a discriminated union for rectangle, ellipse, diamond, line, arrow, freehand, text, and sticky note elements. Every element has a UUID, canonical world geometry, rotation, layer order, optional group ID, and a shared style record.
- Reworked the Yjs document adapter so each element is a `Y.Map` with nested shared types: a `Y.Map` for editable style, a `Y.Text` for textual content, and a `Y.Array<Y.Map>` for stroke points. Invalid records are skipped on read.
- Added `Y.UndoManager` with an explicit `wedraw:local` origin. Pointer gestures keep transient previews in Zustand and commit exactly one Yjs transaction on completion, so one drag, resize, rotation, freehand stroke, paste, group, reorder, or property change forms one undo unit. Remote origins are excluded from local history. See [ADR-013 and ADR-014](ARCHITECTURE.md#decision-log).
- Implemented click-drag drawing for every shape and line tool with Shift constraints, negative-direction normalization, minimum-size rejection, and Escape/pointer-cancel aborts. Freehand strokes are simplified with Ramer-Douglas-Peucker before commit, and drawing previews never write to the document.
- Implemented inline text editing for text and sticky elements through a positioned textarea overlay, single and Shift multi-selection, marquee selection, drag move, eight-handle resize, rotation, copy/cut/paste/duplicate, delete, drag eraser, group/ungroup, and layer ordering.
- Added a contextual properties panel for fill, stroke colour and width, opacity, font size and alignment, layer and group actions, and live geometry/layer readouts. With no selection it edits defaults for new elements.
- Added the full tool rail with undo/redo history controls, keyboard shortcuts for tools, editing, history, clipboard, grouping, ordering, deletion, and nudging. Shortcuts are ignored while focus is in an input, textarea, select, or contenteditable editor.

### Verification

- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, and `pnpm build` passed. Vite repeated its Zod annotation and bundle-size warnings.
- `pnpm test` passed the canvas suites: element geometry (negative directions, Shift constraints, rotated hit tests, rotated resize anchors, group scale/rotate, linear point scaling), freehand simplification, element operations (ordering, grouping, clipboard remapping), and the Yjs document adapter (all eight element types, nested style/text/point updates, serialization, single-transaction undo, redo, deletion, and origin isolation).
- Four Playwright editor journeys passed in Chromium: every drawing tool, move/resize/rotate with undo and redo, Shift-square and negative-direction drawing, zero-size and cancelled interactions, inline sticky/text editing with shortcut isolation, properties changes, marquee and multi-select, group/ungroup, clipboard operations, layer ordering, eraser, select-all/delete/undo, panning with the hand tool, zoomed coordinate consistency, keyboard tool shortcuts, and a 375 px mobile drawing flow with no horizontal overflow. Reviewed the captured editor screenshot.

### Remaining limitations

- The document is local to the mounted editor. It does not load or save through PostgreSQL until Phase 7, and no remote peers synchronize until Phase 6.
- Two-finger pinch remains available with the hand tool; while a drawing tool is active, the first touch draws instead.
- Text wrapping uses canvas metrics and can differ by a pixel or two from Konva's rendering. Shape labels and nested groups are not supported.
- Multi-selection resize scales positions and sizes (individual rotations are preserved rather than sheared).

### Canvas text formatting

- For text boxes and sticky notes, Properties shows Bold, Italic, Underline, and Highlight controls. The formatting applies to entire elements, previews while typing, and persists in Yjs. The same formatting carries through SVG, PNG, and PDF exports. See [ADR-029](ARCHITECTURE.md#decision-log).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest passed 75 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning.
- Chromium self-check verified live formatting, rendered highlights, keyboard toggles, and viewport fit at 320, 375, and 1440 px. See the [mobile](../evidence/self-check/guest__text-formatting__375.png) and [desktop](../evidence/self-check/guest__text-formatting__1440.png) captures.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts --grep 'formats text and sticky' --workers=1` passed on rerun after the test reset the viewport before selecting the reloaded text. The runner stalled after reporting the pass and was stopped.

### Board menus and Trash retention

- Fixed card menu clipping by rendering the shared menu outside card overflow and positioning it within the viewport. A Chromium check passed at 320, 375, and 1440 px before the final Trash UI adjustment.
- Added page-level Select all and Delete, checkboxes that appear after Select all, and a three-dot menu with Restore board and Permanently delete. Single and bulk deletion share a confirmation dialog.
- Added owner-only permanent deletion and a 30-day Trash cutoff. The API checks for expired boards every 15 minutes and removes board dependents atomically. See [ADR-015](ARCHITECTURE.md#decision-log).
- Before the final UI adjustment, a disposable PostgreSQL smoke check passed migration deployment, access and Trash guards, dependent cleanup, and the 30-day cutoff. Test cases were skipped for the final adjustment as requested.
- The final selection-mode adjustment passed targeted formatting, lint, and web type checking.

## Repository publishing hygiene

- Expanded `.gitignore` coverage for nested dependencies, build/test output, tool caches, local credentials, private keys, and local database files. Kept `.env.example` templates eligible for GitHub.
- Added ignore rules for common agent skill folders while leaving agent instruction and configuration files unaffected.
- The workspace does not currently have Git metadata, so tracked-file status and whether any existing credential was committed could not be verified.

### Verification

- `git check-ignore --no-index` in an isolated temporary Git repository passed 10 checks for ignored local env/credential/key/database/build/test files, retained `.env.example`, and a regular source file.
- Ignore checks for nested `node_modules` and the current `.agents/skills` folder passed; `.claude/agents` remains eligible for GitHub.
- `pnpm exec prettier --check docs/PROGRESS.md` passed.

## Phase 6 — Real-time collaboration

- Added authenticated per-board WebSocket rooms with Yjs state-vector and incremental binary synchronization. Both write-bearing message types enforce board roles. Added origin and frame validation, bounded buffering, heartbeats, and room expiry.
- Added ephemeral cursor presence with server-derived names and colours, an editor roster and connection status, and jittered reconnects that preserve mounted undo history. Viewers can pan and zoom.
- Added isolated browser fixtures using local Firebase Auth and PostgreSQL memberships. See [Phase 6 live synchronization](ARCHITECTURE.md#phase-6-live-synchronization) for conflict behavior and room lifetime.

### Verification

- `pnpm db:migrate` applied all three migrations to a disposable PostgreSQL 17 database. `pnpm test` passed all 54 tests with the database and Firebase Auth Emulator.
- `pnpm test:e2e --workers=1` passed 10 of 11 cases. The new test passed with three isolated Chromium contexts. It covered initial sync, concurrent creation, duplicate delivery, same-property conflicts, remote deletion, local undo and redo, cursor presence and roster cleanup, reconnect and replay, both viewer write paths, stale room IDs, membership changes, and board isolation. Reviewed the 375 px and 1440 px captures and verified no horizontal overflow at 320 px.
- The desktop dashboard test timed out at its standalone **Restore board** button locator. The existing Trash UI presents **Restore board** inside the board actions menu. An earlier parallel run also encountered an intermittent dashboard sort assertion.
- `pnpm lint`, `pnpm typecheck`, `pnpm -r run typecheck`, and `pnpm build` passed. Vite reported its existing Zod annotation and entry bundle size warnings. `pnpm format:check` reported a formatting issue in `.github/workflows/ci.yml`.

## Local Docker setup follow-up

- Removed Redis from local Compose and its port setting from the root environment template. PostgreSQL is the only Compose service for the single-instance monolith. See [ADR-017](ARCHITECTURE.md#decision-log).
- `docker compose config --quiet` passed. Compose listed only the `postgres` service and `postgres-data` volume. The Docker engine reported zero running WeDraw Redis containers.
- `pnpm lint`, `pnpm typecheck`, and `pnpm build` passed. `pnpm test` passed 41 tests and skipped 13 service-backed tests because the integration environment variables were unset.

## Phase 7 — Persistence and autosave

- PostgreSQL now stores sequenced Yjs binary updates and durable receipts. Writes and snapshots share a board row lock. Authorized sessions load snapshots and replay updates lazily, and duplication copies a consistent committed document.
- Added configurable count, encoded document growth, and elapsed-time snapshot thresholds. Snapshot replacement and deletion of covered update rows are atomic, and receipts survive compaction. Server shutdown drains queued saves and snapshot work.
- Added Saving, Saved, Offline, and Save failed to the editor. Reconnects retry pending in-memory updates with their original IDs. Saved follows durable confirmation, and cursor awareness stays ephemeral.
- Documented [the recovery algorithm and snapshot settings](DATABASE.md#document-write-and-recovery-rules) and the [durable wire protocol](ARCHITECTURE.md#phase-7-durable-synchronization).

### Verification

- `pnpm db:migrate` passed on fresh and populated PostgreSQL 17 databases. The populated upgrade preserved the pre-existing head, update sequence, and binary payload.
- `pnpm lint`, `pnpm typecheck`, and `pnpm test` passed with the disposable database and Firebase Auth emulator. All 59 Vitest cases passed, including content comparisons after compaction and restart, a real database connection interruption, duplicate receipts, concurrent writes during compaction, and empty-board loading.
- `pnpm build`, targeted Prettier checks, and `git diff --check` passed. Vite reported its existing dependency annotation and bundle-size warnings.
- `pnpm test:e2e --workers=1` passed 10 of 11 Chromium cases. The collaboration journey passed all four save states, reconnect and replay, refresh recovery, duplication of a compacted board, and permission checks. Reviewed the 375 px and 1440 px captures and checked overflow at 320 px. The existing desktop dashboard test still times out at its standalone Restore board button locator.

## Phase 8 � Sharing and permissions

- Added the owner-managed sharing API under `/api/v1/boards/:boardId`: member listing, invitation creation with EDITOR or VIEWER roles and a 1�720 hour expiry, invitation listing and revocation, member role changes, member removal, and leaving a board. Invitation acceptance and preview live under `/api/v1/invitations`. Owners keep exclusive control of invitations and member administration; every member can read the member list, and members can remove themselves.
- Invitations use 256-bit random base64url tokens. PostgreSQL stores only the SHA-256 digest, the optional invited email, role, issuer, expiry, and redemption or revocation timestamps. Acceptance locks the invitation and board rows and resolves expiry, revocation, redemption, deleted boards, and email binding before upserting membership and marking redemption in one transaction. The owner cannot be removed, demoted, or leave, which protects the last owner.
- Added an in-process access event bus. Role changes, removals, and leaves close affected WebSocket sessions immediately with the access-changed code, and version restores close all board sessions with the generation-changed code. Sockets also recheck PostgreSQL on authentication, heartbeat, sync requests, and every durable write, so authorization does not depend on the event alone.
- Added owner-only version restoration. A restore locks the board, creates the next generation from the version state, resets the sequence head, records a new version linked to the restored checkpoint, and invalidates live sessions.
- Added the `EmailService` port with a local HTML preview adapter, a dependency-free SES v2 adapter using SigV4, and recording or null adapters for tests. Automated tests never send real email.
- Added the accessible Share dialog to the editor with role descriptions, member roles, removal confirmation, invitation expiry selection, created-link copying, pending invitation revocation, and leave-board confirmation. Added the invitation acceptance page and preserved the requested route through sign-in.
- Recorded [ADR-019 through ADR-022](ARCHITECTURE.md#decision-log) and updated the [database design](DATABASE.md).

### Verification

- `pnpm lint`, `pnpm typecheck` (shared, server, web, and e2e), and `pnpm build` passed. Vite repeated its existing Zod annotation and bundle-size warnings.
- `pnpm test` with `TEST_DATABASE_URL` passed 70 tests and skipped 10 emulator-dependent tests. With the local Auth emulator as well, all 80 Vitest/Supertest cases passed. New integration coverage includes the full owner/editor/viewer/outsider matrix for board and sharing routes, invitation acceptance and single use, expiry, revocation, email binding, token-digest storage, member role changes and removals, owner protection, leaving, owner-only version restore, and live WebSocket closes for demotion, removal, and restore.
- `pnpm test:e2e --workers=1` passed 10 of 11 Chromium cases. The collaboration journey initially caught a regression from the always-mounted Share dialog duplicating the �View only� label; unmounting the closed dialog fixed it and the journey passed on rerun. The desktop dashboard case still times out at its standalone �Restore board� locator, which predates this phase because the Trash UI exposes restore inside the board actions menu.
- `pnpm format:check` reports the same nine pre-existing unformatted files, including `.github/workflows/ci.yml`; all files changed in this phase are formatted.

### Remaining limitations

- Immediate access invalidation is in-process. The heartbeat and transactional checks remain the backstop until Phase 11 adds cross-instance notifications.
- The SMTP adapter reads credentials from the environment; deployments using a secret manager need to inject them there.
- Expired and revoked invitations remain as history and are not purged automatically.

### Canvas colour defaults

- Changed the default element stroke to black and replaced the stroke presets with ten natural colours. The existing custom colour input remains available for any other colour.
- `pnpm exec vitest run apps/web/src/editor/canvas/element-model.test.ts`, web type checking, and repository lint passed.

### Revoked invitation retention

- Revoked, unredeemed invitations are now deleted five days after revocation by a background cleanup worker started with the API. Rows are purged in batches under row locks; pending, accepted, and recently revoked invitations remain. The [database design](DATABASE.md) records the retention rule.
- `pnpm exec vitest run apps/server/src/sharing/routes.integration.test.ts` passed all 7 cases, including the new retention case. Server and web type checking and repository lint passed.

### Marquee selection tint

- The drag-selection rectangle uses a translucent blue fill and a dashed blue border in both themes. The fill colour includes its alpha so Konva renders the grid through the overlay.
- Chromium self-check verified the tint, keyboard activation, and clearing on release or Escape. The canvas had no horizontal overflow at 320 px and no console errors during the check. Captures are available for [mobile light](../evidence/self-check/canvas__drag-light__375.png), [desktop light](../evidence/self-check/canvas__drag-light__1440.png), and [desktop dark](../evidence/self-check/canvas__drag-dark__1440.png).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest ran 73 tests and skipped 32 database- or emulator-dependent tests. Vite reported its bundle-size warning.

### Multi-selection outlines

- The local selection overlay outlines each selected element in blue and keeps the shared transform frame and handles. The outlines use preview geometry while moving, resizing, or rotating a multi-selection.
- Chromium verified the outlines, keyboard deselection, and viewport fit at 320, 375, and 1440 px, plus the move preview on desktop. See the [mobile](../evidence/self-check/guest__multi-selection__375.png) and [desktop](../evidence/self-check/guest__multi-selection__1440.png) captures.
- `pnpm lint`, `pnpm test`, and `pnpm build` passed. Vitest passed 75 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning. `pnpm typecheck` passed on rerun after the browser test guarded against missing pixel data.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts --grep 'outlines individual elements' --workers=1` passed for marquee and Shift selection. The runner stalled after reporting the pass and was stopped.

### Frosted shape fills

- Rectangle, ellipse, and diamond fills now blend 72% toward white and render fully opaque, so chosen colours read as light frosted tints while the dot grid no longer shows through. Sticky notes keep their own fill, and stroke and text colours are unchanged.
- Web type checking, repository lint, and the element style tests passed.

### Theme-aware stroke default

- Added white to the stroke palette and made the default stroke follow the theme: white in dark mode and black in light mode. Switching themes updates the default only while it is still one of those two values, so a custom default is preserved.
- Element style tests, web type checking, and repository lint passed.

## Project rename to WeDraw

- Renamed the product, workspace package scope (`@wedraw/*`), API service identifier, Firebase app name, emulator demo project, theme storage key, Yjs local origin, email defaults, icon, tests, and documentation from CollabDraw to WeDraw.
- Renamed the local PostgreSQL role and databases to `wedraw` and `wedraw_test`, updated the local server environment, and recreated the Compose service. The hosted Firebase project ID and the workspace folder keep their existing names because they are external or path-bound identifiers.

### Verification

- `pnpm lint` and `pnpm -r run typecheck` passed. The root `pnpm typecheck` wrapper could not run `prisma generate` because the already-running dev server held the Windows Prisma query engine DLL.
- 74 Vitest cases passed with the renamed test database, and all 84 passed with the Auth emulator using the renamed demo project.
- `pnpm -r run build` passed with the existing Vite warnings.
- Playwright passed 10 of 11 Chromium cases. The desktop dashboard case still times out at its pre-existing standalone �Restore board� locator.

## Phase 14 — WeDraw logo refresh

- Replaced the shared WeDraw mark and favicon with the supplied PNG. The guest and collaborative editors, dashboard navigation, authentication screens, Explore, and branded fallback screens use the same asset as the README. Header slots preserve the image proportions.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest passed 73 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts --grep 'same loaded logo' --workers=1` reported the logo regression passed. The runner was stopped when it stalled after the test result. Chromium also checked the built guest canvas, sign-in, Explore, public board fixture, and missing page at 320, 375, and 1440 px. The check verified image loading, no horizontal overflow, and keyboard focus on the home links. The signed-in dashboard was checked through the shared component in source. See the [mobile](../evidence/self-check/guest__new-logo__375.png) and [desktop](../evidence/self-check/guest__new-logo__1440.png) captures.

### Compact brand mark and guest navbar

- Recreated the reference's compact W-and-pencil mark as a transparent 256 px PNG for the shared logo and favicon. The guest navbar uses a rounded pill with a menu divider and a two-tone wordmark that stays visible on narrow screens.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest passed 73 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts --grep 'guest wordmark|same loaded logo' --workers=1` reported both cases passed. The runner stalled after the results and was stopped. Chromium verified both themes at 320, 375, and 1440 px, including image transparency, keyboard access to the menu, and layout fit. See the desktop captures in [light mode](../evidence/self-check/guest__brand-pill-light__1440.png) and [dark mode](../evidence/self-check/guest__brand-pill-dark__1440.png).

## README overhaul

- Rewrote the root [README](../README.md) as a developer-facing project overview: product summary, screenshots, feature list, tech stack, architecture diagram, repository layout, the preserved Windows setup instructions, environment variable reference, commands, testing approach, API summary, and documentation index.
- Added `docs/images/` with eight curated captures from the Playwright runs in `tests/e2e/test-results` (editor, collaboration, dashboard dialog, Trash, mobile dashboard, sign-in, registration, and the app icon) plus an authored architecture diagram. `test-results` stays ignored, so the README copies are the tracked images.

### Verification

- Checked that every README image and document link resolves to an existing file.
- `pnpm exec prettier --check README.md docs/images/architecture.svg` passed after formatting.

## Email delivery through Nodemailer SMTP

- Replaced the AWS SES v2 adapter (SigV4 signing and the AWS credential settings) with a Nodemailer SMTP adapter in `apps/server/src/email/smtp.ts`. `EMAIL_PROVIDER` now accepts `preview`, `smtp`, or `disabled`. Configuration uses `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_SECURE` (defaults to TLS on port 465), `SMTP_USER`, and `SMTP_PASSWORD`; `SMTP_HOST` is required for the SMTP provider outside tests, and `SMTP_PASSWORD` is required when `SMTP_USER` is set.
- Kept the `EmailService` port unchanged, so sharing code and the preview, recording, and null adapters are untouched. The SMTP adapter accepts an injected transport for tests. Recorded the change in [ADR-022](ARCHITECTURE.md#decision-log) and updated the README, `.env.example`, and stale references.

### Verification

- `pnpm --filter @wedraw/server run typecheck` and `pnpm lint` passed.
- `pnpm test` passed 56 Vitest cases and skipped 27 database- or emulator-dependent cases. The email suite passed all 6 cases, covering the null, recording, and preview adapters, provider selection, SMTP sending through a stub transport, and SMTP failure propagation.

## Remove the HTML email preview adapter

- Deleted the preview adapter that wrote every outgoing email as an HTML file under `.mail-preview`, along with `EMAIL_PREVIEW_DIR`, the `.mail-preview` ignore rule, and the existing generated directory. `EMAIL_PROVIDER` now accepts only `smtp` or `disabled` and defaults to `disabled`, so no local mail files are produced and unconfigured environments skip email. `createEmailService` no longer takes a logger.
- Updated the email tests, `.env.example`, README, ADR-022, and the architecture email summary.

### Verification

- `pnpm --filter @wedraw/server run typecheck` passed.
- `pnpm exec vitest run apps/server/src/email/email.test.ts` passed all 5 cases.

## Board access modes and anonymous viewing

- Added `Board.access` (`PRIVATE`, `LINK`, `PUBLIC`, default private) with a migration and an access/activity index. Owners change it from the new General access section of the Share dialog, which also copies the board link, through owner-only `PATCH /api/v1/boards/:boardId/access`.
- Board detail reads are mounted before global authentication with optional token verification, so `GET /api/v1/boards/:boardId` opens link and public boards without an account and returns view-only viewer summaries. Private boards keep returning not found to outsiders.
- The collaboration socket accepts authentication without a token for link and public boards. Anonymous visitors and signed-in non-members join as VIEWER sessions with server-assigned guest presence, receive the document, and cannot write. Heartbeats and sync requests recheck the access mode, and changing a board to private closes link viewers immediately.
- Added the unauthenticated `GET /api/v1/public/boards` listing and an Explore page linked from the sidebar and auth header. The editor route now opens without a session, offers sign-in to edit, and hides favourite and share controls for non-members. Recorded [ADR-023](ARCHITECTURE.md#decision-log).

### Verification

- `prisma migrate dev --name board_access` created and applied the migration; `prisma generate` passed after the running dev server was stopped.
- `pnpm -r run typecheck` and `pnpm lint` passed.
- `pnpm exec vitest run` passed 60 cases and skipped 28 database- or emulator-dependent cases. New unit coverage includes access-mode summaries and shared access contracts; new integration coverage for anonymous link/public viewing, owner-only access changes, Explore listing, and privacy revocation is included but skipped without `TEST_DATABASE_URL` and the Auth emulator.
- Playwright was not run for this change.

### Sidebar navigation cleanup

- Removed the New board button from the sidebar. Board creation remains available from the dashboard action and the `N` shortcut.
- Web type checking and repository lint passed.

### E2E keyboard and drawer freshness

- The health keyboard test now tabs until the refresh button is focused instead of assuming a fixed tab count, so header link changes no longer break it. The mobile dashboard test closes the navigation drawer and uses the dashboard's New board action, matching the sidebar cleanup.
- `playwright test health.spec.ts` passed both cases; e2e type checking and repository lint passed. The mobile dashboard case requires the Auth emulator and test database.

## Prisma 7 upgrade

- Upgraded `prisma`, `@prisma/client`, and the new `@prisma/adapter-pg` dependency from Prisma 6.19 to 7.10.1 in the server and end-to-end packages. Prisma latest for the client and adapter is 7.10.1; the CLI reports an 8.0.1 release but no matching client or adapter package is published yet.
- Replaced the removed `prisma-client-js` generator and `@prisma/client` imports with generated `prisma-client` modules for the server and e2e suites. Added `apps/server/src/database/prisma.ts` to construct the client with the pg driver adapter, and added `apps/server/prisma.config.ts` for the schema, migrations, and environment-backed migration URL. Generated client folders are ignored by Git, ESLint, and Prettier.
- The pg driver adapter exposes mid-connection failures as raw pg errors without Prisma codes, so `transientDatabaseError` now also classifies network error codes and pg connection-loss messages. Recorded [ADR-024](ARCHITECTURE.md#decision-log) and updated the README and database design.

### Verification

- `pnpm --filter @wedraw/server run typecheck`, `pnpm --filter @wedraw/e2e run typecheck`, `pnpm lint`, `pnpm --filter @wedraw/server exec prisma validate`, and `pnpm --filter @wedraw/server run build` passed.
- `pnpm db:migrate` reported six applied migrations with none pending against the local `wedraw` database, and `pnpm db:seed` succeeded. Applied all six migrations to a recreated `wedraw_test` database.
- `pnpm test` passed 60 cases and skipped 28 database- or emulator-dependent cases without the integration environment. With `TEST_DATABASE_URL`, the board schema and durable persistence integration suites passed all 8 cases, including the PostgreSQL disconnect retry test after adding driver-adapter connection-loss classification. A focused `persistence.test.ts` suite passed all 3 classification cases. Sharing integration suites still require the Firebase Auth emulator and were not exercised.
- Prettier passed for all newly added and modified formatted files; five modified server files retain their pre-existing Prettier warnings.

## Dependency refresh and pg transaction warning

- Removed the concurrent `Promise.all` queries inside the interactive board-duplication transaction in `apps/server/src/boards/routes.ts`; snapshot and update reads now run sequentially so the single pg transaction client never executes overlapping queries. Audited the other interactive and batch transactions and found no remaining concurrent queries inside a transaction callback.
- Upgraded workspace dependencies to the latest versions compatible with the existing toolchain: pnpm 12.30.1, Vitest 5.1.2, typescript-eslint 8.77.0, `@types/node` 26.6.12, Firebase 13.5.1 and Firebase Admin 14.7.0, React Router 8.5.5, Lucide React 1.95.0, Vite 8.4.5, `@vitejs/plugin-react` 6.4.0, Helmet 9.0.0, Nodemailer 11.1.0, Zustand 5.1.1, `@types/supertest` 7.2.1, `yjs` 13.6.33, and `y-protocols` 1.0.7.
- Kept TypeScript at 6.0.3 because the latest TypeScript 7.1.2 is outside typescript-eslint 8.77.0's supported peer range (`<6.1.0`), and kept Prisma at 7.10.1 because the 8.0.1 CLI has no matching client or pg adapter release. Removed the TypeScript 6-deprecated `baseUrl` from the web tsconfig and made the `@/*` path relative to the config file.

### Verification

- `pnpm install --frozen-lockfile` completed with pnpm 12.30.1 and an up-to-date lockfile.
- `pnpm typecheck`, `pnpm lint`, and `pnpm build` passed. The Vite 8 production build completed with the existing large-chunk warning.
- `pnpm test` passed 63 cases and skipped 28 database- or emulator-dependent cases without the integration environment. With `TEST_DATABASE_URL`, the board schema and durable persistence integration suites passed all 8 cases.
- `playwright test health.spec.ts` passed both cases against the Vite 8 dev server. Full integration and E2E journeys requiring the Firebase Auth emulator were not rerun.
- Targeted Prettier checks passed for the updated docs, package manifests, and web tsconfig; `apps/server/src/boards/routes.ts` retains its pre-existing formatting warning.
- `pnpm outdated -r` now reports only the intentionally held Prisma CLI and TypeScript major versions.

## Phase 7.5 — Guest mode and local-first whiteboard

- Changed `/` into a local-first guest editor while authenticated users continue to `/dashboard`. Added `/local` for an explicit local canvas and kept `/board/:boardId` protected by session and board access rules.
- Reused the existing React Konva canvas, Yjs element adapter, toolbar, properties panel, gestures, keyboard shortcuts, undo/redo, and viewport controls. Guest mode creates a single Y.Doc and mounts no WebSocket provider.
- Added `y-indexeddb` persistence for the stable `collabdraw:guest:board:v1` document, hydration-aware loading, local save feedback, clear/new drawing behavior, theme and grid preferences, editable JSON export/import, and PNG export.
- Guest login and sign-up now return directly to `/dashboard`, without showing the cloud-import dialog on the authentication return path. The local drawing remains in IndexedDB and can still be opened from `/local` for the existing import flow.
- Cloud providers and API operations remain isolated to `/board/:boardId`; guest rendering and editing need no running backend.

### Verification

- `pnpm --filter @wedraw/web typecheck` passed after the guest editor, routing, and cloud-import integration changes.
- `pnpm lint`, workspace `pnpm typecheck`, `pnpm test`, and `pnpm build` passed.
- `pnpm test:e2e` passed 3 runnable health/guest cases and skipped 9 emulator/database-dependent cases because the integration environment variables were unset. A focused guest Playwright journey passed restoration and dark-theme refresh verification.
- Prisma generation now uses named generators: `db:generate` generates only the server client, while `db:generate:e2e` or the E2E test package generates the test client in `tests/e2e/generated/prisma`.
- Verified normal `pnpm db:generate` creates only `apps/server/src/generated/prisma`. Verified the E2E package creates `tests/e2e/generated/prisma` before Playwright starts. A direct E2E attempt while `pnpm dev` was already running stopped at Vite's project lock, before test execution.

### Guest canvas floating layout

- Replaced the guest page's full-width header with separate floating controls, removed guest drawing titles and rename controls, and used the existing WeDraw icon asset and wordmark.
- Restored a vertical canvas tool rail, kept the properties panel visible below the floating header, and made the Login and Sign up controls more compact.
- Removed the visible local-save icon; save state remains available to assistive technology, and actual persistence failures show an alert.
- Self-checked at 320, 375, 768, and 1440 px with no horizontal overflow. Verified mobile login menu, rectangle drawing, IndexedDB restoration after reload, keyboard focus return, dark theme, and no browser console errors. Screenshots: `evidence/self-check/guest-floating-375.png`, `evidence/self-check/guest-floating-1440.png`, and `evidence/self-check/guest-floating-dark-375.png`.
- Added E2E assertions for the untitled guest canvas, absent rename UI, visible Properties panel, and accessible save status. Focused checks found no VS Code diagnostics in the edited TypeScript files. Browser checks at 320, 375, and 1440 px found no horizontal overflow or console errors; header labels use 14px text and align within 1px vertically. The Properties panel starts below the header at each width. The full test suite was not run per request.
- Reduced both floating header groups to 4px inner padding and 42px total height, with 32px controls and a 28px guest logo. The compact theme toggle is opt-in and used only on the guest page. Browser measurements at 1440px were 129×42 and 197×42; at 320px they were 74×42 and 110×42. No overflow, console errors, or editor diagnostics; test suites were not run.
- Guest Login and Sign up now set `/dashboard` as the auth return destination. A focused browser check confirmed both routes carry that destination, and VS Code reported no diagnostics. Added an auth-emulator E2E regression for signup/login with a populated local drawing; it was not run because it requires the emulator and test database.

### Guest menu and toolbar cleanup

- Removed Login and Sign up from the drawing menu and the download shortcut from the top-right toolbar. The toolbar exposes Login on narrow screens, and the menu still opens the export dialog.
- Chromium verified menu contents, export, keyboard focus, and viewport fit at 320, 375, and 1440 px. See the [mobile](../evidence/self-check/guest__simplified-menu__375.png) and [desktop](../evidence/self-check/guest__simplified-menu__1440.png) captures.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts --grep 'guest wordmark|local-first guest canvas' --workers=1` reported both tests passed. The runner stalled after the results and was stopped.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest passed 73 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning.

## Workspace typecheck Prisma generation

- Updated the root `pnpm typecheck` script to generate both the server Prisma client and the separate E2E Prisma client before recursive type checking. CI uses this root command, and the collaboration E2E spec imports the E2E client, so a clean checkout must generate that client before TypeScript resolves the import.
- No architecture decision was needed; this keeps the existing named-generator separation intact.


## Phase 9 — Advanced features

- Added persisted comments with element anchors and world-coordinate fallbacks. Owner and editor members create and reply to threads, resolve or reopen them, and view open/resolved counts; viewers and anonymous link/public visitors can read comments and use the editor read-only. The editor renders live pin overlays and a placement overlay that targets the topmost element and cancels with Escape.
- Added version history with manual named checkpoints, scheduled automatic checkpoints controlled by server environment settings, and restore previews reconstructed from stored Yjs state without altering the live board. Owners can restore a checkpoint; restore locks the board, stores the previous state as a `BACKUP`, clears the thumbnail, increments the generation, records a linked `RESTORE` version, and publishes the document-changed event so live sockets close and reload safely.
- Added a client-side export pipeline for whole-board or selected-element exports as vector SVG, raster PNG (1x–3x with transparent or background fill), or vector PDF with dependency-free PDF writing. Exports are bounded by dimension, pixel, and page limits and report specific errors for empty or oversized content. Shape fills use the same frosted glass blending as the canvas.
- Added browser-generated PNG thumbnails (bounded to 256 KB, with retry at smaller sizes) uploaded after debounced editor changes and cleared on restore. Thumbnails are served as authenticated/access-checked binary responses and displayed on dashboard, Explore, and Trash cards; thumbnail uploads use a metadata-only write so board `updated_at` ordering is not changed.
- Added `BoardVersionKind` (`MANUAL`, `AUTOMATIC`, `RESTORE`, `BACKUP`), board thumbnail columns and size/paired-null SQL check, comment/version API contracts, and the Phase 9 Prisma migration.
- Recorded [ADR-026 through ADR-028](ARCHITECTURE.md#decision-log) and updated the [database design](DATABASE.md).

### Verification

- `pnpm typecheck` (shared, server, web, and e2e), `pnpm lint`, `pnpm --filter @wedraw/web run build`, and `pnpm --filter @wedraw/server run build` passed. Vite reported only its existing large-chunk warning.
- `pnpm test` passed 73 Vitest cases and skipped 32 database- or emulator-dependent cases without `TEST_DATABASE_URL`. Phase 9 integration coverage for comments, versions, automatic checkpoints, restore backups/thumbnails, and thumbnail permissions is included in `apps/server/src/advanced/routes.integration.test.ts` but could not run because local PostgreSQL was unavailable.
- Added export renderer and document reconstruction unit coverage (17 passing tests across `export-renderer.test.ts` and `document-adapter.test.ts`).

## Board header connection status

- Hides the collaboration connection status label when the session is Connected, removing the redundant Connected text from the board top bar while still surfacing reconnect and terminal states. Updated collaboration E2E expectations to assert the label is hidden once connected.
- pnpm exec eslint apps/web/src/editor/collaborative-canvas.tsx tests/e2e/collaboration.spec.ts --max-warnings 0 and pnpm --filter @wedraw/web run typecheck passed.

## Phase 14 — README showcase

- Reworked the README around a [current editor screenshot](images/board-workflow.png) and an [animated editor walkthrough](images/editor-demo.gif). Both were captured in Chromium while using the built WeDraw guest editor with a sample onboarding board. The walkthrough selects two notes, moves them together, and opens the export dialog.
- Separated the frontend-only guest quick start from the full-stack setup, updated the pnpm version and shipped feature list, and linked to the environment templates and architecture guides.
- The shared package and web builds passed. Prettier and `git diff --check` passed. Checked relative links and heading anchors, rendered the README at 390 and 1280 px in Chromium, and verified every image decoded without horizontal overflow. `ffprobe` confirmed the 61-frame, 7.63-second animation.
- Reduced the displayed hero to 820 px, moved the animation into an expandable preview, and added full-size links for the static [text formatting](images/feature-text-formatting.png) and [export](images/feature-export.png) captures. Chromium verified the gallery, image links, and expandable demo at 390 and 1280 px. README formatting and `git diff --check` passed.

## Phase 12 — Automatic release workflow removal

- Removed the GitHub Actions workflow that created semantic-versioned releases on pushes to `main`. The CI workflow still runs lint, type checking, tests, and build on pushes and pull requests to `main`.
- Verified `.github/workflows/ci.yml` matches the previous commit. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and `git diff --check` passed. Vitest passed 75 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning.

## Phase 8 — Navigation cleanup

- Removed Explore from the dashboard sidebar and mobile drawer, and removed Explore and API status from the authentication header. The `/explore` and `/status` routes remain available by direct URL.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` passed. Vitest passed 75 tests and skipped 32 database- or emulator-dependent tests. Vite reported its existing bundle-size warning. `git diff --check` passed. The targeted Prettier check flagged existing formatting in `sidebar.tsx`, which was preserved.
- `pnpm --filter @wedraw/e2e exec playwright test health.spec.ts dashboard.spec.ts --grep 'authentication header|backend status|desktop dashboard|dashboard from a mobile' --workers=1` reported two passes and two authenticated dashboard skips because test services were unconfigured. The runner stalled after reporting results and was stopped. Chromium verified the sign-in header and a dashboard shell fixture at 320, 375, and 1440 px, including keyboard and overflow checks. See the [sign-in header](../evidence/self-check/login__simplified-navigation__1440.png) and [mobile drawer](../evidence/self-check/sidebar__simplified-navigation__375.png).

## Phase 14 — Repository documentation and governance

- Simplified the README to the logo, Docker and startup commands, shipped features, tech stack, and repository layout. Added and linked the Code of Conduct, contributing guide, and MIT License.
- `docker compose config --quiet`, targeted Prettier, and `git diff --check` passed. Verified the local links, startup script names, logo path, and standard MIT text.

### Repository guides and policies

- Adapted the supplied repository examples into WeDraw-specific README navigation, contributor standards, branch naming, commit examples, and a pull request checklist. Adopted the provided Contributor Covenant 2.0 text with WeDraw's reporting contact. Added a security policy, a changelog based on the repository tags, and an API reference based on the implemented routes.
- Verified 42 local documentation links, all five release tags, and 31 documented REST routes. Targeted Prettier and `git diff --check` passed. `pnpm exec vitest run apps/server/src/app.test.ts` passed all eight API tests.
