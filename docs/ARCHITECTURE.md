# WeDraw architecture

This describes the architecture and workspace boundaries. Implementation status lives in [Progress](PROGRESS.md).

## Workspace and runtime

| Boundary | Planned contents |
| --- | --- |
| `apps/web` | React, Vite, strict TypeScript, Tailwind CSS, shadcn/ui, Lucide React, and React Router. React Konva renders the canvas. Zustand owns local tools, selection, and viewport. TanStack Query caches REST records. |
| `apps/server` | Node.js and Express modular monolith in strict TypeScript. Identity, boards, access, collaboration, and comments are domain modules. Prisma handles PostgreSQL access and migrations. Pino emits structured logs. |
| `packages/shared` | Shared Zod schemas and inferred TypeScript types for REST payloads, collaboration envelopes, and versioned document data. Keep database and Firebase Admin types internal to the server. |
| `tests/e2e` | Playwright browser tests with dedicated web and API processes. |
| Delivery | pnpm workspace, Docker Compose for local services, GitHub Actions for CI, and AWS for deployment. Phase 13 targets ECS Fargate behind an ALB, RDS for PostgreSQL, ElastiCache for Redis, and S3 with CloudFront for web assets. |
| Tests | Vitest for domain and canvas logic, Supertest for REST integration, and Playwright for multi-browser user journeys. Exercise WebSocket behavior with real connections in integration tests. |

## Transport and access

- REST serves identity bootstrap, dashboard, board metadata, invitations, memberships, comments, and version metadata and restore commands. Validate requests with Zod and return consistent errors with request IDs. Paginate lists.
- Verify Firebase ID tokens on the server for REST and authenticate each WebSocket connection using a bounded first-message exchange over WSS. Keep the socket unsubscribed until authentication and board authorization succeed. Enforce origin, connection, message-size, and rate limits. Reauthorize on token expiry and access changes.
- Resolve board roles from PostgreSQL. Enforce read and write permissions on the server for each route or collaboration action. A viewer can request document state but cannot upload document updates. Serialize durable writes with access changes and restores using the board transaction described in [Database](DATABASE.md).
- Invalidate live subscriptions on role changes and deletion across instances. Check access again before sending protected data, including while invalidation is delayed. Use Redis notifications to accelerate invalidation once multiple instances are supported.
- Redact tokens, invite credentials, and board payloads from logs. Track connections, authorization failures, durable write latency, and synchronization failures.

## Collaborative document

- Use one Y.Doc per board generation. Store elements by stable ID with explicit layer order and shared fields for independently editable properties. Keep canonical geometry in world coordinates. Validate document schema, element limits, and update size before accepting an update. Apply incoming bytes to isolated candidate state, and load committed updates through the current PostgreSQL head before validation.
- Use Yjs state vectors for synchronization and binary updates for edits. Carry board generation and client update ID in update envelopes. Persist accepted updates before sending durable acknowledgements or broadcasting them. Retries reuse update IDs. A lost acknowledgement can be recovered by retrying.
- Render local gestures optimistically. Batch each completed gesture into a Yjs transaction. Track only local edit origins in the session's Yjs UndoManager. Separate undo boundaries by gesture and exclude synchronization, restore, and presence. Reinitialize undo history on generation changes.
- Keep cursors and selection awareness ephemeral and throttled. Exchange positions in world coordinates and expire stale presence. Store offline Yjs state and pending updates in IndexedDB, partitioned by authenticated user, board, and generation. Fresh authorization precedes replay. Clear accessible cache on sign-out or known revocation. If a still-authorized editor reconnects to a newer generation, keep the stale draft isolated and offer local PNG recovery. Offline access reflects the last known role until reconnection.
- Export the locally rendered content bounds to PNG under a bounded pixel budget. Keep viewport controls and presence overlays outside the export.

## Durability and multiple instances

- PostgreSQL owns memberships, metadata, checkpoints, and the durable Yjs update stream. A process restores a board from a snapshot and subsequent updates. A board restore advances its generation, loads checkpoint state, and makes clients reconnect to the new document.
- Start with one server instance. In Phase 11, publish committed sequence hints and ephemeral awareness via Redis. Track the last applied committed sequence per active room. Fetch missed rows and recover from snapshots when compaction has removed them. Periodically reconcile active rooms with PostgreSQL to recover from a crash between commit and publish or from Redis downtime. Redis failures can temporarily degrade presence.
- Expose separate liveness and readiness endpoints, drain sockets during deploys, and have clients reconnect with backoff and state-vector sync. Run migrations once per release and verify PostgreSQL backup restoration before launch.

