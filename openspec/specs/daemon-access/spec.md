# daemon-access Specification

## Purpose

Protects the daemon's HTTP surface with an owner passkey session and managed integration tokens while keeping health, login and bridge surfaces reachable.

## Requirements

### Requirement: Public surface

The daemon SHALL allow unauthenticated requests only for health checks, auth endpoints, the login shell and its static assets, and the bookmarklet bridge pages. Every other request SHALL be treated as a data request and SHALL require a credential.

#### Scenario: Health check without a credential

- **WHEN** a client requests `/health` without a session or bearer token
- **THEN** the daemon returns 200 with the health payload

#### Scenario: Login shell without a credential

- **WHEN** a browser requests `/login` without a session
- **THEN** the daemon returns the HTML application shell

#### Scenario: Bookmarklet bridge without a credential

- **WHEN** a browser requests `/capture/bookmarklet` or `/capture/bookmarklet.js` without a session
- **THEN** the daemon returns the bridge page or script

#### Scenario: Data route without a credential

- **WHEN** a client requests `/bookmarks` without a session or bearer token
- **THEN** the daemon returns 401

### Requirement: Gated data surface

Every registered API route outside the public surface SHALL require either a valid session cookie or a valid integration bearer token. A missing, malformed, expired or revoked credential SHALL return 401 with a `WWW-Authenticate` challenge.

#### Scenario: Missing credential

- **WHEN** a data route is called with no credential
- **THEN** the daemon returns 401 and a bearer challenge

#### Scenario: Valid session

- **WHEN** a data route is called with a correctly signed, unexpired session cookie
- **THEN** the daemon processes the request

#### Scenario: Valid bearer

- **WHEN** a data route is called with a valid integration bearer token
- **THEN** the daemon processes the request

#### Scenario: Malformed bearer

- **WHEN** a data route is called with an `Authorization` header that is not a well-formed bearer token
- **THEN** the daemon returns 401 and does not fall back to another credential

#### Scenario: Revoked bearer

- **WHEN** a data route is called with a token that has been revoked
- **THEN** the daemon returns 401

### Requirement: Session cookie

A successful login SHALL issue an HMAC-signed session cookie that is `HttpOnly`, `SameSite=Lax`, `Path=/`, valid for 30 days, and `Secure` when the public origin uses https. The daemon SHALL reject a cookie with an invalid signature or an expired payload.

#### Scenario: Cookie attributes

- **WHEN** login succeeds on an https public origin
- **THEN** the `Set-Cookie` header carries `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` and a 30-day expiry

#### Scenario: Round trip

- **WHEN** the issued cookie is presented to a data route before expiry
- **THEN** the daemon accepts the session

#### Scenario: Tampered payload

- **WHEN** the payload of a session cookie is changed without re-signing
- **THEN** the daemon rejects the session with 401

#### Scenario: Expired session

- **WHEN** the session expiry time has passed
- **THEN** the daemon rejects the session with 401

#### Scenario: Signing key persists

- **WHEN** the daemon restarts with the same database
- **THEN** a session issued before the restart remains valid

### Requirement: Passkey enrolment

The daemon SHALL require a one-time enrolment token before registering the first passkey. It SHALL store the credential ID, public key and signature counter, clear the enrolment token after success, and reject further enrolment while a credential exists.

#### Scenario: Missing or wrong enrolment token

- **WHEN** registration verification is attempted without the active enrolment token
- **THEN** the daemon rejects it with 401 or 403 and stores no credential

#### Scenario: Successful enrolment

- **WHEN** registration verification carries the active token and a valid attestation
- **THEN** the daemon stores the credential, clears the token and issues a session

#### Scenario: Second enrolment

- **WHEN** registration verification is attempted while a credential exists
- **THEN** the daemon rejects it with 409 and does not replace the credential

#### Scenario: Token is not exposed

- **WHEN** the enrolment token is generated or read at startup
- **THEN** the daemon logs its file path but not the token value

### Requirement: Passkey login

The daemon SHALL verify the assertion signature, challenge, origin, RP ID and signature counter before issuing a session. It SHALL update the stored counter and SHALL reject unknown credentials and counter regression.

#### Scenario: Valid assertion

