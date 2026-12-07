# Tasks

## 1. Configuration and schema

- [x] 1.1 Add `PUBLIC_ORIGIN`, `WEBAUTHN_RP_ID` and enrolment-token settings to
  `Config`, with startup validation; verify with unit tests for valid http(s),
  invalid scheme/path/wildcard and the local default.
- [x] 1.2 Add additive migration `0023_access.sql` for `auth_state`,
  `webauthn_credentials` and `integration_tokens.scope`; verify with the
  migration test and a fresh in-memory database.
- [x] 1.3 Implement the session signer/verifier and key generation; verify with
  tests for round-trip, tampered payload, expired payload, wrong secret and
  key persistence across a reopened database.

## 2. Gate and public surface

- [x] 2.1 Apply one credential gate before the API routes and serve the SPA
  shell before it for HTML navigations; verify 200 for `/health`, `/login`,
  static assets and the bookmarklet bridge, and 401 for a data route without a
  credential.
- [x] 2.2 Require a session cookie for token mint/rotate/revoke, and keep
  `/mcp`, `/capture` and browser-integration routes bearer-only after the gate;
  verify with integration tests for session, bearer, missing and revoked
  credentials.
- [x] 2.3 Export the public-path predicate and add the route-enumeration guard;
  verify it passes on the current route table and fails when an unclassified
  route is injected.
- [x] 2.4 Add `PUBLIC_ORIGIN` to the CORS allowlist, send credentials in the
  API client, and set cookie `Secure` from the origin scheme; verify with
  CORS/cookie tests and a foreign-origin 403.

## 3. Passkey

- [x] 3.1 Add the approved server and browser packages; verify `bun install`
  and the daemon type-check succeed.
- [x] 3.2 Implement registration options and verification with the one-time
  enrolment token, credential storage and token clearing; verify missing/wrong
  token, successful enrolment (with a verifier seam), duplicate enrolment and
  that the token never appears in logs or payloads.
- [x] 3.3 Implement authentication options and verification with challenge,
  origin, RP ID and counter checks; verify success, unknown credential,
  counter regression and expired challenge.
- [x] 3.4 Add `grimoire auth status` and `grimoire auth reset`; verify the
  commands in the CLI test harness and the printed recovery guidance.

## 4. Token scope and capture

- [x] 4.1 Add `scope` to the token repository, create/list responses and API
  contract; verify old rows default to `full` and invalid scopes are rejected.
- [x] 4.2 Enforce `capture` scope on `/capture` while `full` still works, and
  make the bookmarklet token flow request `capture`; verify a capture token
  succeeds at `/capture` and gets 401 on `/bookmarks`, while a full token
  succeeds on both.

## 5. Frontend

- [x] 5.1 Add auth status/login/logout calls to `src/lib/api.ts` and send
  credentials with API requests; verify with the existing API client tests and
  a new credentials assertion.
- [x] 5.2 Add the `/login` page with passkey registration and sign-in states;
  verify with Vitest tests for the unconfigured, configured, success and error
  states.
- [x] 5.3 Add the auth gate and return-path handling, and a logout action;
  verify an unauthenticated app path shows login, a successful login returns to
  the requested path, and logout returns to login.

## 6. Contract, docs and verification

- [x] 6.1 Update `docs/api-contract.json` for the auth and token-scope shapes;
  verify `npm run docs:api:check` passes and `API.md` is regenerated.
- [x] 6.2 Write `docs/07-authentication.md`, update `docs/06-remote-access.md`,
  `README.md` and `SECURITY.md`; verify every documented command and path
  against the running daemon.
- [x] 6.3 Run the full gate and the container smoke: `npm run check`, `/health`
  200, `/` login 200, `/bookmarks` 401, cookie 200 after enrolment, bearer 200,
  revoked bearer 401; record the results.

## Verification log

- 2026-12-07: `npm run check` exits 0 with 413 frontend tests and 799 daemon
  tests; API documentation drift check is clean.
- 2026-12-07: container smoke on `127.0.0.1:13210` with a Chromium virtual
  authenticator: `/health` 200, login shell 200, `/bookmarks` 401, enrolment
  removed the token file, session `/bookmarks` 200, capture token `/capture`
  201 and `/bookmarks` 401, full token `/bookmarks` 200, revoke 401, logout 401
  on the next request, and a second passkey login 200.
- 2026-12-07: cross-origin development smoke with Vite on `localhost:8080` and
  the daemon on `localhost:3214` (`PUBLIC_ORIGIN` 8080): registration, session,
  logout and a second passkey login all returned 200.

## Workflow follow-up

- Archive the change after the owner's review and the fleet smoke test.
- Record the enrolled credential source and the image digest in the fleet
  runbook, not in this repository.
