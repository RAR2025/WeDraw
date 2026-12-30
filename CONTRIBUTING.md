# Contributing to WeDraw

## Navigation

[Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md)

## Development setup

1. Fork the [repository](https://github.com/RAR2025/WeDraw) and clone your fork.
2. Install Node.js 22.13 or newer, pnpm 12.30.1, and Docker Compose. Run `pnpm install --frozen-lockfile` at the repository root.
3. Copy [`.env.example`](.env.example) to `.env` and [`apps/server/.env.example`](apps/server/.env.example) to `apps/server/.env`. Set `POSTGRES_PASSWORD` in the root `.env` to a local development password. Set `DATABASE_URL` in the server file to `postgresql://wedraw:<password>@127.0.0.1:5432/wedraw?schema=public`, replacing `<password>` with the URL-encoded password. If you change `POSTGRES_PORT`, use the matching port in `DATABASE_URL`.
4. Run `docker compose up -d --wait`, `pnpm db:migrate`, `pnpm db:seed`, and `pnpm dev`. Open [localhost:5173](http://localhost:5173).
5. To test sign-in or shared boards, follow the [Firebase setup guide](docs/AUTHENTICATION.md). If the dev processes are already running when you change the environment files, restart them.

For guest canvas work, run `pnpm --filter @wedraw/shared build` followed by `pnpm --filter @wedraw/web dev`. This starts the frontend without a database or Firebase.

## Coding standards

- Keep each change focused and follow the [repository instructions](AGENTS.md) and [roadmap](docs/ROADMAP.md).
- Use strict TypeScript and follow existing patterns in the affected workspace.
- Validate input at the boundary and enforce board permissions on the server.
- Add regression coverage for changed behavior and record implementation changes in [Progress](docs/PROGRESS.md).

## Branch names

| Type          | Example                     |
| ------------- | --------------------------- |
| Feature       | `feature/board-templates`   |
| Fix           | `fix/canvas-selection`      |
| Documentation | `docs/api-reference`        |
| Maintenance   | `chore/update-dependencies` |

## Commit messages

Use `type: summary` or `type(scope): summary`. Start the summary with a verb.

- `fix(canvas): keep selection visible while dragging`
- `docs: document board permissions`
- `chore: update repository templates`

## Pull request checklist

- [ ] Describe the change, why it is needed, and any trade-offs or follow-up work.
- [ ] Include steps to reproduce a bug, screenshots for visible changes, and relevant test results.
- [ ] Update affected docs and tests. Keep credentials and private data out of commits, logs, and screenshots.
- [ ] Run the relevant checks from the repository root.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For browser coverage, install Chromium with `pnpm --filter @wedraw/e2e exec playwright install chromium`, then run `pnpm test:e2e`. Set `TEST_DATABASE_URL` and `TEST_AUTH_EMULATOR_HOST` for authenticated browser journeys. Use a dedicated migrated test database.

## Process expectations

For larger features or architectural changes, open an issue to agree on scope before implementation. Report vulnerabilities privately through the [Security Policy](SECURITY.md). Contributions follow the [Code of Conduct](CODE_OF_CONDUCT.md) and are made under the project's [MIT License](LICENSE).