- **WHEN** the owner completes a passkey assertion for a stored credential
- **THEN** the daemon verifies it, updates the counter and issues a session

#### Scenario: Unknown credential

- **WHEN** the assertion names a credential ID that is not stored
- **THEN** the daemon rejects it with 401

#### Scenario: Counter regression

- **WHEN** the assertion counter is not greater than the stored counter for a credential that uses counters
- **THEN** the daemon rejects it with 401

#### Scenario: Expired challenge

- **WHEN** the assertion is verified after the ceremony challenge expired
- **THEN** the daemon rejects it with 401

### Requirement: Integration token access

A valid integration bearer token SHALL authorize gated data routes according to its scope. When authentication is enabled, minting, rotating and revoking tokens SHALL require a session cookie, not a bearer token.

#### Scenario: Bearer accesses data

- **WHEN** a gated data route is called with a valid bearer whose scope permits that route
- **THEN** the daemon processes the request

#### Scenario: Bearer cannot mint

- **WHEN** token creation is attempted with a bearer token and no session
- **THEN** the daemon returns 401 or 403

#### Scenario: Session can mint

- **WHEN** token creation is attempted with a valid session cookie
- **THEN** the daemon creates the token

#### Scenario: Revocation is immediate

- **WHEN** a token is revoked and then presented to a gated route
- **THEN** the daemon returns 401

#### Scenario: Local mode without authentication

- **WHEN** authentication is disabled and no session exists
- **THEN** token management is allowed as a local-first operation

### Requirement: Public origin

The daemon SHALL use an explicitly configured public origin for WebAuthn RP ID and origin, CORS and cookie security decisions. It SHALL reject an invalid origin at startup and SHALL NOT derive the RP ID from the `Host` header.

#### Scenario: Configured https origin

- **WHEN** `PUBLIC_ORIGIN` is `https://bookmarks.parsedw.ink`
- **THEN** WebAuthn and CORS use that exact origin and the cookie is `Secure`

#### Scenario: Invalid origin

- **WHEN** `PUBLIC_ORIGIN` is not an absolute http(s) origin
- **THEN** the daemon refuses to start with a configuration error

#### Scenario: Foreign browser origin

- **WHEN** a browser write arrives from an origin outside the public origin and `CORS_ORIGINS`
- **THEN** the daemon returns 403

#### Scenario: Host header is not authoritative

- **WHEN** a request carries a different `Host` header
- **THEN** the WebAuthn RP ID and expected origin remain the configured values

### Requirement: Route classification guard

The test suite SHALL enumerate the registered routes and fail when a non-public API route is not covered by the gate. The guard SHALL fail when a new route is added without a public or gated classification.

#### Scenario: Current routes pass

- **WHEN** the guard runs against the registered route table
- **THEN** every route is either public or gated and the test passes

#### Scenario: Unclassified route fails

- **WHEN** a route is registered outside the public set and the gate
- **THEN** the guard fails and names the route

### Requirement: Auth status and logout

The daemon SHALL expose a public auth status endpoint reporting whether the request is authenticated and whether a passkey is configured, and SHALL clear the session cookie on logout.

#### Scenario: Unauthenticated status

- **WHEN** `/auth/status` is called without a session
- **THEN** it reports `authenticated: false` and the passkey configuration state

#### Scenario: Authenticated status

- **WHEN** `/auth/status` is called with a valid session
- **THEN** it reports `authenticated: true`

#### Scenario: Logout

- **WHEN** logout is called with a session
- **THEN** the response clears the session cookie and the next data request returns 401

### Requirement: Browser login flow

The frontend SHALL send credentials with API requests and SHALL redirect an unauthenticated browser to `/login`, returning to the requested path after a successful passkey ceremony.

#### Scenario: Unauthenticated navigation

- **WHEN** an unauthenticated browser opens an application path other than `/login`
- **THEN** the frontend shows the login route

#### Scenario: Successful login

- **WHEN** the owner completes the passkey ceremony from the login route
- **THEN** the frontend returns to the requested path

#### Scenario: Authenticated navigation

- **WHEN** an authenticated browser opens an application path
- **THEN** the frontend renders the application without showing login
