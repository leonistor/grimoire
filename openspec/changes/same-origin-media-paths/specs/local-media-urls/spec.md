# Spec Delta

## Purpose

Defines how the frontend addresses local daemon media so images load from the Vite dev origin and the daemon-served production origin without weakening browser security headers.

## ADDED Requirements

### Requirement: Relative daemon media paths

The frontend SHALL request daemon media through relative paths such as `/media/bookmarks/:bookmarkId/:mediaId`, not through an absolute daemon URL. In development, the Vite server SHALL proxy `/media` to the configured daemon URL. In production, the daemon-served frontend SHALL resolve the same path on its own origin.

#### Scenario: Development media load
- **WHEN** the UI is served by Vite and a bookmark has a cached media path
- **THEN** the browser requests that path on the Vite origin and Vite proxies it to the daemon

#### Scenario: Production media load
- **WHEN** the UI is served by the daemon and a bookmark has a cached media path
- **THEN** the browser requests that path on the daemon origin and the image loads

### Requirement: URL safety unchanged

The media URL helper SHALL continue to allow `data:image/...` URLs and absolute URLs on the browser's own origin, and SHALL reject external origins and URLs with embedded credentials.

#### Scenario: External media URL rejected
- **WHEN** an API response contains an absolute media URL on a foreign origin
- **THEN** the helper returns null and the UI uses its normal fallback

#### Scenario: Same-origin absolute URL kept
- **WHEN** an API response contains an absolute media URL on the current origin
- **THEN** the helper returns it unchanged

### Requirement: No CORP relaxation

The daemon SHALL keep `Cross-Origin-Resource-Policy: same-origin` on media responses. This change MUST NOT widen media exposure to arbitrary embedding pages.

#### Scenario: Media response headers
- **WHEN** a client requests a cached media file
- **THEN** the response keeps the daemon's same-origin resource policy
