/**
 * On-demand rendered page captures.
 *
 * This module is deliberately separate from the OG-image downloader: a capture
 * is stored with its own media kind and never replaces a bookmark's preview.
 */

import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { chromium } from "playwright";

import { parsePublicHttpUrl } from "../lib/public-url.js";
import { resolveCachePath, sourceHash } from "./bookmark-media.js";

const VIEWPORT = { width: 1280, height: 800 } as const;
const NAVIGATION_TIMEOUT_MS = 15_000;
const MAX_CAPTURE_BYTES = 5 * 1024 * 1024;
const MEDIA_DIR = join("media-cache", "bookmarks");

export class PageScreenshotError extends Error {
  constructor(
    readonly status: 404 | 422 | 500,
    message: string
  ) {
    super(message);
    this.name = "PageScreenshotError";
  }
}

export interface CaptureRoute {
  request(): { url(): string };
  abort(): Promise<void> | void;
  continue(): Promise<void> | void;
}

export interface CapturePage {
  route(
    pattern: string,
    handler: (route: CaptureRoute) => void | Promise<void>
  ): Promise<void> | void;
  goto(
    url: string,
    options: { waitUntil: "domcontentloaded"; timeout: number }
  ): Promise<unknown> | void;
  screenshot(options: { type: "jpeg"; quality: number }): Promise<Uint8Array>;
}

export interface CaptureBrowser {
  newPage(options: { viewport: typeof VIEWPORT }): Promise<CapturePage>;
  close(): Promise<void>;
}

export type CaptureBrowserFactory = () => Promise<CaptureBrowser>;

const defaultBrowserFactory: CaptureBrowserFactory = async () =>
  (await chromium.launch({ headless: true })) as unknown as CaptureBrowser;

export interface CaptureResult {
  mediaId: string;
  url: string;
}

/**
 * Capture one bookmark's page and store it as `page-screenshot` media.
 * A browser factory can be injected for tests; production uses Playwright Chromium.
 */
export async function captureBookmarkPageScreenshot(
  db: Database,
  opts: {
    bookmarkId: string;
    dataDir: string;
    browserFactory?: CaptureBrowserFactory;
  }
): Promise<CaptureResult> {
  const row = db
    .query<{ url: string }, [string]>(
      "SELECT url FROM bookmarks WHERE id = ? AND is_trashed = 0"
    )
    .get(opts.bookmarkId);
  if (!row) throw new PageScreenshotError(404, "Bookmark not found");

  const target = parsePublicHttpUrl(row.url);
  if (!target.ok) {
    throw new PageScreenshotError(422, "Bookmark URL is not a public http(s) URL");
  }

  const browser = await (opts.browserFactory ?? defaultBrowserFactory)();
  let cachePath: string | null = null;

  try {
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.route("**/*", (route) => {
      if (!parsePublicHttpUrl(route.request().url()).ok) return route.abort();
      return route.continue();
    });
    await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS });

    const bytes = await page.screenshot({ type: "jpeg", quality: 80 });
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_CAPTURE_BYTES) {
      throw new PageScreenshotError(500, "Rendered capture was empty or too large");
    }

    const bookmarkDir = join(MEDIA_DIR, opts.bookmarkId);
    await mkdir(resolveCachePath(opts.dataDir, bookmarkDir), { recursive: true });
    const relativePath = join(
      bookmarkDir,
      `page-screenshot-0-${sourceHash(target.href)}.jpg`
    );
    cachePath = resolveCachePath(opts.dataDir, relativePath);
    await Bun.write(cachePath, bytes);

    const existing = db
      .query<{ id: string; cache_path: string }, [string]>(
        "SELECT id, cache_path FROM bookmark_media WHERE bookmark_id = ? AND kind = 'page-screenshot'"
      )
      .all(opts.bookmarkId);

    const mediaId = randomUUID();
    const url = `/media/bookmarks/${opts.bookmarkId}/${mediaId}`;
    db.transaction(() => {
      for (const media of existing) {
        db.query("DELETE FROM bookmark_media WHERE id = ?").run(media.id);
      }
      db.query(
        `INSERT INTO bookmark_media
           (id, bookmark_id, kind, source_url, cache_path, media_type, size_bytes, alt, display_order)
         VALUES (?, ?, 'page-screenshot', ?, ?, 'image/jpeg', ?, ?, 0)`
      ).run(
        mediaId,
        opts.bookmarkId,
        `${target.href}#playwright-capture`,
        relativePath,
        bytes.byteLength,
        `Rendered page capture (Playwright, ${VIEWPORT.width}x${VIEWPORT.height})`
      );
      db.query("UPDATE bookmarks SET page_screenshot_url = ? WHERE id = ?").run(url, opts.bookmarkId);
    })();

    // The filename is derived from the URL, so a re-capture reuses the same
    // path. Only remove old files that are distinct from the one just written.
    for (const media of existing) {
      if (media.cache_path === relativePath) continue;
      await rm(resolveCachePath(opts.dataDir, media.cache_path), { force: true });
    }

    return { mediaId, url };
  } catch (err) {
    if (cachePath) await rm(cachePath, { force: true });
    if (err instanceof PageScreenshotError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    throw new PageScreenshotError(500, `Page capture failed: ${message}`);
  } finally {
    await browser.close();
  }
}
