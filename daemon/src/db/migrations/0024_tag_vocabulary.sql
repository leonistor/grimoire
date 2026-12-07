-- Migration 0024: tag vocabulary status and immutable classification evidence.
--
-- Tags gain an active/deprecated lifecycle. Only active tags are offered to
-- enrichment; deprecation never detaches a tag from a bookmark. Each tag
-- selection run is appended as evidence and cannot be rewritten.

ALTER TABLE tags ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'deprecated'));

CREATE INDEX idx_tags_status ON tags(status);

CREATE TABLE vocabulary_classification_runs (
  id             TEXT PRIMARY KEY,
  bookmark_id    TEXT NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
  model          TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  candidates     TEXT NOT NULL, -- JSON array of active tag names offered to the model
  selected_tags  TEXT NOT NULL, -- JSON array of tag names applied to the bookmark
  rejected_tags  TEXT NOT NULL, -- JSON array of names returned but not active at write time
  confidence     REAL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX idx_vocabulary_classification_runs_bookmark
  ON vocabulary_classification_runs(bookmark_id, created_at);

CREATE TRIGGER vocabulary_classification_runs_immutable
BEFORE UPDATE ON vocabulary_classification_runs
BEGIN
  SELECT RAISE(ABORT, 'vocabulary_classification_runs is immutable');
END;

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0024');
