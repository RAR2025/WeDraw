# CollabDraw database design

PostgreSQL is managed by Prisma. The Phase 2 migration creates eight tables and the Phase 3 migration adds user-specific board favourites. Domain identifiers use UUIDs, timestamps use UTC-aware PostgreSQL columns, and related records use restrictive delete policies. Checked-in SQL adds constraints that Prisma cannot express directly.

| Model | Storage and integrity |
| --- | --- |
| User | Unique `firebase_uid` identifies an account. Email and display name can change without changing the application ID. Authorship references are restrictive. |
| Board | The owner FK is the authority for the OWNER role. Stores document generation, committed sequence head, metadata timestamps, and soft-deletion time. The owner/activity index supports dashboard reads. |
| BoardMember | Composite key `(board_id, user_id)` and a reverse user/board index. A SQL check allows EDITOR and VIEWER membership rows. |
| BoardFavourite | Composite key `(board_id, user_id)` with a reverse user/created index. Stars are personal to each user and never grant access on their own. |
| BoardUpdate | Composite key `(board_id, generation, seq)`, actor FK, creation time, and BYTEA update. The sequence is positive and unique within a generation. |
| BoardSnapshot | Composite key `(board_id, generation)`, inclusive sequence watermark, BYTEA state, and timestamps. A new generation starts at sequence zero. |
| BoardVersion | Immutable checkpoint with source generation and sequence, creator FK, BYTEA state, timestamp, and optional same-board restore reference. Indexed by board and creation time. |
| Invitation | Unique binary credential digest, issuer and optional redeemer FKs, intended EDITOR or VIEWER role, expiry, redemption, and revocation timestamps. Grant membership and redeem in one transaction when the sharing workflow lands. |
| Comment | Board and author FKs, optional same-board parent FK for replies, optional element ID and paired world coordinates, body, resolution and audit timestamps. Indexed by board, parent, and creation time. |

Soft-delete boards and consistently exclude them from access queries. Only owners can see, restore, or permanently delete boards in Trash. Restoration expires 30 days from deletion. While the API runs, cleanup checks for expired boards every 15 minutes using the deletion-time index. Permanent deletion locks the targeted boards and removes their dependent rows in the same transaction. Duplication reads the current generation's snapshot and update tail and inserts copies under a new board ID; it does not copy memberships, favourites, comments, or versions. Comments remain independent of document restores and can retain their fallback location when an element disappears.

## Document write and recovery rules

1. The Phase 2 sequence primitive locks the board row, checks access and generation, increments the head, and inserts the binary update in one transaction. A failed insert rolls back the allocation. Access mutations, checkpoint capture, compaction, and restore must take the same lock when those workflows are added.
2. Before exposing writes over WebSockets, validate Yjs updates against committed state and add durable update receipts keyed by board, generation, actor, and client update ID. Retain receipts through log compaction so retries cannot allocate a second sequence. Acknowledge after commit.
3. Load the snapshot and update tail from a consistent view. Compact by replacing the snapshot and pruning covered updates atomically. Capture checkpoints at a consistent head. Restore by creating a new generation and sequence-zero snapshot, recording the restore, and switching the board head atomically.
4. Apply reviewed migrations using `pnpm db:migrate`. Prefer expand, backfill, then contract across rolling deployments. Test fresh and populated databases and exercise backup restoration before production deployment.

See [Architecture](ARCHITECTURE.md) for synchronization boundaries and [Authentication](AUTHENTICATION.md) for database-backed integration setup.