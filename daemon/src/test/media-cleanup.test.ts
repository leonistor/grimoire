import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BookmarkRepository } from "../db/bookmark-repository.js";
import { cleanupOrphanBookmarkMedia } from "../media/cleanup-orphan-bookmark-media.js";
import { listBookmarkMedia } from "../media/bookmark-media.js";
import { makeTestDb } from "./helpers/db.js";

describe("bookmark media orphan cleanup", () => {
  let db: Database;
  let dataDir: string;
  let repo: BookmarkRepository;

  beforeEach(async () => {
    db = makeTestDb();
    dataDir = await mkdtemp(join(tmpdir(), "little-imp-media-cleanup-"));
    repo = new BookmarkRepository(db, { dataDir });
  });

  afterEach(async () => {
    db.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("returns the rendered capture as a distinct media field", () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    const kinds = ["favicon", "screenshot", "image", "page-screenshot"] as const;
    kinds.forEach((kind, index) => {
      db.query(
        `INSERT INTO bookmark_media
           (id, bookmark_id, kind, source_url, cache_path, media_type, size_bytes)
         VALUES (?, ?, ?, ?, ?, 'image/jpeg', 4)`
      ).run(`${kind}-row`, bookmark.id, kind, `https://example.com/${kind}`, `media-cache/${kind}-${index}.jpg`);
    });

    const media = listBookmarkMedia(db, bookmark.id);
    expect(media.favicon?.kind).toBe("favicon");
    expect(media.screenshot?.kind).toBe("screenshot");
    expect(media.page_screenshot?.kind).toBe("page-screenshot");
    expect(media.images).toEqual([]);
  });

  it("removes unreferenced files but keeps all referenced media kinds", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    const dir = join(dataDir, "media-cache", "bookmarks", bookmark.id);
    await mkdir(dir, { recursive: true });

    const kinds = ["favicon", "screenshot", "page-screenshot"] as const;
    kinds.forEach((kind, index) => {
      // Match the real cache_path format written by the media helpers.
      const relative = join("media-cache", "bookmarks", bookmark.id, `${kind}-${index}.jpg`);
      db.query(
        `INSERT INTO bookmark_media
           (id, bookmark_id, kind, source_url, cache_path, media_type, size_bytes)
         VALUES (?, ?, ?, ?, ?, 'image/jpeg', 4)`
      ).run(`${kind}-row`, bookmark.id, kind, `https://example.com/${kind}`, relative);
    });

    for (const kind of kinds) {
      await writeFile(join(dir, `${kind}-${kinds.indexOf(kind)}.jpg`), "keep");
    }
    const orphan = join(dir, "image-0-stale.jpg");
    await writeFile(orphan, "delete");

    cleanupOrphanBookmarkMedia(db, dataDir);

    expect(existsSync(orphan)).toBe(false);
    for (const kind of kinds) {
      expect(existsSync(join(dir, `${kind}-${kinds.indexOf(kind)}.jpg`))).toBe(true);
    }
  });
});
