# Proposal

## Why

Collected page `<img>` rows produce inconsistent gallery tiles and detail images, while the more useful rendered page capture is not exposed to the UI. The owner chose a single predictable image: the rendered screenshot, then the OG preview, then a built-in placeholder.

## What Changes

- Stop caching new `kind='image'` media rows and delete existing ones with a forward-only migration; a cleanup pass removes their cache files. The `images` field remains in the API for compatibility but is always empty.
- Expose the rendered capture as a distinct `page_screenshot_url` on bookmarks and `page_screenshot` in `BookmarkMediaSet`; the OG `screenshot` field keeps its provenance.
- Gallery and bookmark detail show one primary image resolved as rendered capture → OG preview → `public/placeholder.svg`. Extracted images are no longer displayed.
- Screenshot capture stays on demand; this change does not start capturing automatically when a bookmark is added.

## Capabilities

### New Capabilities
- `bookmark-primary-image`: the resolved primary image shown for a bookmark, its fallback order and its provenance.

### Modified Capabilities
- None.

## Impact

- `daemon/src/db/migrations/0031_*.sql`, media repository, pipeline media caching, bookmark DTO and contract.
- Generated API docs via `npm run docs:api`.
- `src/lib/api.ts`, `src/lib/media-url.ts`, `src/hooks/use-bookmarks.ts`, `BookmarkGalleryCard.tsx`, `BookmarkDetailContent.tsx` and their tests.
- Destructive to cached extracted images; no user data rows for bookmarks, favicons, OG previews or rendered captures are removed.
