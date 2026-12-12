import type { Database } from "bun:sqlite";
import { existsSync, readdirSync, rmSync } from "fs";
import { join } from "path";

const MEDIA_DIR = join("media-cache", "bookmarks");

/**
 * Remove media-cache/bookmarks/<id> directories with no matching bookmarks row.
 * Clears crash-window orphans after migrate rollback and on daemon open.
 */
export function cleanupOrphanBookmarkMedia(db: Database, dataDir: string): void {
  const cacheRoot = join(dataDir, "media-cache", "bookmarks");
  if (!existsSync(cacheRoot)) return;
  let entries: string[];
  try {
    entries = readdirSync(cacheRoot);
  } catch {
    return;
  }
  const existsStmt = db.query<{ ok: number }, [string]>(
    "SELECT 1 AS ok FROM bookmarks WHERE id = ? LIMIT 1"
  );
  const cachePathsStmt = db.query<{ cache_path: string }, [string]>(
    "SELECT cache_path FROM bookmark_media WHERE bookmark_id = ?"
  );

  for (const id of entries) {
    if (!id || id.startsWith(".")) continue;
    if (!existsStmt.get(id)) {
      try {
        rmSync(join(cacheRoot, id), { recursive: true, force: true });
      } catch {
        // best-effort
      }
      continue;
    }

    const referenced = new Set(cachePathsStmt.all(id).map((row) => row.cache_path));
    const bookmarkDir = join(cacheRoot, id);
    let files: string[];
    try {
      files = readdirSync(bookmarkDir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (file.startsWith(".")) continue;
      const relativePath = join(MEDIA_DIR, id, file);
      if (referenced.has(relativePath)) continue;
      try {
        rmSync(join(bookmarkDir, file), { force: true });
      } catch {
        // best-effort
      }
    }
  }
}
