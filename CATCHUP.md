# Upstream catch-up — fork `leonistor/grimoire`

Status: 2026-12-07. This is the fork's upstream-maintenance guide, adapted from
`bbossa/grimoire`'s runbook. It replaces his Trivy/CVE procedure with this
fork's checks; do not copy his CVE overrides.

## What this fork is

A personal fork of [`goniszewski/grimoire`](https://github.com/goniszewski/grimoire)
with two independent streams, both branched from `chore/baseline`:

- **access** (`feat/access`) — passkey authentication, signed sessions and
  scoped integration tokens.
- **vocabulary** (`feat/vocabulary`) — the active/deprecated tag vocabulary,
  active-only classification, immutable evidence and the backfill.

The fork sends no pull request upstream: one measured issue, then the maintainer
decides. The image is `ghcr.io/leonistor/grimoire`, pinned by digest in the fleet
repository. One fork release tag is cut when both streams are green.

## The sync check

`.github/workflows/upstream-sync.yml` runs Mondays 07:00 UTC and on demand. It
compares `upstream/main` with `chore/baseline` and opens or refreshes a single
`chore: upstream catch-up` issue with the commit count, the upstream SHA and the
latest upstream release tag. It never merges, pushes a branch or changes code.

Scheduled workflows run from the repository's default branch, so this check
becomes live once `main` carries the workflow file (the first release merge).
Until then, follow the steps below by hand. The check also needs
`chore/baseline` on `origin`; push it when the owner asks.

## Prerequisites

- `git` plus the repository's usual toolchain (`bun`, `npm`; `npm run check` is
  the gate). `gh` is only needed to exercise the workflow locally.
- `origin` is this fork; `upstream` is read-only:

```sh
git remote add upstream https://github.com/goniszewski/grimoire.git   # once
git remote set-url --push upstream DISABLE
git fetch upstream --tags
```

- Never enable the upstream push URL. Never commit to `main`.

## Preserve these fork changes

When a merge conflicts, the fork side is the one to keep:

- `src/test/setup.ts` — the Node 26 jsdom `localStorage` binding.
- `package.json` — the npm 12 `allowScripts` pins for `esbuild` and `@swc/core`.
- `openspec/`, `FORK.md`, `CATCHUP.md`, `.github/workflows/upstream-sync.yml`.
- The fork's Docker-only release path. Upstream adds Homebrew and native-archive
  machinery on catch-up; drop it again: the `changes` and `homebrew` jobs in
  `.github/workflows/quality.yml`, `Formula/`, `install.sh`, and the
  Homebrew/archive/installer scripts under `scripts/`. The fork publishes a
  container and a GitHub Release only, so a macOS job that cannot acquire a
  runner must never gate `main`.
- The access and vocabulary implementations, their migrations and their OpenSpec
  records. Migration numbers `0023` and `0024` are shipped: when upstream adds
  migrations, renumber **upstream's** new files above the fork's highest number
  and update each file's header comment and `INSERT OR IGNORE` version. Never
  renumber the fork's files — their `ALTER TABLE` statements are not re-runnable.
- Generated API docs are regenerated, never hand-merged: run `npm run docs:api`.

## Steps

### 1. Choose the upstream release tag

Catch up on a release tag, not on `upstream/main` directly.

```sh
git fetch upstream --tags
git tag --sort=-v:refname | head -3          # latest upstream tag
git log --oneline chore/baseline..vX.Y.Z | wc -l
git diff chore/baseline vX.Y.Z --stat -- package.json daemon/package.json Dockerfile
```

### 2. Merge the tag on a sync branch

```sh
git switch -c sync/upstream-vX.Y.Z chore/baseline
git merge vX.Y.Z --no-edit
```

Conflict guidance:

- **Lockfiles** (`bun.lock`, `daemon/bun.lock`, `package-lock.json`): take the
  upstream side, then reinstall so the fork's pins are reapplied:

  ```sh
  git checkout --theirs bun.lock && bun install
  git checkout --theirs daemon/bun.lock && (cd daemon && bun install)
  ```

  For `package-lock.json`, settle `package.json` first and run `npm install`.

- **`allowScripts` pins**: if `esbuild` or `@swc/core` moved, regenerate the
  exact versions with npm 12's `npm approve-scripts` and commit the new block.
  Do not drop the block: npm 12 otherwise blocks the install scripts.

- **`src/test/setup.ts`**: keep the `globalThis.jsdom.window.localStorage`
  binding. It is a no-op on Node 22 and required on Node 26.

- **Generated docs** (`API.md`, `docs/api-contract.json`, `docs/openapi.json`):
  never resolve by hand. The daemon route changes first, then
  `npm run docs:api` regenerates them.

### 3. Verify

```sh
npm run check
openspec validate --all
```

`npm run check` covers lint, both type-checks, frontend and daemon tests, release
metadata, API doc drift and the production build. For a stream that changed,
also run the focused tests named in that stream's tasks.

### 4. Land on the baseline and forward it

```sh
git switch chore/baseline
git merge --no-ff sync/upstream-vX.Y.Z --no-edit

git switch feat/access
git merge chore/baseline --no-edit
git switch feat/vocabulary
git merge chore/baseline --no-edit
```

Resolve the shared-file conflicts (contract, generated docs, `docs/`), rerun
`npm run check` on each stream, and record the catch-up in the history table.

### 5. Release when both streams are green

Cut one fork release tag (for example `v1.4.0-lex.1`), never move `latest`, and
pin the resulting image digest in the fleet repository. The release workflow and
image hardening are their own change; this guide only keeps the source current.

## History

| Date | Upstream base | Fork baseline | Notes |
| --- | --- | --- | --- |
| 2026-12-07 | `v1.4.0` / `cd375db` | `65fb613` | Fork baseline: quality-gate unblock, then fork docs and OpenSpec context (`4098d87`). Access and vocabulary branch from it. |
| 2026-12-10 | `v1.6.0` / `06529bb` | `3a59fa9` | Code-only catch-up on `verify/v1.6.0-lex`: upstream migrations renumbered `0025`–`0028`; token restore keeps `scope`; auth gate composed with app lock. `npm run check` exit 0 (1071 daemon tests across 99 files), `openspec validate --all --strict` 2/2. No fork tag, image or fleet change. |
