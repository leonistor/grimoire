# Proposal

## Why

Grimoire stores an OG image in `bookmark.screenshot` and already labels it honestly as a preview, but it has no way to capture what a page actually looks like. The owner picked a bounded, on-demand capture so the feature does not add a browser to the automatic fetch pipeline.

## What Changes

- Add an authenticated, on-demand action for capturing a real rendered image of one existing bookmark's URL with Playwright.
- Reuse the daemon's public HTTP URL guard before navigation and block redirects to disallowed targets.
- Store the capture in the local media cache with a distinct media kind and provenance; leave the existing OG preview untouched.
- Add `playwright` as a daemon runtime dependency and install Chromium in the Docker image. Capture is not part of normal fetch or reprocess jobs.

## Capabilities

### New Capabilities
- `bookmark-media-capture`: on-demand rendered page captures, their safety constraints, and their storage provenance.

### Modified Capabilities
- None.

## Impact

- `daemon/package.json`, lockfile, Dockerfile and daemon media module.
- A new gated daemon route and a thin CLI wrapper; a new SQLite migration for the media kind.
- Generated API docs from the daemon-owned contract, and user docs for the action.
- No change to the existing OG preview field or to automatic pipeline behavior.
