# Tasks

## 1. Dependency and storage

- [x] 1.1 Add `playwright` `1.65.2` (exact, matching the cached Chromium revision) to `daemon/package.json`, update the daemon lockfile, and verify `cd daemon && bun -e "import('playwright')"` succeeds
- [x] 1.2 Add `0030_page_screenshot_kind.sql` extending `bookmark_media.kind` with `page-screenshot`, and verify `cd daemon && bun test src/test/migrations.test.ts` passes with ordering intact
- [x] 1.3 Add the Chromium install step to the Docker image and verify `docker build -t grimoire-capture-check .` completes with the browser present in the final image

## 2. Capture implementation

- [x] 2.1 Implement a capture helper under `daemon/src/media/` that resolves a bookmark URL, applies `parsePublicHttpUrl`, navigates with a fixed viewport, timeout and redirect cap, and returns a bounded JPEG, with a failed capture leaving no cache file or media row; verify focused daemon tests cover success, timeout and no artifact on failure
- [x] 2.2 Add redirect re-validation in the capture helper and verify a test where a page redirects to a loopback address is refused
- [x] 2.3 Add `POST /bookmarks/:id/screenshot` as a gated route and register it in `daemon/src/server.ts`; verify the route-classification guard passes and a missing credential returns 401
- [x] 2.4 Add the thin CLI command that calls the same action and verify `cd daemon && bun run cli --help` lists it and a dry invocation reports a clear error for an unknown bookmark id
- [x] 2.5 Store captures with `kind='page-screenshot'` and distinct provenance, leaving existing OG preview rows untouched; verify a test where a bookmark with an OG preview ends with both records

## 3. Contract, docs and integration

- [x] 3.1 Regenerate the API contract with `npm run docs:api` and verify `npm run docs:api:check` is clean
- [x] 3.2 Document the on-demand action and its safety limits in `docs/03-using-grimoire.md`, and verify `npm run docs:links:check` resolves the new text
- [x] 3.3 Run `cd daemon && bun test src/test/bookmark-media.test.ts src/test/migrations.test.ts` plus a manual capture of one known public bookmark, and verify the saved image and its media row match the spec's provenance requirement
