# Design

## Context

`@playwright/test` `^1.65.2` is already a root dev dependency, and a matching Chromium build is cached locally, but the Bun daemon has no browser runtime. `daemon/src/media/bookmark-media.ts` downloads OG images into `media-cache` and records them in `bookmark_media` with `kind` in `('favicon','screenshot','image')`. `daemon/src/lib/public-url.ts` is the existing SSRF guard. See `docs/research/work-plan-2026-12-12.md` for the options and measurements behind this change.

## Goals / Non-Goals

**Goals:**
- One authenticated action to capture a bookmark's live page, callable from the daemon route and a thin CLI wrapper.
- Explicit provenance so a rendered capture can never be confused with an OG preview.
- Bounded cost, time and network reach for every capture.

**Non-Goals:**
- No automatic capture during fetch, reprocess or import.
- No change to the `bookmark.screenshot` field or to the UI label for OG previews.
- No browser dependency in the public demo bundle.

## Decisions

- **Route plus CLI wrapper.** Add `POST /bookmarks/:id/screenshot` as a gated data route; add a CLI command that calls the same action. The route is the single implementation surface so authentication and the route-classification guard cover it once. Rejected: a daemon-internal queue job (unnecessary state for an explicit action); a client-only browser (cannot use the daemon's media cache).
- **Playwright as a daemon runtime dependency.** Pin `playwright` to the same version family as the dev dependency (`^1.65.2`) and install Chromium in the Docker image. Rejected: system Chrome CLI (macOS-only, absent from the Linux image) and pipeline-wide capture (unbounded cost and more untrusted pages).
- **New media kind.** Add migration `0030_page_screenshot_kind.sql` extending `bookmark_media.kind` with `page-screenshot`, stored under the existing `media-cache` directory. `source_url` records the page URL and a capture marker; `alt` records the capture method. Rejected: reusing `screenshot` (would overwrite OG provenance); a separate table (duplicates the media cache contract).
- **Safety before navigation.** Resolve the stored bookmark URL, validate it with `parsePublicHttpUrl`, disable `file://` and local resource access, cap redirects, and re-check each redirect target before following. Rejected: trusting the URL because it was accepted at capture time (state and redirects can change).
- **JPEG at a fixed viewport.** Capture at 1280×800 with a 15-second timeout and store JPEG quality 80, bounded by the media cache size limits. Rejected: full-page PNG (unbounded height and size).

## Risks / Trade-offs

- [Docker image grows by the browser toolchain] → Install only Chromium and its dependencies in the image; document the size in the release notes.
- [Playwright behavior under Bun differs from Node] → Verify import and a real capture in the focused daemon test before any product wiring; fall back to spawning the installed Playwright CLI if the library import fails.
- [A public page can still be slow or hostile] → Timeout, redirect cap, viewport cap and no automatic retry.
- [Capture action could overwrite an existing capture] → Replace only the `page-screenshot` record for that bookmark; the OG preview row is never modified.

## Migration Plan

Add the forward-only migration `0030_page_screenshot_kind.sql`; existing rows keep their kind. No data backfill and no user action are required. Rollback is code-only: stop calling the action and leave the unused rows in place; never rewrite shipped migrations.
