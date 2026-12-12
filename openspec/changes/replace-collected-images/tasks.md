# Tasks

## 1. Storage and migration

- [x] 1.1 Add `0031_replace_collected_images.sql` adding `bookmarks.page_screenshot_url`, backfilling it from existing `page-screenshot` media rows, and deleting `bookmark_media` rows with `kind='image'`; verify `cd daemon && bun test src/test/migrations.test.ts` passes and a migrated test DB has no image rows
- [x] 1.2 Extend `cleanupOrphanBookmarkMedia` to remove cache files under each bookmark directory that are not referenced by `bookmark_media.cache_path`, and verify a test keeps favicon, OG and page-screenshot files while deleting an unreferenced file
- [x] 1.3 Stop `cacheBookmarkMedia` from storing `kind='image'` candidates while keeping favicon and OG preview caching, and verify a focused daemon test shows an `<img>` candidate produces no media row

## 2. API and provenance

- [x] 2.1 Add `page-screenshot` to `BookmarkMediaKind`, expose `page_screenshot` from `listBookmarkMedia`, and keep `images` empty; verify a daemon test with all four kinds returns the correct fields
- [x] 2.2 Set `page_screenshot_url` on the bookmark row whenever a capture is stored or replaced, and verify the existing page-screenshot test asserts both the media row and the bookmark URL
- [x] 2.3 Add `page_screenshot_url` to the Bookmark schema and `page_screenshot` to `BookmarkMediaSet`, regenerate with `npm run docs:api`, and verify `npm run docs:api:check` is clean

## 3. Frontend display

- [x] 3.1 Add `pageScreenshot` to `ApiBookmarkMediaSet`/`UIBookmark` mapping and a single primary-image resolver in `src/lib/media-url.ts` using rendered capture → OG preview → `placeholder.svg`, and verify unit tests cover all three orders and the base-URL path
- [x] 3.2 Change `BookmarkGalleryCard` to use the resolver and show the placeholder image instead of a favicon tile, and verify its existing tests plus a new fallback-order test pass
- [x] 3.3 Change `BookmarkDetailContent` to show only the resolved primary image and the favicon, with provenance-aware alt text, and verify a focused test shows no extracted-image thumbnails

## 4. Verification and docs

- [x] 4.1 Update `docs/03-using-grimoire.md` to describe the single primary image and the fallback order, and verify `npm run docs:links:check` passes
- [x] 4.2 Run `npm run lint`, `npm run type-check:frontend`, `npm test -- src/components/BookmarkGalleryCard.test.tsx`, `cd daemon && bun test src/test/bookmark-media.test.ts src/test/page-screenshot.test.ts src/test/migrations.test.ts`, and `npm run build`, and verify all pass
- [x] 4.3 Capture desktop and narrow screenshots of a bookmark with a rendered capture, one with only an OG preview and one with neither, and verify the images are inspected before handoff
- [x] 4.4 Fix orphan cleanup to compare `cache_path` in its real `media-cache/bookmarks/<id>/<file>` form (the earlier `<id>/<file>` comparison deleted every cached file on daemon start); update the cleanup test fixture to the real format and verify the test still passes
- [x] 4.5 Fix re-capture so the old-file removal skips the newly written path when the URL-derived filename is unchanged, and verify a regression test keeps the file after a second capture
