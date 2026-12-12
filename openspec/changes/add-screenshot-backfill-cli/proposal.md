# Proposal

## Why

A restored or copied database can have hundreds of bookmark rows but almost no cached media files. The owner chose on-demand capture backfill, so filling those gaps should be an explicit, bounded CLI action rather than automatic capture on add or reprocess.

## What Changes

- Add `grimoire bookmarks capture-missing --limit N [--yes] [--json] [--daemon-url URL]` that selects active bookmarks without `page_screenshot_url`, newest first, and calls the existing capture action for each.
- Default to a dry run that reports the selected bookmark IDs; `--yes` performs captures. Continue on per-item failures and report them.
- Skip bookmarks that already have a rendered capture; keep the existing public-URL guard and add no automatic pipeline capture.
- Document the command and add focused CLI tests.

## Capabilities

### New Capabilities
- `screenshot-backfill`: explicit, bounded capture of rendered screenshots for bookmarks that lack one.

### Modified Capabilities
- None.

## Impact

- `daemon/src/cli.ts`, CLI tests and `docs/03-using-grimoire.md`.
- No API contract change; the command reuses `POST /bookmarks/:id/screenshot`.
- No provider call and no new dependency.
