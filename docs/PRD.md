# WeDraw product requirements

WeDraw is a collaborative whiteboard for small teams who need to sketch, discuss, and revisit ideas together. A board owner can start a session from their dashboard, invite collaborators, and return later to the saved board.

## Product scope and acceptance

| Capability | Acceptance criteria |
| --- | --- |
| Authentication | Users can register, sign in, and sign out through Firebase Authentication. Protected routes require a valid session. |
| Personal dashboard and board CRUD | Signed-in users can see boards they own or can access, create a board, and open it. Owners can rename or delete their boards with confirmation for deletion. |
| Infinite canvas | Users can pan and zoom a practically unbounded workspace. Drawing coordinates stay consistent as the viewport moves or scales. |
| Drawing and editing | Editors can draw freehand strokes, add rectangles, ellipses, and text, and select, move, resize, rotate, or delete elements. Selection and transforms work at different zoom levels. |
| Collaboration and live cursors | Two authorized browser sessions see document edits and each other's cursors. Concurrent edits converge after synchronization. Cursor and selection presence expires when the session leaves or disconnects. |
| Personal undo and redo | A user can undo or redo their own local drawing gestures without rolling back another collaborator's unrelated edits. The history is scoped to the current editor session. |
| Autosave | Users see saving, saved, offline, or error feedback. Saved means the server has durably accepted that client's pending edits. Reopening a board after server restart recovers accepted edits. |
| Sharing and permissions | Owners can invite collaborators using expiring invite links, change roles, and revoke access. Viewers can read and export. Editors can also draw and comment. Owners manage sharing, rename, delete, and restore. Revocation removes server access from live sessions too. Owners can also set a board to link or public access so anyone with the link can open it read-only without an account. |
| Comments | Editors and owners can create pinned threads, reply, and resolve threads. Viewers can read threads. An anchor remains readable if its element is deleted. |
| Version history | Users with board access can browse and preview retained checkpoints. Owners can restore a checkpoint and see the restore recorded in history. |
| Offline editing | A previously opened board is editable offline by users who last had write access on that device. Queued edits survive a page reload and sync on reconnect when authorization and the document generation still match. Conflicting restores or permission changes produce explicit recovery feedback. |
| Export | Authorized users can export a PNG of the current content bounds. Empty or oversized exports give actionable feedback. |
| Horizontal scaling | Users connected to different application instances see convergent edits and live presence. Temporary fan-out failures recover document state from durable storage. |

## Experience and release criteria

- Use keyboard-accessible dashboard and toolbar controls, labeled dialogs, visible focus, and readable collaboration and save states. Prioritize desktop editing and support dashboard use on narrow screens.
- Keep the UI responsive while drawing. Establish representative board sizes, client counts, and latency and frame-rate budgets before load testing. Record the workload and measurements with the release evidence.
- Exercise the create, share, co-edit, reconnect, reopen, and export journey before release. Verify that denied users cannot read or mutate a board through either transport.

See [Roadmap](ROADMAP.md) for sequencing and [Architecture](ARCHITECTURE.md) for engineering decisions.