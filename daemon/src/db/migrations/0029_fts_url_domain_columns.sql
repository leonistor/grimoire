-- Migration 0029: index the URL and domain in bookmarks_fts.
--
-- Keyword search used to fall back to a LIKE scan over bookmarks.url/domain
-- because the FTS table had no columns for them. Appending `url` and `domain`
-- to the FTS row makes that match indexed. Existing bm25 weights keep their
-- positions: bookmark_id, title, summary, tags, content, then url, domain.
--
-- FTS5 cannot reliably ADD COLUMN, so the table is created, copied with the
-- explicit rowids from bookmark_fts_rowid, dropped and renamed inside one
-- transaction. Rowids are preserved verbatim, so the mapping stays valid.
-- Triggers are dropped first and recreated below with the two new columns.

DROP TRIGGER IF EXISTS trg_bookmarks_fts_insert;
DROP TRIGGER IF EXISTS trg_bookmarks_fts_update;
DROP TRIGGER IF EXISTS trg_bookmarks_fts_delete;
DROP TRIGGER IF EXISTS trg_bookmark_content_fts_insert;
DROP TRIGGER IF EXISTS trg_bookmark_content_fts_update;
DROP TRIGGER IF EXISTS trg_bookmark_content_fts_delete;
DROP TRIGGER IF EXISTS trg_bookmark_tags_fts_insert;
DROP TRIGGER IF EXISTS trg_bookmark_tags_fts_delete;

-- Drop stale mapping rows and FTS rows without a live bookmark before the copy.
DELETE FROM bookmark_fts_rowid WHERE bookmark_id NOT IN (SELECT id FROM bookmarks);
DELETE FROM bookmarks_fts WHERE rowid NOT IN (SELECT fts_rowid FROM bookmark_fts_rowid);

CREATE VIRTUAL TABLE bookmarks_fts_new USING fts5(
  bookmark_id UNINDEXED,
  title,
  summary,
  tags,
  content,
  url,
  domain,
  tokenize='unicode61 remove_diacritics 1'
);

INSERT INTO bookmarks_fts_new (rowid, bookmark_id, title, summary, tags, content, url, domain)
SELECT f.rowid, f.bookmark_id, f.title, f.summary, f.tags, f.content,
       COALESCE(b.url, ''), COALESCE(b.domain, '')
FROM bookmarks_fts f
JOIN bookmarks b ON b.id = f.bookmark_id;

DROP TABLE bookmarks_fts;
ALTER TABLE bookmarks_fts_new RENAME TO bookmarks_fts;

-- ─── bookmarks → FTS ──────────────────────────────────────────────────────────

CREATE TRIGGER trg_bookmarks_fts_insert
AFTER INSERT ON bookmarks
BEGIN
  DELETE FROM bookmarks_fts
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = NEW.id);
  INSERT OR IGNORE INTO bookmark_fts_rowid (fts_rowid, bookmark_id)
  VALUES (
    MAX(
      COALESCE((SELECT MAX(fts_rowid) FROM bookmark_fts_rowid), 0),
      COALESCE((SELECT rowid FROM bookmarks_fts ORDER BY rowid DESC LIMIT 1), 0)
    ) + 1,
    NEW.id
  );
  INSERT INTO bookmarks_fts (rowid, bookmark_id, title, summary, tags, content, url, domain)
  VALUES (
    (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = NEW.id),
    NEW.id, COALESCE(NEW.title, NEW.url, ''), COALESCE(NEW.description, ''), '', '',
    COALESCE(NEW.url, ''), COALESCE(NEW.domain, '')
  );
END;

CREATE TRIGGER trg_bookmarks_fts_update
AFTER UPDATE OF title, url, domain ON bookmarks
WHEN OLD.title IS NOT NEW.title
  OR (NEW.title IS NULL AND OLD.url IS NOT NEW.url)
  OR OLD.url IS NOT NEW.url
  OR OLD.domain IS NOT NEW.domain
