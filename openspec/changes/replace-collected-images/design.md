# Design

## Context

`cacheBookmarkMedia` currently stores favicon, one OG `screenshot` and up to `maxImagesPerBookmark` extracted `<img>` candidates as `kind='image'`. `BookmarkDetailContent` prepends `media.screenshot` to `media.images`; `BookmarkGalleryCard` uses `bookmark.screenshot` and shows a favicon tile when it is absent. The new `page-screenshot` rows from `add-bookmark-screenshot-capture` are stored in `bookmark_media` but are not returned by `listBookmarkMedia` or exposed in the API. The owner picked display-and-storage replacement, the existing `public/placeholder.svg`, and a distinct `page_screenshot` field.

## Goals / Non-Goals

**Goals:**
- One predictable primary image in gallery and detail: rendered capture → OG preview → placeholder.
- Remove collected image rows and files; stop creating new ones.
- Preserve OG provenance and keep the rendered capture distinct in the API.

**Non-Goals:**
- No automatic screenshot capture on add or reprocess; capture stays on demand.
- No redesign of the gallery layout or detail sheet.
- No deletion of favicon, OG preview or rendered-capture media.

## Decisions

- **Migration 0031 removes image rows and adds the URL column.** `ALTER TABLE bookmarks ADD COLUMN page_screenshot_url TEXT` and `DELETE FROM bookmark_media WHERE kind='image'` run in one forward-only migration. Rejected: a runtime cleanup without a migration (would leave stale rows in backups); rewriting 0014 (forbidden).
- **File cleanup extends the existing orphan sweep.** `cleanupOrphanBookmarkMedia` already runs at daemon open. Add a per-bookmark pass that removes files under `media-cache/bookmarks/<id>` not referenced by any `bookmark_media.cache_path`. Rejected: deleting files inside SQL (impossible) or a separate one-off script (easy to forget). The cleanup must not remove files referenced by favicon, OG or page-screenshot rows.
- **Pipeline stops caching images.** Filter `cacheBookmarkMedia` candidates to favicon and screenshot only. The extractor may still report image candidates; they are simply not persisted. Rejected: removing images from the extractor (would change extraction output and tests without need).
- **Distinct API fields.** Add `page_screenshot_url` to the Bookmark schema and `page_screenshot` to `BookmarkMediaSet`; keep `images` as an empty array for compatibility. `listBookmarkMedia` maps `kind='page-screenshot'` into the new field. Rejected: reusing `screenshot` (destroys provenance and contradicts the capture change).
- **One frontend resolver.** Add a helper in `src/lib/media-url.ts` that takes bookmark/media values and returns `{ url, kind }` for the selected image. Both gallery and detail use it, so fallback order cannot drift. The default URL is `import.meta.env.BASE_URL + "placeholder.svg"`.
- **Alt text follows provenance.** Rendered capture: "Rendered capture of <title>"; OG preview keeps "Preview of <title>"; placeholder has empty alt. On load error, the existing per-component behavior hides that image and shows the placeholder.

## Risks / Trade-offs

- [Migration deletes collected image rows and files] → This is irreversible for those cached images; call it out in release notes and require the owner's explicit go-ahead before applying. Bookmark rows and other media are untouched.
- [Older clients expecting populated `images`] → Keep the field and return an empty array; no schema removal.
- [Gallery list responses need the capture URL] → Add `page_screenshot_url` to the bookmark DTO rather than fetching detail media per card.
- [Orphan cleanup could delete a live file] → Only remove files whose relative path is not present in `bookmark_media.cache_path`; test with all three media kinds present.
- [Placeholder path differs under a base URL] → Use `import.meta.env.BASE_URL` rather than a hard-coded root path.

## Migration Plan

Forward-only migration `0031_replace_collected_images.sql`; no data backfill other than the delete. Existing rendered captures get their `page_screenshot_url` populated by the capture helper on the next capture; older rows can be backfilled in the migration from `bookmark_media` with a SQL update. Rollback must restore from backup because the deleted image files are not retained.

## Open Questions

None. The owner picked replacement scope, placeholder asset and API exposure.
