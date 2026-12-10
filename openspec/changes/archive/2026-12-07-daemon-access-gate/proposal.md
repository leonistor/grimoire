# Proposal

## Why

The daemon assumes loopback trust. Only capture, MCP and browser-integration
paths require a token, the token mint endpoint is open, and the bind policy
warns that public exposure is unsupported. The fork deploys the same daemon
behind the fleet proxy at `bookmarks.parsedw.ink`, so every data route needs a
credential the application itself checks. Doing this before the image is
published and before the vocabulary branch extends the API avoids shipping a
public host with an open REST surface.

## What Changes

- Add a global API gate: every data route requires a valid signed session
  cookie or a valid integration bearer token, and returns 401 otherwise.
- Keep a small public surface: `/health`, `/auth/*`, the login shell and its
  static assets, and the bookmarklet bridge pages.
- Add passkey enrolment and login for the owner: a one-time enrolment token,
  credential and signature counter in SQLite, and short-lived ceremony state.
- Add an HMAC-signed session cookie (`HttpOnly`, `Secure` on https,
  `SameSite=Lax`, 30 days) whose signing key is stored in SQLite.
- Accept a valid integration bearer token on every gated route; keep token
  mint, rotate and revoke session-only; keep `/mcp`, `/capture` and
  browser-integration routes bearer-only.
- Add explicit `PUBLIC_ORIGIN` and RP ID configuration used for WebAuthn, CORS
  and cookie decisions; never derive them from the `Host` header.
- Add a route-enumeration test that fails when a registered API route is
  neither public nor gated.
- **BREAKING** for direct daemon clients without a credential: those requests
  now return 401.
- Add a frontend login route and auth state; the API client sends credentials.
- Document authentication, remote access and the new public surface.

## Capabilities

### New Capabilities

- `daemon-access`: authentication, session, passkey and integration-token
  behaviour for the daemon's HTTP surface.

### Modified Capabilities

None.

## Impact

`daemon/src/server.ts`, `daemon/src/config.ts`, a new SQLite migration, new
auth modules and routes, the integration-token repository and route, the
capture/MCP/browser-integration guards, `docs/api-contract.json` and generated
API docs, `src/App.tsx`, the API client and a new login page, `docs/06`, a new
`docs/07-authentication.md`, `README.md`, `SECURITY.md`, and the passkey
dependencies.
