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

The Vite dev server proxies `/media` to `VITE_DAEMON_URL` (default
`http://127.0.0.1:3210`), so cached bookmark images load from the UI origin.
The daemon keeps `Cross-Origin-Resource-Policy: same-origin`; production serves
the frontend and media from the daemon origin. If you serve the frontend from a
different origin in production, proxy `/media` there too.

Bookmark detail and narrow-viewport navigation both use the shadcn **Sheet**
side panel: detail opens from the right, navigation from the left. The vaul
Drawer primitive is not part of the app; a Sheet closes by button, backdrop or
Escape, with no swipe gesture. An inline edit inside the detail Sheet cancels on
the first Escape and closes the Sheet on the second.

## Architecture at a glance

The UI talks only to the daemon over loopback. The daemon owns SQLite, the job
queue and the pipeline worker.

```mermaid
flowchart LR
  UI["React UI :8080"] --> API["Bun daemon :3210"]
  API --> DB["SQLite data dir"]
  API --> Q["Job queue"]
  Q --> P["Pipeline worker"]
  P --> DB
```

The pipeline stages run in order. Only `ai_enrich` and the nightly organization
agent cross the provider boundary; every other stage is local. A rendered page
screenshot is captured on demand, never by this pipeline.

```mermaid
flowchart TD
  S["saved"] --> F["fetch"]
  F --> E["extract"]
  E --> M{"usable page metadata?"}
  M -->|yes| SU["summary from metadata"]
  M -->|no| A["ai_enrich — external provider"]
  SU --> T["active vocabulary tags"]
  A --> T
  T --> V["embed"]
  V --> I["index"]
  I --> DB["SQLite + FTS5"]
```

The metadata gate decides whether the LLM is needed at all:

```mermaid
flowchart TD
  F["Fetch HTML"] --> X["Extract metadata and text"]
  X --> G{"description specific and long enough?"}
  G -->|yes| M["Persist summary from metadata"]
  G -->|no| L["LLM summary prompt"]
```

Tag classification may only attach names that are active at write time. It
never creates vocabulary; an owner action creates or revives a tag.

```mermaid
stateDiagram-v2
  [*] --> Active: owner import or explicit create
  Active --> Proposed: enrichment offers active names
  Proposed --> Attached: exact active match at write time
  Proposed --> Rejected: not active, logged as evidence
  Attached --> Deprecated: backfill or owner status change
  Deprecated --> Attached: historical attachment stays visible
```

## Provider boundary in tests and probes

`ai_enrich` and the nightly organization agent are the only normal paths that
call a configured AI provider. A test or ad-hoc probe that reaches either path
needs explicit owner consent first; read-only checks, local fixtures and mocked
providers do not. Creating a bookmark in a local daemon with a provider
configured can trigger the ingest pipeline's `ai_enrich` step even when the
probe only cares about another feature. Disable the provider or use a mocked
daemon for such tests.

## Local data may not be fresh

A source checkout's data directory has at times been a copy of production
(observed 2026-12-10 with 1,846 bookmarks, and a production provider key in
`~/.config/littleimp/config.json`). Before destructive or billable commands,
inspect `DATA_DIR` and the saved settings; do not assume a fresh library. This
is a local development trap, not a product behavior.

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

- `npm run check` passes: release metadata check, lint, type-check
  (frontend + daemon), unit and daemon tests, docs links check, API docs drift
  check, production build, and task-board validation (`npm run task-board:check`).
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
  reprocess, integration-token and other control routes, including
  `/settings/test-s3`, `/demo/load` and `/migrate/legacy/*`; 640 KiB for
  `POST /bookmarks` and `PUT /bookmarks/:id` (notes up to 100 000
  characters); `/capture` 256 KiB; `/settings` 512 KiB; `/import` and
  `/import/preview` 10 MiB. The source of truth is `bodyLimitFor` in
  `daemon/src/server.ts`. See [SECURITY.md](../SECURITY.md) for the full
  boundary.
- The daemon remains loopback-only by default (`127.0.0.1:3210`, Docker
  `127.0.0.1:3210:3210`); any non-loopback origin must be an exact
  `CORS_ORIGINS` entry behind an authenticated proxy, never a wildcard.
See [CONTRIBUTING.md](../CONTRIBUTING.md) for contribution expectations.