BEGIN
  UPDATE bookmarks_fts
  SET title  = COALESCE(NEW.title, NEW.url, ''),
      url    = COALESCE(NEW.url, ''),
      domain = COALESCE(NEW.domain, '')
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = OLD.id);
END;

CREATE TRIGGER trg_bookmarks_fts_delete
AFTER DELETE ON bookmarks
BEGIN
  DELETE FROM bookmarks_fts
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = OLD.id);
  DELETE FROM bookmark_fts_rowid WHERE bookmark_id = OLD.id;
END;

-- ─── bookmark_content → FTS (0019 / 0002 semantics, unchanged) ────────────────

CREATE TRIGGER trg_bookmark_content_fts_insert
AFTER INSERT ON bookmark_content
BEGIN
  UPDATE bookmarks_fts
  SET summary = CASE
        WHEN NEW.summary IS NOT NULL AND trim(NEW.summary) != ''
             AND (SELECT description FROM bookmarks WHERE id = NEW.bookmark_id) IS NOT NULL
             AND trim(COALESCE((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), '')) != ''
             AND instr(NEW.summary, (SELECT description FROM bookmarks WHERE id = NEW.bookmark_id)) = 0
             AND instr((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), NEW.summary) = 0
          THEN trim((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id) || ' ' || NEW.summary)
        WHEN NEW.summary IS NOT NULL AND trim(NEW.summary) != ''
          THEN trim(NEW.summary)
        ELSE COALESCE((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), '')
      END,
      content = COALESCE(NEW.markdown, '')
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = NEW.bookmark_id);
END;

CREATE TRIGGER trg_bookmark_content_fts_update
AFTER UPDATE ON bookmark_content
BEGIN
  UPDATE bookmarks_fts
  SET summary = CASE
        WHEN NEW.summary IS NOT NULL AND trim(NEW.summary) != ''
             AND (SELECT description FROM bookmarks WHERE id = NEW.bookmark_id) IS NOT NULL
             AND trim(COALESCE((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), '')) != ''
             AND instr(NEW.summary, (SELECT description FROM bookmarks WHERE id = NEW.bookmark_id)) = 0
             AND instr((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), NEW.summary) = 0
          THEN trim((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id) || ' ' || NEW.summary)
        WHEN NEW.summary IS NOT NULL AND trim(NEW.summary) != ''
          THEN trim(NEW.summary)
        ELSE COALESCE((SELECT description FROM bookmarks WHERE id = NEW.bookmark_id), '')
      END,
      content = COALESCE(NEW.markdown, '')
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = NEW.bookmark_id);
END;

CREATE TRIGGER trg_bookmark_content_fts_delete
AFTER DELETE ON bookmark_content
BEGIN
  UPDATE bookmarks_fts
  SET summary = '', content = ''
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = OLD.bookmark_id);
END;

-- ─── bookmark_tags → FTS (0002 semantics, unchanged) ──────────────────────────

CREATE TRIGGER trg_bookmark_tags_fts_insert
AFTER INSERT ON bookmark_tags
BEGIN
  UPDATE bookmarks_fts
  SET tags = (
    SELECT COALESCE(GROUP_CONCAT(t.name, ' '), '')
    FROM tags t
    JOIN bookmark_tags bt ON bt.tag_id = t.id
    WHERE bt.bookmark_id = NEW.bookmark_id
  )
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = NEW.bookmark_id);
END;

CREATE TRIGGER trg_bookmark_tags_fts_delete
AFTER DELETE ON bookmark_tags
BEGIN
  UPDATE bookmarks_fts
  SET tags = (
    SELECT COALESCE(GROUP_CONCAT(t.name, ' '), '')
    FROM tags t
    JOIN bookmark_tags bt ON bt.tag_id = t.id
    WHERE bt.bookmark_id = OLD.bookmark_id
  )
  WHERE rowid = (SELECT fts_rowid FROM bookmark_fts_rowid WHERE bookmark_id = OLD.bookmark_id);
END;

ANALYZE bookmarks_fts;
INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0029');
