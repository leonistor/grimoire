# Tasks

## 1. Schema and vocabulary core

- [x] 1.1 Add `daemon/src/db/migrations/0024_tag_vocabulary.sql` with `tags.status`, its index, `vocabulary_classification_runs` and the update-blocking trigger; verify it applies on a fresh database and that the migration tests pass
- [x] 1.2 Add `TagRow.status` and extend `TagRepository` list/find/update to read and change status; verify the tag repository tests cover the default, deprecation and reactivation
- [x] 1.3 Add `VocabularyRepository` with `listActive()`, `selectActive(names)` and `insertRun(evidence)`; verify unit tests show active-only selection, the rejected list and one appended run per call

## 2. Enrichment and automatic tag paths

- [x] 2.1 Rework the enrichment prompt and persistence to offer the active vocabulary, attach only active matches and append one evidence row per run; verify tests cover invented and deprecated names being dropped, active names being attached, and re-runs appending rather than overwriting
- [x] 2.2 Restrict the extraction-derived tag path to existing active tags; verify a pipeline test shows an unknown extracted tag creating no tag row
- [x] 2.3 Confirm explicit paths still create active tags (tags API, bookmark edit, capture, import, migration); verify the existing route and import tests pass with `status: "active"` on created tags

## 3. API contract and frontend

- [x] 3.1 Add `status` to `TagRecord` and `TagWithCount`, accept it in `TagUpdateRequest`, validate it in `PUT /tags/:id`, and regenerate the API docs; verify the tags route tests and `npm run docs:api:check` pass
- [x] 3.2 Add the status type and calls to `src/lib/api.ts`, show active/deprecated in the Tags page with a toggle, and cover it in `src/pages/Tags.test.tsx`; verify the focused frontend tests pass

## 4. Backfill and documentation

- [x] 4.1 Add `grimoire vocabulary backfill --keep <file> [--dry-run] [--yes] [--json]` with keep-file parsing, counted dry run, missing-name reporting and idempotent writes; verify CLI tests cover dry run, kept/deprecated counts and a repeated run
- [x] 4.2 Write `docs/VOCABULARY.md` (statuses, classification, evidence, backfill steps) and point the tag section of the user guide at it; verify the commands and terminology match the implementation
- [x] 4.3 Run `npm run check` and `openspec validate tag-vocabulary --strict`, then mark every completed task; verify both commands exit 0

## Workflow follow-up

- Run the counted dry run and the writing backfill on a copy of the library database during the fleet cutover, before enrichment is enabled on the new deployment.
- Commit on `feat/vocabulary` only when the owner asks; no push and no merge to `main`.
