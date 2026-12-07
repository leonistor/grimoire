# Authentication

This fork can authenticate its own front door with a passkey and a signed
session cookie. It is still a single-owner application: there is one passkey
identity, no accounts, no passwords and no multi-user mode.

## What is public

Only these requests work without a credential when authentication is enabled:

- `GET /health`
- `/auth/*` — status, logout and the WebAuthn ceremony endpoints
- The login shell and its static assets
- `GET /capture/bookmarklet` and `/capture/bookmarklet.js` — the bookmarklet
  bridge, which receives its capture token through `postMessage`

Every other data route requires either the owner session cookie or a valid
integration bearer token. Token management is session-only; a bearer token
cannot mint or revoke tokens.

## Enabling it

Authentication is on by default when `NODE_ENV=production` (the container sets
it) or when `PUBLIC_ORIGIN` is a non-loopback origin. Local development keeps
it off unless you ask for it.

```sh
PUBLIC_ORIGIN=https://bookmarks.example.com
AUTH_REQUIRED=true
```

`PUBLIC_ORIGIN` is the browser-facing origin. It drives the WebAuthn RP ID and
expected origin, CORS and the cookie `Secure` flag. The daemon never derives it
from the `Host` header. `WEBAUTHN_RP_ID` defaults to the origin's hostname.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | `http://localhost:3210` | Exact browser-facing origin |
| `WEBAUTHN_RP_ID` | origin hostname | WebAuthn RP ID |
| `AUTH_REQUIRED` | production/non-loopback: true | Require a credential for data routes |
| `AUTH_SESSION_DAYS` | `30` | Session lifetime |
| `AUTH_ENROLLMENT_TOKEN` | unset | Operator-supplied one-time enrolment token |
| `AUTH_ENROLLMENT_TOKEN_FILE` | `$DATA_DIR/enrollment-token` | Generated one-time token file |

`PUBLIC_ORIGIN` must be an absolute http(s) origin with no path, credentials,
query, fragment or wildcard. The daemon refuses to start with an invalid value.

## First start

When authentication is enabled and no passkey exists, the daemon prepares a
one-time enrolment token:

1. `AUTH_ENROLLMENT_TOKEN` is used when set.
2. Otherwise `AUTH_ENROLLMENT_TOKEN_FILE` is read when it exists.
3. Otherwise a token is generated and written to that file with mode `0600`.

The daemon logs the file path, never the token:

```text
Authentication enabled; enrolment token generated {"path":"/data/enrollment-token"}
```

Open `PUBLIC_ORIGIN`, paste the token into the setup screen and create a
passkey. The token is cleared from SQLite and the file after the first
successful registration. Further registration is rejected while a passkey
exists.

The browser must be on the same origin as `PUBLIC_ORIGIN`. In local
development, use `http://localhost:8080` for the Vite app and set
`PUBLIC_ORIGIN=http://localhost:8080`; do not mix `localhost` and `127.0.0.1`,
which are different sites to the cookie jar.

## Sessions

- `grimoire_session` is HMAC-SHA256 signed and `HttpOnly`, `SameSite=Lax`,
  `Path=/`, 30 days by default.
- `Secure` is set when `PUBLIC_ORIGIN` uses https.
- The signing key is generated once and stored in SQLite, so a restart or a
  database restore keeps existing sessions valid.
- Logout clears the cookie. Deleting the `auth_state` row or running
  `grimoire auth reset` invalidates every session after the next restart.

There is no session table and no per-device session list.

## Integration tokens

Create tokens in **Settings → Browser Integration**. The full secret is shown
once.

- `full` — REST, MCP, browser extension and capture. Use this for MCP clients
  and the extension.
- `capture` — only `POST /capture`. Use this for a bookmarklet; it cannot read
  the library.

Token management requires a session cookie. Revocation is immediate. A
presented but invalid bearer token is rejected even when authentication is
disabled, so a stale token cannot silently fall through.

## Recovery

A lost passkey is recovered by re-enrolment. On the machine that holds the
database:

```sh
grimoire auth reset --yes
```

This removes all passkeys, clears sessions and the old token, and prepares a
new enrolment token (the environment token if configured, otherwise the file).
Restart the daemon, then open the app and enrol the replacement passkey. The
old passkey can no longer sign in.

If you set `AUTH_ENROLLMENT_TOKEN` yourself, `auth reset` reuses it; rotate the
environment value if it may have leaked.

## Reverse proxy

Set `PUBLIC_ORIGIN` and `CORS_ORIGINS` to the exact browser-facing origin:

```sh
PUBLIC_ORIGIN=https://bookmarks.example.com
CORS_ORIGINS=https://bookmarks.example.com
```

Terminate TLS at the proxy and keep the daemon on `127.0.0.1:3210` or the
container's loopback publish. The proxy must preserve the `Origin` header;
do not rewrite it. App-level auth does not replace a firewall, a VPN or proxy
access control — keep those in front of a public host as defense in depth.

## Local development

```sh
# daemon
AUTH_REQUIRED=false npm run daemon:dev

# or test the passkey flow
AUTH_REQUIRED=true PUBLIC_ORIGIN=http://localhost:8080 npm run daemon:dev
```

Read the generated enrolment token from the data directory
(`~/.local/share/littleimp/enrollment-token` by default). The Vite app must be
opened at `http://localhost:8080`, matching `PUBLIC_ORIGIN`.

## Limits

- One owner, one passkey identity; there is no password reset or second factor.
- No multi-user accounts, no per-device sessions and no session revocation UI.
- No rate limiting on the login or WebAuthn endpoints.
- A local process that can read the database can reset authentication.
- HTTP origins are supported for local development; use HTTPS for a public
  host so the session cookie is `Secure`.
