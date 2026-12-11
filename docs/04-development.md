# Development

Run the React UI and the Bun daemon from a source checkout.

## Prerequisites

- Node.js 20 or later + npm (frontend)
- [Bun](https://bun.sh/docs/installation) 1.x (daemon)

## Setup

```sh
git clone https://github.com/goniszewski/grimoire.git
cd grimoire

npm install
cd daemon && bun install
cd ..
```

## Run

**Terminal 1 — start the daemon first** and wait until it answers health checks:

```sh
npm run daemon:dev
curl http://127.0.0.1:3210/health
```

**Terminal 2 — then start the UI:**

```sh
npm run dev
```

- UI: [http://127.0.0.1:8080](http://127.0.0.1:8080) (talks to the daemon on `3210`)
- Daemon: [http://127.0.0.1:3210](http://127.0.0.1:3210)

If only the Vite app is running, the UI will look dead until the daemon is up.

## Useful commands

```sh
npm run lint
npm run type-check
npm run test
npm run test:daemon
npm run test:e2e
npm run build
npm run check
npm run release:metadata:check
```

If tooling is missing in a constrained environment:

```sh
npm run tools:setup
export PATH="$PWD/local/bin:$PATH"
```

## Pre-release security and integrity checklist

Before publishing a release, every item below must hold on the exact release
commit. Most are enforced by CI on every pull request; run the local commands
once against the release candidate as well.

- `npm run check` passes: lint, type-check (frontend + daemon), unit and
  daemon tests, API docs drift check, production build, and task-board
  validation (`npm run task-board:check`).
- `npm run audit:production` has no unreviewed findings. Every remaining
  finding must be registered in
  [security-audit-exceptions.json](security-audit-exceptions.json) with an
  owner, an applicability note, and an unexpired review date; expired or
  unregistered findings fail the audit. This network-backed check is a release
  gate, not a per-commit gate.
- CI `Quality Gates` is green on the release commit (fast `quality` job).
  The heavy checks run in the tag-triggered `Release Quality Gates` workflow
  (`.github/workflows/quality-release.yml`): mocked daemon flows
  (`e2e-mocked`), real isolated daemon core journey (`e2e-real-daemon`), the
  static demo smoke (`demo`), and the production dependency audit. The same
  workflow can be dispatched manually for a candidate ref.
- Request-body caps are verified by focused daemon tests: declared,
  chunked, and under-declared oversized bodies are rejected with `413`.
  Limits: 256 KiB default for mutating routes; 64 KiB for backup, restore,
  reprocess, integration-token, and other control routes; 640 KiB for
  `POST /bookmarks` and `PUT /bookmarks/:id` (notes up to 100 000
  characters); `/capture` 256 KiB; `/settings` 512 KiB; `/import` and
  `/import/preview` 10 MiB. The source of truth is `bodyLimitFor` in
  `daemon/src/server.ts`. See [SECURITY.md](../SECURITY.md) for the full
  boundary.
- The daemon remains loopback-only by default (`127.0.0.1:3210`, Docker
  `127.0.0.1:3210:3210`); any non-loopback origin must be an exact
  `CORS_ORIGINS` entry behind an authenticated proxy, never a wildcard.
See [CONTRIBUTING.md](../CONTRIBUTING.md) for contribution expectations.
