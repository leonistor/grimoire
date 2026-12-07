# Design

## Context

`createApp` registers every route on one Hono instance (`daemon/src/server.ts`)
and the only credential checks are `requireIntegrationToken` on `/capture`,
`/mcp` and `/integrations/browser/v1/*`. The token mint route is open. Static
assets and the SPA shell are served by a `GET *` handler, and HTML navigations
fall back to `index.html`. The bind policy allows a container wildcard bind but
warns that tokenless REST routes are unsafe. There is no forwarded-header or
base-path handling, and CORS is a loopback default plus `CORS_ORIGINS`.

See `proposal.md` for motivation.

## Goals / Non-Goals

**Goals:**

- One gate in front of every data route, with an explicit, testable public set.
- A stateless owner session that survives restart and cannot be forged.
- Passkey enrolment and login with no process-global ceremony state.
- Integration tokens that remain usable for MCP, capture and scripts.
- A browser login flow that returns to the requested path.

**Non-Goals:**

- Multi-user accounts, passwords, OAuth, or a session table.
- Per-device session listing or remote revocation.
- Proxy-header trust, base-path hosting, or running without a reverse proxy.
- Rate limiting and audit logging; these can follow in a separate change.
- Reworking the local UI privacy lock; it is not authentication.

## Decisions

### One global gate and a public predicate

Register one `requireCredential` middleware before the route table. It allows
the explicit public paths (`/health`, `/auth/*`, `/capture/bookmarklet*`,
static assets) and gates everything else. A second middleware before the gate
serves `index.html` for browser navigations, so the SPA shell and the login
route stay reachable without exposing data. The route guard enumerates
`app.routes` and asserts every non-public route returns 401 without a
credential.

Alternative: an `api` Hono sub-app. Rejected because the existing app has
dual-purpose paths (`/settings`, `/tags`, `/bookmarks` are both API routes and
client navigations) and static `GET *` entries; a single ordered middleware
keeps the HTML shell split explicit and avoids a sub-app wildcard swallowing
login routes.

### Public SPA shell

The SPA shell and its static assets stay public. The shell contains no library
data; the client calls `/auth/status` and redirects to `/login`. Data API
routes are gated. `/login` is a normal client route in the same bundle.

Alternative: server-side redirect of every HTML navigation to `/login`.
Rejected because it complicates share-link return paths and adds a second HTML
surface for no data-protection gain. The route-enumeration guard covers API
routes, not the shell.

### Session format and key

`v1.<base64url(payload)>.<base64url(HMAC-SHA256)>`, payload
`{sub:"owner", iat, exp}`. A 32-byte secret is generated on first use and stored
in an `auth_state` row; it survives restore and restart. The cookie is
`grimoire_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, 30 days, and `Secure`
when `PUBLIC_ORIGIN` is https. Verification is constant-time and checks the
version, signature and expiry.

Alternative: a session table with opaque IDs. Rejected because single-owner
revocation is "delete the cookie" or rotate the secret, and the signed cookie
needs no per-request write.

### Ceremony state in a signed cookie

Registration and authentication options set a short-lived (5 minute)
`HttpOnly` ceremony cookie containing the challenge and ceremony type, signed
with the session key. The verify endpoint requires the matching cookie. No
challenge is kept in module state.

Alternative: a `webauthn_challenges` table. Rejected for the same reason as the
session table; the signed cookie is bounded by the browser and the TTL.

### Passkey library

Use `@simplewebauthn/server` for verification and
`@simplewebauthn/browser` for the browser ceremony. RP ID and expected origin
come from `PUBLIC_ORIGIN` (or an explicit `WEBAUTHN_RP_ID`); `userVerification`
and `residentKey` are `preferred`. Credentials are one row each:
credential ID, public key, counter, transports, timestamps.

Alternatives: `@passwordless-id/webauthn` (smaller, less used) and `fido2-lib`
(lower level, more code). See the Inbox decision.

### Enrolment token

If no credential exists, the daemon uses `AUTH_ENROLLMENT_TOKEN` when set,
otherwise `${DATA_DIR}/enrollment-token`. If neither exists, it generates a
token, writes the file with mode `0600` and logs the path, not the value. The
token is cleared from the database and the file after the first successful
registration. Recovery is a CLI reset followed by re-enrolment.

Alternative: refuse to start without an operator-provided token. Rejected for
first-boot and container ergonomics; the file is still one-time and
filesystem-protected.

### Token scope

Add a `scope` column with `full` and `capture`. Existing rows default to
`full`; new tokens default to `full`; the bookmarklet flow requests `capture`.
The gate accepts a bearer when its scope permits the route; capture accepts
`capture` or `full`. Token management requires a session cookie, not a bearer.

Alternative: keep every token API-wide as in `FORK.md`. The bookmarklet stores
its token in the browser, so a capture-only surface is the safer default. See
the Inbox decision.

### Explicit public origin

`PUBLIC_ORIGIN` is required for https deployments and defaults to
`http://localhost:${PORT}` locally. It is added to the CORS allowlist and used
for the WebAuthn origin, RP ID and cookie `Secure` decision. Startup rejects a
value that is not an absolute http(s) origin with no path, credentials or
wildcard.

Alternative: derive from `Host`/`X-Forwarded-*`. Rejected: header-controlled RP
IDs and origins are a spoofing surface, and there is no proxy-trust config.

### Route guard

Export the public-path predicate and the API sub-app's route table. A Bun test
enumerates `app.routes`, classifies each path as public or gated, and fails on
anything else. A second test sends an unauthenticated request to every
non-public route (with placeholder params) and expects 401.

## Risks / Trade-offs

- [Bookmarklet token escalation] → `capture` scope; a captured token cannot
  call `/bookmarks`.
- [Lost passkey] → `grimoire auth reset` deletes credentials and mints a new
  enrolment token; recovery is re-enrolment, documented.
- [Secure cookie on local http] → `Secure` is tied to the public origin
  scheme; local http stays usable, production https is strict.
- [Two tabs overwrite the ceremony cookie] → 5-minute single ceremony; the
  user retries; no server state leaks.
- [Proxy origin mismatch] → exact `PUBLIC_ORIGIN`; foreign writes already 403.
- [Existing tokens become more powerful] → default `full` is documented; a
  capture token can be minted for the bookmarklet.
- [Counterless authenticators] → accept a zero counter per the library's
  verification result; do not force increment on authenticators that do not
  use counters.
- [Shell is public] → it contains no data; every API response is gated, and the
  guard test covers the API route table.

## Migration Plan

1. Apply additive migration `0023_access.sql` (auth state, credentials, token
   scope).
2. Deploy with `PUBLIC_ORIGIN`, `CORS_ORIGINS` and the enrollment token source.
3. Enrol the passkey, then mint a `full` token for agents and a `capture` token
   for the bookmarklet.
4. Rollback: an older image ignores the new tables and cookie; existing tokens
   remain valid. Sessions become invalid only if the auth state row is deleted.

## Resolved Choices

- Passkey library: `@simplewebauthn/server` 14.1.0 with
  `@simplewebauthn/browser` 14.0.0, confirmed 2026-12-07.
- Token scope: `capture` and `full` columns, confirmed 2026-12-07; existing
  rows default to `full`.
