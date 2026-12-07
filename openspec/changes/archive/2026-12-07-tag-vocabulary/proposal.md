# Proposal

## Why

AI enrichment invents 3–7 tags per bookmark and inserts each one, so a curated vocabulary of 27 tags grew to 1,091 on the owner's library in one import pass. The excess tags are near-duplicates and single-use labels, which makes tag browsing and tag filtering useless. The fork exists to keep a small, intentional tag vocabulary, so tag selection has to become a classification against that vocabulary instead of free-form generation.

## What Changes

- Add `tags.status` with the values `active` and `deprecated`. Existing tags keep a status; the API returns it and the tags API can change it.
- Restrict enrichment tag selection to the active vocabulary: the prompt receives the active tag names, and the persistence path accepts only names that are active at write time. Automatic tag writes no longer create vocabulary.
- Record every enrichment tag selection as one immutable `vocabulary_classification_runs` row: bookmark, model, prompt version, active candidates, selected tags, rejected tags, confidence and timestamp. Rows are append-only; a database trigger rejects updates.
- Keep explicit tag creation as an active-vocabulary action: manual creation through the tags API, bookmark edits, capture, import and migration still create tags, and those tags start `active`.
- Add `grimoire vocabulary backfill --keep <file> [--dry-run] [--yes] [--json]` to retire stray tags: tags named in the keep file become `active`, every other tag becomes `deprecated`. The dry run prints counted output without writing.
- Show tag status in the Tags UI and let the owner deprecate or reactivate a tag.
- Document the model, the canonical terminology and the backfill in `docs/VOCABULARY.md`.

## Capabilities

### New Capabilities

- `tag-vocabulary`: the active/deprecated tag lifecycle, active-only vocabulary classification, immutable classification evidence, and the backfill that retires existing stray tags.

### Modified Capabilities

- None. The project has no synced specs yet; this change introduces the first capability.

## Impact

- Daemon: `daemon/src/ai/enrichment.ts` (prompt, selection, persistence), a new vocabulary repository, `daemon/src/db/tag-repository.ts`, `daemon/src/db/bookmark-repository.ts`, `daemon/src/routes/tags.ts`, `daemon/src/pipeline/pipeline.ts`, `daemon/src/cli.ts`, and one additive migration (`0024_tag_vocabulary.sql`).
- API: `TagRecord` and `TagWithCount` gain `status`; `PUT /tags/:id` accepts `status`. `docs/api-contract.json` and `docs/openapi.json` are regenerated with `npm run docs:api`.
- Frontend: tag types, the Tags page status display and toggle, and the related tests.
- Docs: new `docs/VOCABULARY.md`; the tag section of the user guide points at the vocabulary model.
- No dependency changes. No route removals, no data deletion: deprecated tags stay attached to their bookmarks.
