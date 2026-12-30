# WeDraw database design

PostgreSQL is managed by Prisma 7. The `prisma-client` generator writes TypeScript clients under `apps/server/src/generated/prisma` and `tests/e2e/generated/prisma`, and runtime queries use the `@prisma/adapter-pg` driver adapter. `prisma.config.ts` supplies the migration datasource URL. The Phase 2 migration creates eight tables, the Phase 3 migration adds user-specific board favourites, Phase 7 adds durable update receipts, and Phase 9 adds board thumbnails and version kinds. Domain identifiers use UUIDs and timestamps use UTC-aware PostgreSQL columns. Foreign keys are restrictive by default. Checked-in SQL adds constraints that Prisma cannot express directly.

| Model | Storage and integrity |
| --- | --- |
| User | Unique `firebase_uid` identifies an account. Email and display name can change without changing the application ID. Authorship references are restrictive. |
| Board | The owner FK is the authority for the OWNER role. Stores the access mode (private, link, public), document generation, committed sequence head, metadata timestamps, soft-deletion time, and an optional PNG thumbnail with its update timestamp. A SQL check enforces paired thumbnail/timestamp columns and a 1–262144 byte thumbnail size. The owner/activity and access/activity indexes support dashboard and Explore reads. |
| BoardMember | Composite key `(board_id, user_id)` and a reverse user/board index. A SQL check allows EDITOR and VIEWER membership rows. |
| BoardFavourite | Composite key `(board_id, user_id)` with a reverse user/created index. Stars are personal to each user and never grant access on their own. |
| BoardUpdate | Composite key `(board_id, generation, seq)`, actor FK, creation time, and BYTEA update. The sequence is positive and unique within a generation. |
| BoardUpdateReceipt | Composite key `(board_id, generation, actor_id, update_id)`, committed sequence, and SHA-256 digest of the original binary update. Receipts outlive log compaction and cascade on permanent board deletion. |
| BoardSnapshot | Composite key `(board_id, generation)`, inclusive sequence watermark, BYTEA state, and timestamps. A new generation starts at sequence zero. |
| BoardVersion | Immutable checkpoint with source generation and sequence, creator FK, BYTEA state, kind (`MANUAL`, `AUTOMATIC`, `RESTORE`, or `BACKUP`), timestamp, and optional same-board restore reference. Indexed by board and creation time. Restores store the previous state as `BACKUP` and link the new `RESTORE` checkpoint. |
| Invitation | Unique SHA-256 digest of a 256-bit random bearer token, which is never stored in plaintext, plus an optional invited email, issuer and redeemer FKs, intended EDITOR or VIEWER role, expiry, redemption, and revocation timestamps. Acceptance locks the invitation and board rows, rechecks expiry, revocation, and email binding, upserts membership, and records redemption in one transaction. Owners list and revoke invitations; expired and redeemed rows remain as history. The API deletes revoked, unredeemed invitations five days after revocation. |
| Comment | Board and author FKs, optional same-board parent FK for replies, optional element ID and paired world coordinates, body, resolution and audit timestamps. Indexed by board, parent, and creation time. |

Soft-delete boards and consistently exclude them from access queries. Only owners can see, restore, or permanently delete boards in Trash. Restoration expires 30 days from deletion. While the API runs, cleanup checks for expired boards every 15 minutes using the deletion-time index. Permanent deletion locks the targeted boards and removes their dependent rows in the same transaction. Duplication locks the source board and copies its current-generation snapshot and ordered tail to a new board ID in one transaction. The copy starts with its own receipt history, memberships, favourites, comments, and versions. Comments remain independent of document restores and can retain their fallback location when an element disappears.

## Document write and recovery rules

1. Lock the active board row with `SELECT … FOR UPDATE` and check edit permissions and generation inside the transaction. Look up the client's update ID in the board, generation, and actor receipt key. A retry with identical bytes returns its original sequence. Reusing the ID with different bytes fails.
2. Restore the current snapshot into a disposable Y.Doc and replay all updates above the inclusive `through_seq` watermark in sequence order. Verify a contiguous tail through `head_seq`. Apply the candidate update and check Yjs dependencies and encoded size before touching committed state.
3. Increment `head_seq`, insert the binary update, and insert the receipt atomically. Commit before acknowledging the update or broadcasting it. A failed transaction rolls back sequence allocation. Access mutations, checkpoints, compaction, and restore share the board lock when those workflows land.
4. Snapshot after the configured number of updates since the last snapshot or encoded document growth since the last snapshot. A periodic worker also finds tails whose oldest update reached the age threshold, including inactive rooms. With the same board lock, replace the snapshot at the transaction's committed head and prune only rows through that watermark. Readers and duplication see either the previous snapshot and tail or the new snapshot and remaining tail.
5. Load boards lazily on authorized socket access. Reload committed state for client sync requests so an earlier ambiguous commit can still be discovered. When a client misses a receipt, its retry uses the same update ID and can recover the receipt even after compaction.
6. Apply reviewed migrations using `pnpm db:migrate`. Existing snapshots and update rows remain readable. Legacy rows predate the receipt protocol, so receipts begin with Phase 7 writes.

### Snapshot settings

| Variable | Default | Threshold |
| --- | ---: | --- |
| `SNAPSHOT_UPDATE_COUNT` | 128 | Updates accumulated since the last snapshot. |
| `SNAPSHOT_DOCUMENT_BYTES` | 262144 | Growth in encoded Yjs state since the last snapshot, in bytes. |
| `SNAPSHOT_MAX_AGE_MS` | 300000 | Age of the oldest unsnapshotted update, in milliseconds. The background worker checks at bounded intervals. |


See [Architecture](ARCHITECTURE.md) for synchronization boundaries and [Authentication](AUTHENTICATION.md) for database-backed integration setup.
