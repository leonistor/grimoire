# Design

## Context

`src/lib/media-url.ts` currently prefixes relative daemon paths with `DAEMON_URL`, producing `http://127.0.0.1:3210/media/...` even when the UI is served by Vite on `:8080`. `daemon/src/server.ts:213` sets `Cross-Origin-Resource-Policy: same-origin` on every response, so Chrome blocks those image loads with `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin`. `vite.config.ts` has no proxy. The daemon already serves the built frontend from its own origin in production.

## Goals / Non-Goals

**Goals:**
- Make media requests same-origin in both dev and production.
- Keep the daemon's same-origin resource policy intact.
- Preserve `data:` images and reject unsafe external media URLs.

**Non-Goals:**
- No change to API calls; they remain absolute daemon URLs with CORS.
- No backfill of missing cache files; that is a separate CLI change.
- No change to gallery/detail layout.

## Decisions

- **Relative paths for daemon media.** `normaliseDaemonMediaUrl` returns `/media/...` unchanged. Rejected: prefixing with `DAEMON_URL` (blocked by CORP on Vite) and relaxing CORP on media (wider exposure to arbitrary embedding pages).
- **Vite proxy for `/media`.** Add `server.proxy["/media"]` with `target: env.VITE_DAEMON_URL ?? "http://127.0.0.1:3210"`, `changeOrigin: true`. Rejected: a separate media subdomain (needs CORS/CORP work and a production route).
- **Same-origin absolute URLs still allowed.** Compare absolute URLs against `window.location.origin` in the browser and `DAEMON_URL` in tests. Rejected: rejecting all absolute URLs (would break existing data captured before this change).
- **Keep security headers unchanged.** `Cross-Origin-Resource-Policy: same-origin` stays; the frontend simply stops making cross-origin media requests.

## Risks / Trade-offs

- [A production deployment serving the frontend from a different origin] → It must proxy `/media` too; document that requirement. The fork's existing proxy serves frontend and daemon on one public origin.
- [Vite proxy target may be stale] → Derive it from `VITE_DAEMON_URL`, which the dev daemon session already uses, with a loopback default.
- [Existing tests assert absolute media URLs] → Update them to relative paths and add a Vite-origin load check.

## Migration Plan

No data or API migration. Rollback reverts the helper and Vite config; existing media rows and files are untouched.

## Open Questions

None. The owner picked the same-origin/proxy model.
