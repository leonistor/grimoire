# Proposal

## Why

The daemon sends `Cross-Origin-Resource-Policy: same-origin`, so a Vite UI on `:8080` cannot load media from daemon `:3210`; every bookmark image falls back to the placeholder even when the cache file exists. Production serves the frontend from the daemon, so the same relative path works there without relaxing security headers.

## What Changes

- Return daemon media paths such as `/media/bookmarks/...` as relative URLs instead of prefixing `DAEMON_URL`.
- Add a Vite dev-server proxy for `/media` targeting `VITE_DAEMON_URL` (default `http://127.0.0.1:3210`).
- Keep the existing handling of `data:` images and same-origin absolute URLs; continue rejecting external and credentials-bearing URLs.
- Leave the daemon's CORP and CORS policy unchanged.
- Document the dev proxy and verify images load from the Vite origin.

## Capabilities

### New Capabilities
- `local-media-urls`: how frontend code addresses daemon media so it works from both Vite and daemon-served origins.

### Modified Capabilities
- None.

## Impact

- `src/lib/media-url.ts` and its tests.
- `vite.config.ts` and dev documentation.
- No daemon, API contract or generated-doc change.
