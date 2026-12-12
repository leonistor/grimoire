# Design

## Context

`grimoire bookmarks screenshot <id>` captures one bookmark through `POST /bookmarks/:id/screenshot`. That action already validates public URLs, blocks private redirects, stores `page-screenshot` media and sets `bookmarks.page_screenshot_url`. A copied database can have hundreds of rows whose media files are absent; the owner chose explicit backfill rather than automatic capture.

## Goals / Non-Goals

**Goals:**
- A bounded, reviewable batch command for filling missing rendered captures.
- Reuse the single-bookmark capture route so security and provenance stay identical.
- Continue on per-item failures with a clear report.

**Non-Goals:**
- No automatic capture in add, import or reprocess.
- No new bulk daemon route or API contract entry.
- No re-download of OG images and no AI provider call.

## Decisions

- **CLI-only batch.** The command opens the local SQLite DB to select IDs, then calls the daemon route over HTTP. Rejected: a new daemon bulk endpoint (more API surface and auth complexity) and direct browser use in the CLI (duplicates capture logic).
- **Bounded dry run by default.** `--limit` defaults to 20 and is capped at 500. Without `--yes`, the command lists selected IDs only. Rejected: immediate writes (too easy to spend time inadvertently).
- **Failure isolation.** Each `requestJson` call is wrapped; a failure is recorded with bookmark ID and message and the loop continues. Rejected: aborting on first failure (one private URL would block the batch).
- **No provider path.** The capture action uses Playwright only; no enrichment or organization agent is involved.
- **Output shape.** Text lines for interactive use, `--json` for scripting. Both include a final `{ requested, captured, failed }` summary.

## Risks / Trade-offs

- [CLI reads local DB but calls a possibly remote daemon] → Document that the command must run on the same machine as the daemon data dir, like `vocabulary backfill`.
- [Auth-enabled daemon] → Support `LITTLEIMP_TOKEN` as the single-bookmark CLI command already does.
- [Long batches] → Keep the 500 cap and per-item timeout from `requestJson`/HTTP; report progress per ID.

## Migration Plan

No migration. Rollback is removing the CLI subcommand.

## Open Questions

None. The owner chose on-demand capture backfill.