## Decision log

| ID | Decision | Rationale |
| --- | --- | --- |
| ADR-001 | Modular monolith with shared runtime contracts | Keep deployment and cross-domain transactions simple while maintaining clear module boundaries. |
| ADR-002 | Yjs owns collaborative state and PostgreSQL owns durability | Support concurrent and offline editing with a recoverable durable source. |
| ADR-003 | Checkpoint restore creates a new board generation | Prevent pending updates from an older session from silently reapplying over a restore. |
| ADR-004 | Redis carries fan-out hints and transient presence | Support multiple instances while retaining recovery from PostgreSQL. |
| ADR-005 | Use `apps/server`, `packages/shared`, and `tests/e2e` as workspace boundaries | Match the Phase 1 layout and keep browser tests separately runnable. Both applications build against one shared contracts package. |
| ADR-006 | Proxy local API calls under `/api` and keep readiness scoped to the HTTP lifecycle | Keep local browser requests same-origin. Compose checks PostgreSQL health, and API readiness checks PostgreSQL when configured. |
| ADR-007 | Resolve application identity exclusively by verified Firebase UID | Keep credentials in Firebase and application IDs in PostgreSQL. Profile fields can change without relinking accounts. Production token verification checks revocation. |
| ADR-008 | Land the board schema in Phase 2 with a single ownership source and a per-generation sequence | `Board.ownerId` is authoritative and the role enum exposes OWNER for permissions. Row locking couples sequence allocation and committed binary writes. Readiness checks PostgreSQL when its URL is configured. |
| ADR-009 | Keep local Firebase Admin credentials in the workspace-root `.secrets/` directory | Support project-local Windows development using Application Default Credentials. Git ignores the directory and Vite denies browser access. |
| ADR-010 | Store user-specific favourites in `board_favourites` instead of a board column | Each member can star a board independently. The composite key scopes a star to one user, and board queries still require ownership or membership so a star never grants access. |
| ADR-011 | Duplicate a board by copying its current-generation snapshot and update tail into a new owner-only board in one transaction | The copy reconstructs the same document without sharing mutable rows. Memberships, favourites, comments, and versions intentionally stay with the original until a product need defines otherwise. |
| ADR-012 | Keep world geometry in a board-local Yjs document and apply the Zustand viewport imperatively | The adapter translates ordered, stable element records for Konva. The mounted editor owns the viewport and active tool locally, and pointer movement redraws canvas layers without scheduling a React Stage render. Lazy-load the editor so dashboard and authentication routes avoid canvas dependencies. |
| ADR-013 | Store each element as a Y.Map with nested style, text, and point types, tracked only for the local origin | Nested shared types let collaborators edit separate properties without replacing the whole element. A Y.UndoManager restricted to the explicit local origin keeps remote updates out of personal history. |
| ADR-014 | Keep in-progress gestures in local Zustand state and commit one transaction at completion | Pointer movement stays off the document, so previews are cheap and each drag, resize, rotation, or stroke is exactly one undo step. Cancellation simply discards the preview. |
| ADR-015 | Purge trashed boards after 30 days or on confirmed owner request | Manual purge and scheduled cleanup recheck eligibility under board row locks and delete dependents atomically. The expiry worker skips rows locked by other requests. |
| ADR-016 | Authenticate the first WebSocket message and scope Yjs synchronization to an in-memory board room | Reuse Firebase verification and PostgreSQL membership checks with credentials sent in the first frame. Yjs state vectors reconcile transient duplicates. An opaque room ID rejects replay across expiration or restart. Phase 7 adds durable receipts and retained state. |
| ADR-017 | Run PostgreSQL as the only service in local Compose | The single-instance monolith keeps live collaboration rooms in the API process. Revisit a shared relay when horizontal scaling is needed. |
| ADR-018 | Commit each binary update and receipt under the board row lock | A stable update ID makes retries safe across crashes and compaction. Snapshot replacement and pruning share that lock, and cached rooms update only after commit. |
| ADR-019 | Store only SHA-256 digests of 256-bit random invitation tokens | A database leak cannot redeem invitations, tokens stay out of logs and list responses, and a digest lookup is constant-shape. The plaintext link is returned once at creation. Optional email binding stops a forwarded targeted invite from being accepted by another account. |
| ADR-020 | Publish in-process access events after commits and close affected sockets immediately | Role changes, removals, and leaves take effect at once for connected clients on the instance. Every collaboration write still rechecks PostgreSQL inside its transaction, so the database remains authoritative across restarts and future multi-instance deployments. |
| ADR-021 | Version restore advances the board generation and invalidates live rooms | Restored bytes cannot be mixed with updates from the previous generation. Connected clients receive a generation-changed close and reconnect to the restored document, matching the existing restore rule in ADR-003. |
| ADR-022 | Deliver invitation email through an `EmailService` port with SMTP and null adapters | Production sends through Nodemailer over SMTP, and tests inject recording, null, or stub transports so no real email is sent. The HTML preview adapter was removed so no local mail files are generated. |
| ADR-023 | Separate board visibility (`PRIVATE`, `LINK`, `PUBLIC`) from membership roles | Link and public boards admit anonymous and non-member viewers over REST and the collaboration socket, so a document opens read-only without sign-in while writes still require membership roles. Public boards are listed by an unauthenticated Explore endpoint, and switching back to private closes link viewers immediately. |
| ADR-024 | Use Prisma 7 with generated `prisma-client` modules and the `@prisma/adapter-pg` driver adapter | Prisma 7 removes the bundled Rust query engine and the `prisma-client-js` generator. Both the server and end-to-end tests import generated clients, and the pg adapter runs queries over node-postgres. Because the adapter surfaces raw pg connection errors during transient disconnects, persistence retry classification also recognizes network error codes and pg connection-loss messages. |
| ADR-025 | Isolate guest documents in a browser-only Y.Doc with y-indexeddb | Guest `/` and `/local` editors share the existing canvas implementation but never mount a board WebSocket or authenticated API provider. The stable browser document is independent of PostgreSQL, and guest-to-cloud transfer requires one explicit import action. |
| ADR-026 | Render board exports in the browser from the shared element model | SVG, PDF, and PNG exports use the same world-space elements and style rules as the canvas, avoiding server-side font and image dependencies. Exports enforce dimension, pixel, and PDF page budgets and keep viewport overlays and presence outside the output. |
| ADR-027 | Generate thumbnails in the browser and store only validated PNG bytes on the board | Debounced owner/editor clients render compact PNG previews, retrying at smaller sizes to stay under 256 KB. The server validates ownership and PNG content, stores the thumbnail without changing `boards.updated_at`, and clears it on version restore so stale previews never appear. |
| ADR-028 | Keep comments separate from document versions and make checkpoints typed | Comments reference element IDs plus world-coordinate fallbacks so they survive document edits and restores without being embedded in Yjs. Version kinds distinguish manual, automatic, restore, and pre-restore backup checkpoints, and restoring creates a new generation plus a linked restore version. |
| ADR-029 | Store formatting as element-wide flags in the existing Yjs style map | Bold, italic, underline, and highlight apply to an entire text box or sticky note. Each property can merge independently, and existing records read missing flags as off. The canvas and browser exports use the same formatting fields. |

