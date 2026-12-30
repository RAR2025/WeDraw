# WeDraw API

[Architecture](ARCHITECTURE.md) · [Authentication](AUTHENTICATION.md) · [Contributing](../CONTRIBUTING.md) · [Security](../SECURITY.md)

## Base URL and authentication

The local API listens at `http://127.0.0.1:3001` by default. During development, the web app forwards `/api` through the Vite proxy.

Send a Firebase ID token as `Authorization: Bearer <id-token>` for authenticated requests. Board access is checked by the API. Health checks and public board discovery accept anonymous requests, and eligible link or public boards allow anonymous reads. Private board reads and editing operations depend on the caller's role.

JSON responses return `data` and a `requestId`. Errors return an `error` object and a `requestId`, which is also available in `X-Request-Id`. Some operations return no content or binary data.

## Health and identity

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check whether the API is running |
| GET | `/api/ready` | Check whether the API is ready to serve requests |
| GET | `/api/v1/users/me` | Read the authenticated user's profile |

## Board discovery and management

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/public/boards` | List public boards |
| GET | `/api/v1/boards` | List the caller's boards |
| POST | `/api/v1/boards` | Create a board |
| GET | `/api/v1/boards/:boardId` | Read an accessible board |
| PATCH | `/api/v1/boards/:boardId` | Update board metadata |
| DELETE | `/api/v1/boards/:boardId` | Move a board to Trash |
| POST | `/api/v1/boards/:boardId/duplicate` | Copy an accessible board |
| POST | `/api/v1/boards/:boardId/restore` | Restore a board from Trash |
| POST | `/api/v1/boards/trash/permanent-delete` | Permanently delete eligible boards from Trash |
| PUT | `/api/v1/boards/:boardId/favourite` | Update the caller's favourite setting |

Both list endpoints accept `search`, `page`, and `pageSize`. The authenticated board list also supports `filter`, `sort`, and `order`.

## Sharing, comments, and versions

Paths in the table are relative to `/api/v1/boards/:boardId`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/members` | List board members |
| PATCH | `/access` | Update board visibility |
| PATCH, DELETE | `/members/:userId` | Change a member's role or remove them |
| POST | `/leave` | Leave a shared board |
| GET, POST | `/invitations` | List or create board invitations |
| DELETE | `/invitations/:invitationId` | Revoke an invitation |
| GET, POST | `/comments` | List or create comment threads |
| POST | `/comments/:commentId/replies` | Reply to a comment thread |
| PATCH | `/comments/:commentId` | Resolve or reopen a comment thread |
| GET, POST | `/versions` | List or create checkpoints |
| GET | `/versions/:versionId/state` | Read checkpoint state |
| POST | `/versions/:versionId/restore` | Restore a checkpoint |
| GET, PUT | `/thumbnail` | Read or update the board thumbnail |

Invitation preview and acceptance are available at `GET /api/v1/invitations/:token` and `POST /api/v1/invitations/accept`.

## WebSocket collaboration

Connect to `/api/v1/collaboration` for board sync and live awareness. The server verifies the session and board permissions before syncing. Use `wss://` outside local development. [Collaboration and transport design](ARCHITECTURE.md#phase-7-durable-synchronization)

See the [shared TypeScript and Zod contracts](../packages/shared/src/) for request validation rules and response types.
