# Design

## Context

See `proposal.md` — Why. The current state that shapes the approach:

- Three tag write paths exist. `ai/enrichment.ts` matches tags with `INSERT ... ON CONFLICT ... RETURNING` and creates any name the model returns. `BookmarkRepository.addTag`/`setTags` also create tags and are used by bookmark edits, capture, import, demo data and the extraction stage. `TagRepository.upsert` is the tags API path.
- Enrichment already performs one LLM call per bookmark and writes tags in the same transaction as the summary, category and status advance.
- SQLite migrations are additive files under `daemon/src/db/migrations/`, applied once and tracked in `schema_migrations`. The current last file is `0023_access.sql` on the access branch; this branch's last file is `0022_tag_description.sql`, so the new file is `0024_tag_vocabulary.sql` to stay ordered after both streams merge.
- The API contract is source-of-truth TypeScript in `daemon/src/api/contract.ts`; `docs/api-contract.json` and `docs/openapi.json` are generated from it and checked for drift by `npm run docs:api:check`.
- The CLI opens the SQLite database directly with `getDatabase()`/`closeDatabase()` for local maintenance commands.
- The trial library this fork targets has 1,091 tags: 27 were created before the first enrichment pass, 1,064 were created by enrichment.

## Goals / Non-Goals

**Goals:**

- One enforcement point for automatic tag selection: active-only, no creation, evidence recorded.
- A tag status that is additive to the existing schema, the API contract and the UI.
- A backfill that can be dry-run and counted against a real database copy before it writes.
- Independent of the access stream: no dependency on the auth branch, and no shared file change beyond the generated API docs.

**Non-Goals:**

- No tag merging or renaming of existing duplicate tags. Deprecation retires a tag from classification; it does not rewrite bookmark associations.
- No automatic promotion of frequently used tags into the active vocabulary. Only explicit user action changes status.
- No vocabulary editor beyond the existing Tags page.
- No background reclassification of already-enriched bookmarks. Existing bookmarks keep their current tags; only future enrichment runs are restricted.
- No session/auth work; this branch assumes the current open daemon.

## Decisions

### Decision: `tags.status` with default `active`, no deletion

`ALTER TABLE tags ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deprecated'))`, plus an index on `status`. Deprecation is reversible and preserves every bookmark association; deletion remains the existing separate, destructive action.

Alternative considered: hard-delete stray tags during backfill. Rejected — it destroys history and the tag-to-bookmark associations the owner may still browse.

### Decision: classification enforcement at persistence, not only in the prompt

Enrichment fetches the active tag names before the LLM call, offers them in the prompt, then writes inside a transaction that re-checks the active set. Returned names that do not match an active tag at write time are dropped and recorded as rejected. This makes the prompt a convenience, not the enforcement: a model that ignores the instruction cannot create vocabulary or attach a deprecated tag.

Alternative considered: prompt-only restriction. Rejected — the measured failure is exactly a model inventing names, so the write path must enforce the rule.

### Decision: one evidence row per enrichment tag selection

`vocabulary_classification_runs` columns: `id`, `bookmark_id` (FK to `bookmarks`, `ON DELETE CASCADE`), `model`, `prompt_version`, `candidates` (JSON array of active names offered), `selected_tags` (JSON array applied), `rejected_tags` (JSON array dropped), `confidence`, `created_at`. The repository only inserts. A `BEFORE UPDATE` trigger raises `ABORT`, so even ad-hoc SQL cannot rewrite history. The row is deleted only with its bookmark, which is the existing explicit destruction path.

Alternatives considered: a `bookmark_tags.run_id` provenance column (al-yo-bo's model). Rejected for this change: it changes the bookmark association table and every writer, while the JSON evidence row already answers what was offered, chosen and rejected. It can be added later without invalidating these rows.

### Decision: automatic paths share a vocabulary repository; explicit paths keep creating

A new `VocabularyRepository` owns `listActive()`, `selectActive(names)` and `insertRun()`. Enrichment and the extraction stage use `selectActive` and drop unknown names. Explicit actions (manual tag creation/edit, bookmark edits, capture, import, legacy migration) continue to use their existing creation code — the new tag starts `active`, which is the intended "user creates vocabulary" behavior.

### Decision: backfill is a CLI command over the local database

`grimoire vocabulary backfill --keep <file> [--dry-run] [--yes] [--json]`:

- The keep file has one tag name per line; blank lines and `#` comments are ignored; names are lowercased and trimmed.
- Dry run prints total, kept, deprecated, unchanged and missing counts, plus the missing names; it never writes.
- A writing run requires `--yes`; `--dry-run` and `--yes` together are rejected.
- Inside one transaction, kept names become `active` and every other tag becomes `deprecated`. Only rows whose status changes are updated. The command is idempotent.
- Missing keep names are reported and do not fail the run.

Alternative considered: a migration that deprecates everything. Rejected — the keep list is library data, not schema, and the command must be dry-runnable on a copy first.

### Decision: status in the existing tag API and Tags page

`TagRecord` and `TagWithCount` gain `status` as a required enum; `PUT /tags/:id` accepts an optional `status`. The Tags page shows a muted `deprecated` badge and a toggle action. No new route is introduced; the browser taxonomy and aggregate tag payloads inherit the field.

## Risks / Trade-offs

- [Until the backfill runs, all 1,091 existing tags are active, so enrichment can still choose any of them] → The runbook runs the dry run and backfill on the data copy before cutover; the command and its counts are part of the release verification.
- [The active vocabulary grows the prompt] → The vocabulary is intentionally small (27 on the target library); the command's keep list is the guard. An oversized active set is a visible user choice, not an automatic drift.
- [A tag deprecated between the LLM call and the write is dropped] → This is correct behavior; the run records it as rejected.
- [Evidence JSON grows with large candidate sets] → Only one row per enrichment run; SQLite handles this scale, and evidence is local-only.
- [Status is added to every tag payload, including browser taxonomy] → Additive field; clients that ignore it keep working. Contract drift is caught by `npm run docs:api:check`.

## Migration Plan

1. Apply migration `0024_tag_vocabulary.sql` on daemon start (additive; existing rows become `active`).
2. Deploy the daemon and frontend together.
3. On a copy of the library database, run `grimoire vocabulary backfill --keep <file> --dry-run` and check the counts against the expected 27 retained tags.
4. Run the backfill with `--yes` as part of the fleet cutover, before enabling enrichment on the new deployment.
5. Rollback: set statuses back to `active` with a single `UPDATE tags SET status = 'active'`; the evidence table and the column can stay (additive).

## Open Questions

None. The backfill keep list is library data supplied at run time; it does not change the spec or the task breakdown.