Append consequential changes here with rationale and consequences. Record implementation status in [Progress](PROGRESS.md).

## Phase 6 live synchronization

The browser opens a socket without credentials in its URL. Its first message supplies a Firebase ID token, board ID, and awareness client ID. The server verifies the token and current board role before subscribing the socket. Use WSS in deployment and forward the collaboration upgrade endpoint through the same API origin. The configured CORS origin allowlist also controls browser WebSocket origins. Membership and token expiry are checked on document sync and periodically on connected sockets. Both incremental updates and Sync Step 2 require an editing role.

The wire uses the Yjs sync and awareness protocols inside the usual y-websocket binary message types. State vectors exchange missing history for initial load and reconnection. Incremental updates fan out within the board room. Duplicate updates are idempotent. Awareness carries throttled world-space cursors and server-assigned names and colours. The server removes awareness when a socket closes or stops responding to heartbeat pings.

Independent fields on the same element can merge. Simultaneous writes to the same map key resolve to Yjs's deterministic winner, which may differ from the last wall-clock edit. Text uses Y.Text's sequence merge. Deleting an element removes it from the visible board, including concurrent edits to its nested record. The editor tracks local gesture and property-change transactions in undo history. Remote updates stay outside that history, and local undo preserves unrelated peer changes.

Phase 6 keeps rooms in a single server process. After the last connection leaves, the room holds its state for five minutes, then destroys its document and awareness. A server restart also clears rooms. Reconnects retain the mounted document and can reconcile in-memory edits back into the same room. A new room ID stops stale state from being replayed into a replacement room. PostgreSQL durability, update receipts, restore generations, and offline reload recovery belong to later phases.

## Phase 7 durable synchronization

