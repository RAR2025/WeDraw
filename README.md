<div align="center">
  <img src="apps/web/public/wedraw-icon.png" alt="" width="80" />
  <h1>WeDraw</h1>
  <p>A real-time collaborative whiteboard with an infinite canvas.</p>
  <p>
    <a href="#overview">Overview</a> ·
    <a href="#core-features">Features</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#configuration">Configuration</a> ·
    <a href="docs/API.md">API</a>
  </p>
</div>

## Overview

Open the guest canvas to sketch and save a drawing in your browser. Sign in to create shared boards, edit with teammates, and use comments and version history.

## Quick start

Install Node.js 22.13+, pnpm 12.30.1, and Docker Compose. Clone the repository, configure the [environment files](#configuration), then run the startup commands from the repository root.

```sh
git clone https://github.com/RAR2025/WeDraw.git
cd WeDraw
```

```sh
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [localhost:5173](http://localhost:5173). Docker Compose runs PostgreSQL, and `pnpm dev` starts the web app and API.

## Configuration

| File                                                   | Purpose                                                |
| ------------------------------------------------------ | ------------------------------------------------------ |
| [`.env.example`](.env.example)                         | Local PostgreSQL password and port                     |
| [`apps/server/.env.example`](apps/server/.env.example) | Database connection, Firebase Admin, and optional SMTP |
| [`apps/web/.env.example`](apps/web/.env.example)       | Firebase web settings and API proxy                    |

See the [development setup guide](CONTRIBUTING.md#development-setup) and [Firebase configuration](docs/AUTHENTICATION.md).

## Core features

- **Infinite canvas** with pan, zoom, freehand drawing, shapes, arrows, text formatting, and sticky notes.
- **Canvas editing** with multi-select, grouping, resizing, rotation, and personal undo and redo.
- **Local guest boards** that reopen from IndexedDB without an account.
- **Live collaboration** with shared edits, live cursors, and cloud autosave.
- **Board sharing** with private, link, and public access, plus editor and viewer roles.
- **Board review** with pinned comments, version history, and checkpoint restore.
- **Export** the full board or a selection as PNG, SVG, or PDF.

## Tech stack

| Layer               | Technologies                                                                |
| ------------------- | --------------------------------------------------------------------------- |
| Web                 | React, TypeScript, Vite, Tailwind CSS, React Konva, Zustand, TanStack Query |
| API                 | Node.js, Express, Zod                                                       |
| Collaboration       | Yjs, WebSockets, IndexedDB                                                  |
| Data and identity   | PostgreSQL, Prisma, Firebase Authentication                                 |
| Tooling and testing | pnpm, Docker Compose, GitHub Actions, Vitest, Supertest, Playwright         |

## Repository structure

```text
WeDraw/
├── apps/
│   ├── web/          # React app and canvas editor
│   └── server/       # API, WebSocket rooms, and Prisma migrations
├── packages/
│   └── shared/       # Shared TypeScript types and Zod schemas
├── tests/
│   └── e2e/          # Playwright browser tests
├── docs/             # Architecture, authentication, and project guides
├── .github/          # GitHub Actions workflows
└── compose.yaml      # Local PostgreSQL service
```

## Project links

[Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [Changelog](CHANGELOG.md) · [Architecture](docs/ARCHITECTURE.md) · [MIT License](LICENSE)

_Made with love by Ruturaj Rajwade ❤️_
