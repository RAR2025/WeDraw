# WeDraw roadmap

Phases are sequential by default. Each exit criterion is a milestone gate. Record actual work and verification in [Progress](PROGRESS.md).

| Phase | Scope | Exit criterion |
| --- | --- | --- |
| 0 | Planning and agent configuration | Product requirements, design, roadmap, progress log, and six local skills exist and are validated. |
| 1 | Workspace setup | pnpm workspace, strict TypeScript, web/API/contracts skeletons, Docker Compose with PostgreSQL, and GitHub Actions run lint, typecheck, tests, and build. |
| 2 | Authentication and database foundation | Firebase sign-up, sign-in, sign-out, and password reset work with protected routes and UID-based identity bootstrap. The first PostgreSQL migration and board storage constraints are verified. |
| 3 | Dashboard and board CRUD | A signed-in owner can list, create, open, rename, and delete durable boards. Access remains owner-only until sharing. |
| 4 | Infinite canvas | React Konva viewport supports pan, zoom, and coordinate conversion through a canonical world model. |
| 5 | Drawing tools | Freehand, shapes, text, selection, transforms, deletion, and local undo/redo operate on a local Y.Doc. |
| 6 | Real-time collaboration | Authorized sessions converge through Yjs WebSocket sync and exchange live cursors. Verify local undo/redo with concurrent edits. This phase is a development milestone until Phase 7 adds durability. |
| 7 | Persistence and autosave | Accepted updates survive restart, retries are idempotent, compaction is safe, and the UI reports durable save status. |
| 7.5 | Guest mode and local-first whiteboard | `/` is a functional guest canvas, guest elements persist in IndexedDB, cloud providers are isolated, and authentication can explicitly import a local drawing once. |
| 8 | Sharing and permissions | Owners can invite, change roles, and revoke access. Role checks cover REST, WebSocket writes, and already-connected sessions. |
| 9 | Advanced features | Pinned comments, version history and restore, and PNG export work with board permissions. |
| 10 | Offline editing | IndexedDB drafts survive reload and replay after reconnect. Revocation, stale generations, and storage failures have explicit feedback. |
| 11 | Horizontal scaling | Multiple instances synchronize through Redis and PostgreSQL. Clients recover missed messages and reconnect to a different instance. |
| 12 | Release testing | Vitest, Supertest, and Playwright cover the critical journey and fault cases. Record load, accessibility, and regression results. Feature-level tests land with their phases. |
| 13 | AWS deployment | Deploy through CI with managed secrets and migrations. Verify TLS, monitoring, health checks, smoke tests, and recovery procedures. |
| 14 | Documentation and handoff | Publish setup, usage, architecture, API, and operations guides. Verify onboarding from a clean checkout and capture the portfolio demo. |