-- Migration 0031: expose rendered page captures on bookmarks and remove
-- collected page images from the local media cache.

ALTER TABLE bookmarks ADD COLUMN page_screenshot_url TEXT;

UPDATE bookmarks
SET page_screenshot_url = (
  SELECT '/media/bookmarks/' || bookmark_id || '/' || id
  FROM bookmark_media
  WHERE bookmark_id = bookmarks.id AND kind = 'page-screenshot'
  ORDER BY created_at DESC, id DESC
  LIMIT 1
)
WHERE EXISTS (
  SELECT 1 FROM bookmark_media
  WHERE bookmark_id = bookmarks.id AND kind = 'page-screenshot'
);

DELETE FROM bookmark_media WHERE kind = 'image';

INSERT OR IGNORE INTO schema_migrations(version) VALUES ('0031');
