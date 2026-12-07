-- Migration 0023: owner authentication state and passkey credentials.
--
-- auth_state is a small key/value store for the session signing secret, the
-- owner user id and the one-time enrolment token hash. It is intentionally
-- separate from the JSON settings file so a database restore keeps sessions.

CREATE TABLE IF NOT EXISTS auth_state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  credential_id TEXT NOT NULL UNIQUE,
  public_key    BLOB NOT NULL,
  counter       INTEGER NOT NULL DEFAULT 0,
  transports    TEXT,
  name          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  last_used_at  TEXT
);

-- Existing tokens were minted for the old capture/MCP-only surface. They keep
-- working as full credentials; the bookmarklet can be given a capture token.
ALTER TABLE integration_tokens
  ADD COLUMN scope TEXT NOT NULL DEFAULT 'full'
  CHECK (scope IN ('full', 'capture'));

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0023');