Protocol version 2 keeps Yjs state-vector downloads and Awareness frames. Editors upload incremental Yjs transactions in a binary envelope carrying a generation and a client-generated update ID. Authentication identifies the board and actor, and access checks inside the write transaction protect both retries and first deliveries. The server rejects write-bearing legacy sync frames.

The client keeps one upload in flight and holds later local transactions in order. A committed receipt removes the matching pending entry. Saving indicates pending work, Saved follows initial synchronization and confirmation of all pending local transactions, Offline indicates a disconnected socket, and Save failed indicates a rejected save attempt. The server retries transient PostgreSQL failures with bounded backoff. Remaining retryable failures and missing receipts cause the client to retry the same bytes and identifier. On reconnect, the client downloads the committed delta and resends pending edits for the same generation. Draft and receipt queues live in the mounted browser session during this phase.

The server reconstructs committed state from PostgreSQL on first access and after restart. Cursor awareness remains in the room process. Graceful shutdown stops admitting new messages and waits for queued socket work and the snapshot worker before disconnecting Prisma. See [Database](DATABASE.md#document-write-and-recovery-rules) for transaction boundaries, snapshot triggers, and compaction.

## Phase 8 sharing and authorization

Board roles resolve from `Board.ownerId` and `board_members` in PostgreSQL for every REST request, socket authentication, document sync request, and durable write. Owners manage invitations, member roles, removals, board metadata, trash, and version restores. Editors can draw and duplicate. Viewers can read, favourite, duplicate, and export but cannot write. Outsiders receive not-found responses instead of learning that a board exists.

Invitations are created by owners with an EDITOR or VIEWER role and a 1–720 hour expiry. The API returns a 256-bit base64url token exactly once and stores only its SHA-256 digest. An invitation can carry an intended email, in which case preview and acceptance require the signed-in account's verified email to match. Acceptance locks the invitation row and the board row, rejects expired, revoked, redeemed, deleted-board, and mismatched-email cases, upserts the membership, and records the redeemer in one transaction. Owners can revoke pending invitations; accepted and expired rows remain visible as history.

Role changes, removals, and leaves are committed first and then published on an in-process event bus. The collaboration server closes the affected sockets immediately with an access-changed code, or all board sockets with a generation-changed code after a version restore. Heartbeat checks, sync authorization, and transactional write checks remain the backstop for missed events, restarts, and the multi-instance phase.

Invitation email goes through an `EmailService` port. The SMTP adapter sends through Nodemailer, automated tests use recording, null, or stub transports, and unconfigured environments disable email. Cross-instance invalidation remains future work.

Board visibility is a separate `Board.access` setting from membership. `PRIVATE` boards stay member-only. `LINK` boards open for anyone with the URL, and `PUBLIC` boards are also listed by the unauthenticated Explore endpoint. Anonymous visitors and signed-in non-members join the collaboration room as VIEWER sessions with server-assigned guest presence: they receive the document, cannot write, and are rechecked against the access mode on heartbeats. Owners change visibility from the Share dialog, and returning a board to `PRIVATE` closes link viewers.

## Phase 9 advanced features

Comments are stored in PostgreSQL independently of the Yjs document. Each thread anchors to an optional element ID and paired world coordinates; the client pins threads to live element bounds and falls back to the stored point when the element is absent. Owners and editors can create, reply, resolve, and reopen threads, while viewers and anonymous visitors can read them. Deleted elements produce a visible warning rather than removing discussion history.

Version history stores immutable Yjs checkpoints with a kind (`MANUAL`, `AUTOMATIC`, `RESTORE`, or `BACKUP`). Scheduled automatic checkpoints capture active boards at the configured interval and update threshold. Restores lock the board, save the pre-restore state as a backup checkpoint, create a linked restore checkpoint at the next generation, clear the thumbnail, and publish the existing document-changed event. Connected sockets close with the session-ended code and show a reload prompt, preventing edits from an old generation from mixing with restored content.

Exports are produced entirely in the browser from world-space elements. PNG rasterizes a generated SVG under a bounded pixel budget; SVG and PDF remain vector. PDF uses a dependency-free writer with embedded page geometry, Helvetica text, path drawing, opacity state, and bounded page dimensions. Deselecting clear content or exceeding limits returns an explicit error.

Thumbnails are generated by the client after debounced edits from owner/editor sessions and uploaded as PNG bytes. The API validates role and image content, stores the bytes without bumping board activity timestamps, and serves them through access-checked binary reads. Dashboard, Explore, and Trash views show the thumbnail when available and a deterministic card fallback otherwise.
