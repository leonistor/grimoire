# Vocabulary

Grimoire tags are a controlled vocabulary, not free-form keywords. AI
enrichment may only choose tags that already exist and are **active**; it never
adds new ones. Explicit user actions still create tags, so the vocabulary grows
only when you decide it should.

This guide covers the tag lifecycle, the evidence Grimoire keeps for each
enrichment decision, and the one-off backfill that retires tags created before
this model existed.

## Tag statuses

Every tag has a status:

| Status | Meaning |
| --- | --- |
| `active` | Eligible for classification. Enrichment may choose this tag. |
| `deprecated` | Retired from classification. The tag row and its classification evidence remain; its bookmark links can be removed with `vocabulary prune`, but enrichment will never choose it. |

New tags start `active`, whether they are created from the Tags page, the API,
a bookmark edit, a capture request, an import or a legacy migration.

Changing status never deletes a tag. A separate `vocabulary prune` command
removes the bookmark links of deprecated tags; until you run it, the links stay.
To change a status in the app, open **Tags** and use the eye button on a tag row. Through
the API:

```sh
curl -X PUT http://127.0.0.1:3210/tags/<tag-id> \
  -H 'Content-Type: application/json' \
  -d '{"status": "deprecated"}'
```

Use `{"status": "active"}` to reactivate. Tag responses include `status`, so
clients can hide or mute deprecated tags. Deleting a tag remains a separate,
destructive action that detaches it everywhere.

## Vocabulary classification

The enrichment stage still produces the summary, category and tags in one LLM
call. The tag-selection act is **vocabulary classification**:

1. Grimoire reads the current active vocabulary and offers those names to the
   model in the prompt.
2. The model returns a subset of that list.
3. Grimoire re-checks the list inside the write transaction and attaches only
   names that are active at that moment. Anything else is dropped.

A tag deprecated after the model call is therefore dropped and recorded as
rejected. The prompt is a convenience; the write path is the enforcement.

Automatic paths follow the same rule: HTML extraction, GitHub issue labels and
GitHub repository topics may attach only existing active tags. They never
create vocabulary. Manual and import paths are explicit user actions and may
create tags; those tags start active.

## Evidence

Every enrichment that selects tags appends one row to
`vocabulary_classification_runs`:

| Column | Contents |
| --- | --- |
| `id` | Run identifier |
| `bookmark_id` | Bookmark the decision applies to |
| `model` | LLM model identifier |
| `prompt_version` | Tag-selection prompt version |
| `candidates` | JSON array of active tag names offered to the model |
| `selected_tags` | JSON array of names actually attached |
| `rejected_tags` | JSON array of names returned but not active at write time |
| `confidence` | Enrichment confidence, when reported |
| `created_at` | Timestamp |

Rows are immutable: a database trigger rejects updates, and the application
has no update or delete path. Re-running enrichment appends a new row instead
of overwriting the old one. The rows disappear only when their bookmark is
deleted.

Inspect recent decisions with:

```sh
sqlite3 ~/.local/share/littleimp/littleimp.db \
  "SELECT created_at, bookmark_id, selected_tags, rejected_tags
   FROM vocabulary_classification_runs ORDER BY created_at DESC LIMIT 20;"
```

## Backfill

Libraries enriched before this change contain tags the classifier invented.
The backfill keeps a named list active and deprecates every other tag. It does
not delete tags, bookmark associations or search data.

The keep file has one tag name per line. Blank lines and `#` comments are
ignored, and names are matched case-insensitively.

```text
# Curated vocabulary
article
tutorial
course
video
book
paper
docs
repo
tool
library
inspiration
typescript
javascript
python
rust
go
zig
react
astro
css
sql
node
bun
docker
linux
ai
llm
mcp
```

Run a dry run first. It prints counted output and writes nothing:

```sh
grimoire vocabulary backfill --keep active-tags.txt --dry-run
```

```text
Vocabulary backfill dry run
Tags total: 1091
Active (kept): 28
Deprecated: 1063
Would change: 1063
Unchanged: 28
No rows were written. Re-run with --yes to apply.
```

Apply it with `--yes`:

```sh
grimoire vocabulary backfill --keep active-tags.txt --yes
```

Both modes accept `--json` for scripted use. The command requires `--keep`,
requires either `--dry-run` or `--yes`, rejects combining the two, and reports
keep names that match no tag as `missing` without failing the run. Re-running
with the same file is safe: the second run reports `changed: 0`.

In a container, run the command inside the container against the mounted data
directory, for example:

```sh
docker compose exec <service> grimoire vocabulary backfill --keep /data/active-tags.txt --dry-run
```

## Pruning deprecated links

After the backfill, deprecated tags can still be attached to thousands of
bookmarks. The prune command removes those links from bookmarks; it does not
delete tag rows and does not touch immutable classification runs. Active tag
links are never removed. Run a dry run first:

```sh
grimoire vocabulary prune --dry-run
grimoire vocabulary prune --yes      # applies, requires explicit confirmation
```

Both modes accept `--json`. The command requires exactly one of `--dry-run`
or `--yes`.

## Ordering a library cutover

1. Apply the new image/migration with the daemon stopped or idle. Existing tags
   become `active` by default, so enrichment would immediately see all of them.
2. Run the backfill dry run on a copy of the database and check the counts.
3. Run the backfill with `--yes` before enabling enrichment on the new
   deployment.
4. Run `vocabulary prune --dry-run`, then `--yes`, to drop deprecated links from
   bookmarks while keeping the tag rows and their evidence.
5. Verify the active set from the Tags page or `GET /tags`.

## Limits

- There is no automatic promotion of frequently used tags: only an explicit
  status change grows the vocabulary.
- Deprecated tags remain visible in tag lists and search; they are retired from
  classification, not from the library. Pruning removes their bookmark links,
  not the tag rows.
- Backfill does not merge or rename near-duplicate tags. Rename manually when a
  deprecated tag should become the active one.
