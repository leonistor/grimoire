# Tasks

## 1. CLI command

- [x] 1.1 Add `grimoire bookmarks capture-missing [--limit N] [--yes] [--json] [--daemon-url URL]` to `usage()` and `handleBookmarksCommand`, validating `--limit` between 1 and 500 and defaulting to 20, and verify `cd daemon && bun run cli --help` lists it
- [x] 1.2 Select active bookmarks with `page_screenshot_url IS NULL` ordered by saved date descending and report them as a dry run without writing, and verify a test with a temp DB shows the selected IDs and no capture calls
- [x] 1.3 With `--yes`, call `POST /bookmarks/:id/screenshot` for each selected bookmark, continue on per-item failures, and print a final `requested/captured/failed` summary, and verify a CLI test with mocked fetch covers one success and one 422 failure

## 2. Verification and docs

- [x] 2.1 Document the bounded backfill command and its dry-run default in `docs/03-using-grimoire.md`, and verify `npm run docs:links:check` passes
- [x] 2.2 Run `cd daemon && bun run check`, `cd daemon && bun test src/test/cli-bookmarks.test.ts` and a dry run against the local dev DB, and verify all pass with no capture written
