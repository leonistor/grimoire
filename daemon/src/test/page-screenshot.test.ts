import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BookmarkRepository } from "../db/bookmark-repository.js";
import {
  PageScreenshotError,
  captureBookmarkPageScreenshot,
  type CaptureBrowser,
  type CaptureBrowserFactory,
  type CaptureRoute,
} from "../media/page-screenshot.js";
import { makeTestDb } from "./helpers/db.js";

interface FakeState {
  aborted: string[];
  continued: string[];
  gotoUrls: string[];
  closed: boolean;
}

function fakeBrowser(options: {
  requestUrls?: string[];
  gotoError?: Error;
  screenshotBytes?: Uint8Array;
} = {}): { factory: CaptureBrowserFactory; state: FakeState } {
  const state: FakeState = { aborted: [], continued: [], gotoUrls: [], closed: false };
  let handler: ((route: CaptureRoute) => void | Promise<void>) | null = null;

  const browser: CaptureBrowser = {
    newPage: async () => ({
      route: async (_pattern, routeHandler) => {
        handler = routeHandler;
      },
      goto: async (url) => {
        state.gotoUrls.push(url);
        for (const requestUrl of options.requestUrls ?? [url]) {
          const route: CaptureRoute = {
            request: () => ({ url: () => requestUrl }),
            abort: () => {
              state.aborted.push(requestUrl);
            },
            continue: () => {
              state.continued.push(requestUrl);
            },
          };
          await handler?.(route);
        }
        if (options.gotoError) throw options.gotoError;
      },
      screenshot: async () => options.screenshotBytes ?? new Uint8Array([1, 2, 3, 4]),
    }),
    close: async () => {
      state.closed = true;
    },
  };

  return { factory: async () => browser, state };
}

describe("page screenshot capture", () => {
  let db: Database;
  let dataDir: string;
  let repo: BookmarkRepository;

  beforeEach(async () => {
    db = makeTestDb();
    dataDir = await mkdtemp(join(tmpdir(), "little-imp-screenshot-"));
    repo = new BookmarkRepository(db, { dataDir });
  });

  afterEach(async () => {
    db.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("stores a rendered capture beside an existing OG preview", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    db.query(
      `INSERT INTO bookmark_media
         (id, bookmark_id, kind, source_url, cache_path, media_type, size_bytes, alt)
       VALUES (?, ?, 'screenshot', ?, ?, 'image/jpeg', 4, 'Preview of Example')`
    ).run("og-media", bookmark.id, "https://example.com/og.png", "media-cache/og.jpg");

    const { factory, state } = fakeBrowser({ screenshotBytes: new Uint8Array([10, 20, 30]) });
    const result = await captureBookmarkPageScreenshot(db, {
      bookmarkId: bookmark.id,
      dataDir,
      browserFactory: factory,
    });

    const kinds = db
      .query<{ kind: string }, [string]>(
        "SELECT kind FROM bookmark_media WHERE bookmark_id = ? ORDER BY kind"
      )
      .all(bookmark.id)
      .map((row) => row.kind);
    expect(kinds).toEqual(["page-screenshot", "screenshot"]);

    const capture = db
      .query<{ source_url: string; alt: string; media_type: string }, [string]>(
        "SELECT source_url, alt, media_type FROM bookmark_media WHERE id = ?"
      )
      .get(result.mediaId)!;
    expect(capture.source_url).toBe("https://example.com/article#playwright-capture");
    expect(capture.alt).toContain("Playwright");
    expect(capture.media_type).toBe("image/jpeg");
    expect(result.url).toBe(`/media/bookmarks/${bookmark.id}/${result.mediaId}`);
    expect(
      db.query<{ page_screenshot_url: string | null }, [string]>(
        "SELECT page_screenshot_url FROM bookmarks WHERE id = ?"
      ).get(bookmark.id)!.page_screenshot_url
    ).toBe(result.url);
    expect(state.continued).toContain("https://example.com/article");
    expect(state.closed).toBe(true);
  });

  it("keeps the file when re-capturing the same URL", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    const { factory } = fakeBrowser({ screenshotBytes: new Uint8Array([10, 20, 30]) });
    const opts = { bookmarkId: bookmark.id, dataDir, browserFactory: factory };

    await captureBookmarkPageScreenshot(db, opts);
    const second = await captureBookmarkPageScreenshot(db, opts);

    const cachePath = db
      .query<{ cache_path: string }, [string]>(
        "SELECT cache_path FROM bookmark_media WHERE id = ?"
      )
      .get(second.mediaId)!.cache_path;
    expect(existsSync(join(dataDir, cachePath))).toBe(true);
    expect(
      db.query<{ count: number }, [string]>(
        "SELECT COUNT(*) AS count FROM bookmark_media WHERE bookmark_id = ? AND kind = 'page-screenshot'"
      ).get(bookmark.id)!.count
    ).toBe(1);
  });

  it("refuses a bookmark whose URL is private", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    db.query("UPDATE bookmarks SET url = ? WHERE id = ?").run("http://127.0.0.1/secret", bookmark.id);
    const { factory } = fakeBrowser();

    await expect(
      captureBookmarkPageScreenshot(db, {
        bookmarkId: bookmark.id,
        dataDir,
        browserFactory: factory,
      })
    ).rejects.toMatchObject({ status: 422 });

    expect(
      db.query<{ count: number }, [string]>(
        "SELECT COUNT(*) AS count FROM bookmark_media WHERE bookmark_id = ?"
      ).get(bookmark.id)!.count
    ).toBe(0);
  });

  it("aborts a private redirect before storing a capture", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    const privateUrl = "http://127.0.0.1/secret";
    const { factory, state } = fakeBrowser({
      requestUrls: ["https://example.com/article", privateUrl],
      gotoError: new Error("net::ERR_FAILED"),
    });

    await expect(
      captureBookmarkPageScreenshot(db, {
        bookmarkId: bookmark.id,
        dataDir,
        browserFactory: factory,
      })
    ).rejects.toBeInstanceOf(PageScreenshotError);

    expect(state.aborted).toContain(privateUrl);
    expect(
      db.query<{ count: number }, [string]>(
        "SELECT COUNT(*) AS count FROM bookmark_media WHERE bookmark_id = ?"
      ).get(bookmark.id)!.count
    ).toBe(0);
  });

  it("leaves no artifact when navigation times out", async () => {
    const bookmark = repo.create("https://example.com/article", "Example");
    const { factory } = fakeBrowser({ gotoError: new Error("Timeout 15000ms exceeded") });

    await expect(
      captureBookmarkPageScreenshot(db, {
        bookmarkId: bookmark.id,
        dataDir,
        browserFactory: factory,
      })
    ).rejects.toMatchObject({ status: 500 });

    expect(existsSync(join(dataDir, "media-cache", "bookmarks", bookmark.id))).toBe(false);
  });
});
