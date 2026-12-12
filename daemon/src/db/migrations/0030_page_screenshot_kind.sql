-- Migration 0030: allow rendered page captures in the local media cache.
-- Existing favicon, screenshot and image rows keep their kind.

CREATE TABLE bookmark_media_new (
  id            TEXT PRIMARY KEY,
  bookmark_id   TEXT NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('favicon','screenshot','image','page-screenshot')),
  source_url    TEXT NOT NULL,
  cache_path    TEXT NOT NULL UNIQUE,
  media_type    TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL CHECK (size_bytes >= 0),
  alt           TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO bookmark_media_new (
  id, bookmark_id, kind, source_url, cache_path, media_type,
  size_bytes, alt, display_order, created_at
)
SELECT id, bookmark_id, kind, source_url, cache_path, media_type,
       size_bytes, alt, display_order, created_at
FROM bookmark_media;

DROP TABLE bookmark_media;
ALTER TABLE bookmark_media_new RENAME TO bookmark_media;

CREATE INDEX idx_bookmark_media_bookmark
  ON bookmark_media(bookmark_id, kind, display_order);

CREATE UNIQUE INDEX idx_bookmark_media_source
  ON bookmark_media(bookmark_id, kind, source_url);

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0030');
