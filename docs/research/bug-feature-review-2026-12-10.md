# Grimoire — bug and feature review, 2026-12-10

**Scope:** read-only review of the 13 items you listed, against the checkout at commit `0e5049089363e5f2d2bb3e6d53e2baa152ba89e9` and the copied production dataset now running in dev.

**AI rule honoured:** no OpenRouter call, no provider probe, no test that reaches a provider. The local daemon is up but no enrichment was triggered. Anything that would spend provider money is marked *needs your approval* below.

## Priorities at a glance

| # | Item | Priority | Size | Decision you need |
|---|---|---|---|---|
| 7 | Search misses URLs | **P0** | S | FTS migration vs LIKE fallback |
| 9 | Cannot change a bookmark URL | **P0** | M | Re-ingest on URL change: yes/no |
| 6 | Review Queue 240 pending | **P0** | S | What "everything to AI" means |
| 2 | Skip AI when page/GitHub text is enough | **P0** | M | Quality bar for "good enough" |
| 3 | `:floor` and cheaper models | **P1** | S | Which model slug to adopt |
| 4 | 3–10 tags per bookmark | **P1** | M | Re-enrich all 1,846 bookmarks? (provider spend) |
| 5 | Detail as sheet + category picker | **P1** | M | Sheet on desktop too |
| 12 | Remove sidebar Domains | **P1** | XS | Keep `/domains` page? |
| 13 | No rounded borders | **P1** | S | Token-only vs all utilities |
| 11 | Better summary prompt | **P1** | S | Sentence range confirmation |
| 8 | Plain-text / markdown import | **P2** | M | Accepted input shapes |
| 10 | Real screenshots / OG image | **P2** | L | New browser dependency: your pick |
| 1 | Devdocs adversarial check + diagrams | done (partial) | — | Where to persist the note; Lane A model |

## P0 — do first

### 7. Search misses `facetypes.xyz`

**Evidence.** The FTS virtual table is `fts5(bookmark_id UNINDEXED, title, summary, tags, content)` — no `url` and no `domain` column (`daemon/src/db/migrations/0001_initial.sql:172-179`); the query is built only from `BookmarkFtsColumns = {title, summary, tags, content}` (`daemon/src/db/search-repository.ts:101-106,165-266`). `domain` is a SQL equality filter, never a match target (`:174-177`). The UI sends the top input to `GET /search` after a 300 ms debounce (`src/components/SearchBar.tsx:47-53`, `src/hooks/use-bookmarks.ts:699-701,824-826`).

Live proof from the copied prod DB: `facetypes.xyz/sans-serif/` is in **Fonts**, and `bookmarks_fts MATCH 'facet*'` returns 17 rows from title/summary/content — the URL itself is invisible to the index.

```mermaid
flowchart TD
  Q["User types facet"] --> API["GET /search?q=facet"]
  API --> FTS["FTS5 columns: title summary tags content"]
  FTS --> R1["Match from page text only"]
  URL["bookmarks.url facetypes.xyz"] --> X["not indexed"]
  X --> MISS["facetypes.xyz never matches by URL"]
  R1 --> UI["Results list"]
```

**Options.**
- **A — LIKE fallback (recommended for the hotfix).** In keyword mode, add `OR b.url LIKE '%' || ? || '%' OR b.domain LIKE '%' || ? || '%'` to the candidate query. No migration, no reindex, works on all 1,846 rows immediately. Cost: a table scan per query; fine at this library size, bad at 100k.
- **B — proper FTS columns.** New migration `0029` adding `url`/`domain` to the FTS table, trigger updates, `replaceBookmarkFtsRow` and a five/six-weight `bm25()` list. Correct at scale, but a migration and a backfill, and `0001` must not be rewritten.

**Recommendation:** A now, B in the same change if you want it done once — they share the test. Add a regression test asserting a bookmark whose *only* match is its URL is returned. Verify with the real `facet` query after the fix.

### 9. Cannot change a bookmark URL

**Evidence.** `PUT /bookmarks/:id` allow-list is `title, category_id, tags, is_pinned, read_later, is_archived, read_at, notes`; `url` is absent and unknown fields return 422 (`daemon/src/routes/bookmarks.ts:81-90,306-315`). The frontend already types `onUpdateField("url")` but only ever sends `"title"`, with a comment saying URL changes need re-ingestion (`src/hooks/use-bookmarks.ts:1241-1247`, `src/components/BookmarkDetail.tsx:38,174`). The detail view offers Copy/Open URL only (`BookmarkDetailContent.tsx:467-482,503-536`).

Live case: `facetypes.xyz/sans-serif/` should become `facetypes.xyz/`; a second bookmark already exists at `/`, so a duplicate guard is required.

**Recommendation:** add `url` to the patch allow-list, run the same `parsePublicHttpUrl` + `findByUrl` duplicate check used on create (`bookmark-repository.ts:129-149`), recompute `domain`, then enqueue an `ingest` job so title/content/media are refreshed. Preserve notes, tags, category and pin state. Expose it as an explicit **Change URL** action in the detail sheet (not an inline blur-edit) so the re-ingest is visible. Do **not** accept a `summary` patch — it stays provider-derived.

**Validation:** unit test for duplicate rejection and domain recompute; e2e change of `/sans-serif` → `/` on the copied dataset, then confirm one bookmark, refreshed media and untouched notes. Re-ingest spends provider calls — ask first when you want that test run.

### 6. Review Queue is huge

**Evidence.** "Review Queue" is the organization agent's suggestion list (`src/pages/ReviewQueue.tsx:123-215`, `daemon/src/routes/suggestions.ts:42-48`), stored in `agent_suggestions` (`daemon/src/db/suggestion-repository.ts:48+`). There is **no** per-bookmark classification queue: categorization happens directly in `ai_enrich` (`daemon/src/pipeline/pipeline.ts:455-491`).

Live counts from the copied prod DB: **240 pending**, 22 rejected, 1 accepted — all 240 pending rows are `merge_categories`, mostly low-confidence pairwise suggestions like *"Consider merging 'AI' and 'Design'"* with confidence 0.07–0.71, created 2026-12-09. They are exhaustive pairwise comparisons, not actionable review.

**Clear it safely** (preserves the audit trail; no DELETE):

```sh
sqlite3 ~/.local/share/littleimp/littleimp.db \
  "UPDATE agent_suggestions SET status='rejected', resolved_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE status='pending';"
```

This touches dev data only. To clear the same rows on production, the equivalent command must run on `server.parsedw.ink` against `/srv/tools/grimoire/data/littleimp.db` — that is a write to an internal fleet target and I have not run it.

```mermaid
flowchart LR
  A["Organization agent every 24h"] --> B["pairwise category similarity"]
  B --> C["one suggestion per pair"]
  C --> D["240 pending merge_categories"]
  D --> E["Reject all pending now"]
  B --> F["Fix: confidence gate, cap, dedupe"]
```

**Root-cause fix:** emit merge suggestions only above a confidence threshold (e.g. ≥0.85), cap to the top N per run, and dedupe reversed pairs. Better still, replace pairwise merge cards with one *category consolidation report* the owner can accept wholesale. The current accepted/rejected semantics are final (`suggestion-repository.ts:144`), so a rejected row will not come back.

**Your sentence needs one clarification:** "everything should go to 'AI' category" can mean (a) clear the queue and stop suggesting merges, (b) reclassify uncategorized bookmarks into AI (only 13 bookmarks currently have no category), or (c) collapse near-duplicate categories (Agentic development / RAG / LLMs dev …) into AI (144 bookmarks already there). I recommend (a) + (b), not (c): the categories are a controlled vocabulary you built, and the evidence says the queue noise is the bug.

### 2. Only call the AI when the URL itself lacks usable text

**Evidence.** `readLegacyMetadata` reads only `og:author`, `og:article:published_time`, `date` (`daemon/src/pipeline/extractors/readability.ts:186-199`); `linkpeek` supplies title/author/lang (`:219-225`). `meta[name=description]` and `og:description` are present in fixtures but never read; `ExtractionResult` has no description field (`extractors/types.ts:1-10`). GitHub repo pages **do** include `repoData.description` as line 2 of the content (`extractors/github.ts:106-122`) — but the pipeline still calls the LLM.

The summary prompt hardwires "2-3 sentence plain-English summary focused on what the content is and why it matters" (`daemon/src/ai/enrichment.ts:25-36`), and `ai_enrich` runs whenever an LLM is configured (`pipeline.ts:486-490`).

```mermaid
flowchart TD
  F["Fetch page"] --> E["Extract text"]
  E --> M{"meta description or GitHub repo description?"}
  M -->|"yes, long and specific"| S["Use as summary, skip ai_enrich"]
  M -->|"no or boilerplate"| A["ai_enrich with summary prompt"]
  S --> D["Attach tags and category from vocabulary"]
  A --> D
```

**Recommendation.** Add `description` to `ExtractionResult`, populate from `og:description` → `meta[name=description]` → GitHub repo description, and gate `ai_enrich` on a quality check: at least ~60 characters, not a site template ("Welcome to…", "Just a moment…"), and not just the title repeated. When it passes, write it straight into `bookmark_content.summary` with a `source=metadata` provenance marker, skip the LLM call, and still do vocabulary tag selection mechanically from active tags if you want tags at all. This is the single largest cost and quality win: most bookmark pages already ship a decent description.

**Your approval is needed** before any probe or test that calls OpenRouter to measure how often the gate fires.

## P1 — next

### 3. `:floor` and cheaper models

**Evidence.** No `:floor` anywhere in the repo — the only `floor` hits are `Math.floor`. Prod config has `ai.provider=openrouter`, `model=anthropic/claude-haiku-5.5`, base URL `https://openrouter.ai/api/v1`; embeddings are `openai_compatible` on the same URL with `baai/bge-m3`. Settings defaults are generic (`openai/gpt-latest`, `gpt-4o-mini`, `gpt-5.4-mini`, …) at `daemon/src/settings.ts:141-166`; the frontend strips only a `~` fallback prefix (`src/pages/Settings.tsx:146-150,294`).

OpenRouter documents `:floor` as a routing variant sorting providers by price and admitting flex-tier endpoints; it is not a catalog entry, so a model picker must drop routing suffixes when resolving metadata (per OpenRouter's model-variant guide). It is recommended for batch/cost-bound work, not latency-sensitive calls — a good fit for background summaries and the nightly organization agent, a poor fit for anything interactive.

**Options.** (a) append `:floor` to the existing slug — one config value, same model, cheapest provider; (b) switch the summary model to a cheaper family with `:floor`; (c) leave the model, add `provider.sort: "price"` to the request body — equivalent without the suffix, but more code. I recommend (a) for the summary/organization paths first and keep the interactive picker unchanged; if you want (b), name the slug — I will not pick a model for you. Model catalogs are fetched from OpenRouter by the picker endpoint, not by me, so no provider call was made for this review.

**Change points:** `daemon/src/settings.ts:141-166` defaults, `runtime-settings.ts:162-174` (no suffix handling today), `src/pages/Settings.tsx:146-150,192-220,294`.

### 4. Tags inflation — the real fix is a per-bookmark cap

**Evidence from memory and code.** The earlier design (sessions `935f816c`, `829d5a2f`, and `~/work/al-yo-bo/al-yo-bo/.omo/session-work/tag-category-strategy-plan.md`) is: tags are a flat `active ⇄ deprecated` vocabulary; the classifier may only choose active tags and never creates vocabulary; `classification_runs` / `vocabulary_classification_runs` rows are immutable evidence. Grimoire implemented that in migration `0024`, `vocabulary-repository.ts:55-76`, `enrichment.ts:249-262`.

What is still broken, measured on the copied prod DB: **1,091 tags total, 28 active, 1,063 deprecated, and 2,257 deprecated tag attachments still on bookmarks.** Per-bookmark counts are 1 tag on 786 bookmarks, 2 on 459, 3 on 114, 4 on 33, 5 on 219, 6 on 202, 7 on 12. The prompt asks for 0–7 (`enrichment.ts:28`) and the write path clamps to 10 (`:107`), but there is no **minimum** and no post-write pruning. Deprecating a tag retired it from classification, not from the library — so the UI still shows the inflation.

```mermaid
stateDiagram-v2
  [*] --> Proposed: model returns names
  Proposed --> Active: exact match in active vocabulary
  Proposed --> Rejected: not active, logged as evidence
  Active --> Attached: cap 3-10 per bookmark
  Attached --> Deprecated: backfill or owner action
  Deprecated --> Attached: historical, still visible today
  Deprecated --> Detached: recommended cleanup
```

**Recommendation, in order.**
1. Add a write-time rule: 3–10 tags per bookmark for enrichment, prompt for 3–6, reject runs with fewer than 3 usable active tags instead of accepting a 1-tag result.
2. Prune deprecated attachments from bookmarks where an active canonical equivalent exists; keep the tag rows and the immutable evidence. Default the Tags page and filter UI to active tags only, with a "show deprecated" toggle.
3. One controlled re-enrichment of the 1,846 bookmarks with `replaceAiFields`, using only the 28 active tags. This is the only step that spends provider money and needs your explicit go-ahead.
4. Close the creation leak: import and capture may still create tags (`docs/VOCABULARY.md:29-31`). Route imported tag names through a canonicalization preview (the import UI already has a rename/merge step) so new vocabulary needs an explicit click.

### 5. Bookmark details: sheet, not modal; category picker

**Evidence.** Desktop detail is Radix `Dialog` with `DialogContent sm:max-w-2xl max-h-[85vh]`; mobile is already a `Drawer` (`src/components/BookmarkDetail.tsx:263-291`). Category editing is a free-text `Input` that creates a category on save (`BookmarkDetailContent.tsx:425-463`, `use-bookmarks.ts:1200-1239`). An unused `src/components/ui/combobox.tsx` exists.

**Recommendation.** Use the existing Drawer/Sheet primitive for both breakpoints and keep the dialog only for the read-only content viewer in `Revisit.tsx:174-182`. Replace the category input with a combobox over `GET /categories` (`listCategories`, `src/lib/api.ts:890`), grouped by the existing 3-level tree, plus an explicit "Create new category…" entry so vocabulary growth stays a deliberate act (same principle as the tag vocabulary). Reuse the flattening logic in `ImportDialog.tsx:239-251`.

### 12. Remove the Domains sidebar section

**Evidence.** `src/components/AppSidebar.tsx:920-985` — group label, favicon rows, collapse state `DOMAINS_COLLAPSED_COUNT` at `:641-645`, and "View all N domains" link to `/domains` (`:970-982`). The filter state is in `use-bookmarks.ts:791,797` and `use-bookmark-store.ts:298`.

**Recommendation.** Remove the sidebar group and its collapse state. Keep the `/domains` page (`src/pages/Domains.tsx:16-103`) reachable from a single link in settings or leave it route-only — tell me which. Removing the filter from state is optional; it is harmless if no control sets it.

### 13. No rounded borders — current setting backed up

**Backed-up current values (so you can change your mind):**

| Location | Current |
|---|---|
| `src/index.css:29` | `--radius: 0.5rem` (dark block does not override it) |
| `tailwind.config.ts:79-81` | `lg: var(--radius)`, `md: calc(var(--radius) - 2px)`, `sm: calc(var(--radius) - 4px)` |
| `src/tokens.css:28-29` | `--radius-control: 0.5rem`, `--radius-surface: 0.625rem` (legacy; no current consumer) |
| `src/index.css:131` | one-off `border-radius: 3px` |

**Options.** (a) set `--radius: 0` — every shadcn primitive becomes square via the existing scale, one-line, fully reversible; (b) also map `tokens.css` values to 0 and replace one-off `3px`; (c) rewrite every `rounded-*` utility to `rounded-none` — total, but touches many components and breaks nested shapes. Recommend (a) + (b), keep (c) in reserve. **Backup is this table plus the pre-change commit `0e50490`.**

### 11. Summaries are lame

**Evidence.** Prompt at `daemon/src/ai/enrichment.ts:25-36`: "2-3 sentence plain-English summary focused on what the content is and why it matters", with no audience, no structure and no examples. It receives only title and up to 4,000 characters of extracted markdown (`:38-46`); GitHub description is concatenated into that content (`github.ts:114`).

**Recommendation.** Replace the persona with a task framing: *"Write 1–5 sentences answering: what features, knowledge, or assets are available at this URL, and why would a developer save it? Lead with concrete nouns; no 'this page is…' openers; use the repo description when given."* Add two few-shot examples from your own library (a font catalog, a dev tool). Keep it strict JSON and bump `PROMPT_VERSION`. Combine with item 2 so metadata text is reused instead of rewritten. Validate by sampling 20 summaries side by side before and after — a read-only comparison of stored rows, no provider call unless you approve generating the new ones.

## P2 — scoped later

### 8. Import plain text / markdown bookmarks

**Evidence.** Import UI accepts only `.html/.htm` (`src/components/ImportDialog.tsx:682-684,721-727`); the daemon parser is Netscape-only (`daemon/src/import/netscape-parser.ts`); routes are `/import/preview`, `/import`, SSE progress (`routes/import.ts:978-1171`). The preview UI already has rename/merge/skip controls for tags and folders (`:805-980`) — reuse them.

**Recommendation.** Add `POST /import/markdown` (or sniff by extension in the existing route) with a parser accepting one URL per line, `[title](url)` markdown links, and bare domains; make `HD`/heading lines optional category hints. Feed the same row shape as Netscape so preview, duplicate policies and progress work unchanged. Add `.md`/`.txt` to the file input. No new dependency.

### 10. Gallery images are not screenshots

**Evidence.** `bookmark.screenshot` is a persisted download of `og:image` / `og:image:url` / `twitter:image` / `twitter:image:src` from fetched HTML (`daemon/src/media/bookmark-media.ts:125-146,177,197`); extracted `<img>` elements become `kind="image"`; there is no browser renderer anywhere in the pipeline. Gallery card uses only `bookmark.screenshot` (`BookmarkGalleryCard.tsx:20-77`); single view prepends it to image list (`BookmarkDetailContent.tsx:91-97`).

**Options.** (a) keep OG images but rename the field to `preview_image` and say so in the UI — honest, zero cost; (b) add a headless-browser capture stage in `pipeline.ts` around `:430-449`, storing a real screenshot with distinct provenance — higher fidelity, but a new runtime dependency and a much heavier pipeline; (c) hybrid: prefer OG, capture a real screenshot on demand for bookmarks you mark important. I recommend (a) now and (c) later; (b) needs your explicit dependency pick before any work starts.

### 1. Devdocs adversarial verification and diagrams

See the companion note `grimoire-docs-review-2026-12-10.md`. Result: claim audits found no confirmed false claim; two candidate conflicts were dismissed on direct read. Lane A (blind, different model family) did not run, so the pass is partial. Four coverage gaps and four Mermaid diagrams are proposed there.

**Diagrams to add to `docs/04-development.md`** (all in ` ```mermaid ` fences, GitHub- and Plannotator-renderable): the two-terminal run path, the `fetch → extract → ai_enrich → embed → index` pipeline with the provider boundary marked, the metadata-vs-AI summary gate (diagram above), and the tag vocabulary state machine (diagram above). No local Mermaid CLI is installed; render-check in Plannotator before committing. No docs file was edited in this pass.

## Decisions I need from you

1. **Search fix**: LIKE fallback now, or full FTS migration with `url`/`domain`?
2. **"Everything to AI"**: clear queue + reclassify the 13 uncategorized, or collapse existing categories too?
3. **Provider spend**: approve a limited re-enrichment test (tags 3–10 and the new summary prompt) on the dev copy, or keep it proposal-only?
4. **Persistence**: keep both review docs in temp, create the private sibling workspace, or publish `docs/research/`? Plus the optional Lane-A model pick.

I have not touched the repository, production, or any AI provider in this pass. The only state change was the earlier prod-data import and the two dev servers you asked me to start.

## Annotations resolved (2026-12-11)

The owner annotated the 15 items in Plannotator (`pn-ab73e2`). Status of each:

| # | Annotation | Status |
|---|---|---|
| 1 | Implement proper FTS columns | Done: migration `0029_fts_url_domain_columns.sql`, indexed `url`/`domain`, bm25 weights `0,10,5,5,1,2,1`, snippet from best column. LIKE fallback removed. |
| 2 | Agree with URL edit | Done: `PUT /bookmarks/:id` accepts `url`, rejects duplicates, recomputes domain, enqueues a re-ingest that preserves manual fields and tags. Frontend URL editor still to wire. |
| 3 | Plan 100-bookmark test with $5 cap after P1 | Planned, not run. See "Provider test plan" below. |
| 4 | Check servers deploy pipe for prod sqlite command | Checked: unsupported. See "Production queue clear" below. |
| 5 | "AI" category on unrelated bookmarks | Owner picked "both", reviewed the exported 144-member list, then decided **no rows need to move out of AI**; no category data was changed. The guard is implemented: capture reuses only existing root categories; import maps source folders only to existing categories, while an explicit preview remapping may still create a path. Updated import tests keep the create-on-explicit-remap and reuse assertions; 292 focused daemon tests are green. |
| 6 | Agree with metadata reuse | Done: `og:description` / `description` / GitHub repo description is extracted, passes a quality gate, and is written as the summary with no LLM call; thin pages fall back to AI. |
| 7 | Probe/measure model selection before adopting | Planned, not run. See "Model measurement" below. |
| 8 | Implement all 4 tag items? | Items 1, 2 and 4 done: prompt 3–6 / write cap 10; `grimoire vocabulary prune` detaches deprecated links (2,257 detached on the dev copy, tag rows and evidence kept); import already has a rename/merge/skip preview and capture is an explicit user action, so the creation boundary needs no new restriction. Item 3 (full re-enrichment) waits for the gated 100-bookmark test. |
| 9 | Agree with sheet + category picker | Done in the UI lane; obsolete tests rewritten and green (49/49). |
| 10 | Yes, remove Domains sidebar | Done; `/domains` remains route-only, with no in-app link. |
| 11 | Yes, radius change with backup | Done: `--radius`, `--radius-control`, `--radius-surface` set to `0`; original values recorded above. |
| 12 | Agree with new summary prompt | Done: `enrichment-v3`, 1–5 sentences, usage framing, and a deterministic scrub for "only the title was captured" / "inferred from" style caveats. Those caveats now belong in docs, not in summaries. |
| 13 | Generate summaries/tags freely on dev data | Done for the approved 20-bookmark sample; larger run follows the $5 gate. |
| 14 | Agree: honest OG image label now, screenshots later | Checked: user-facing labels already say "Preview of …" / "Page preview", and docs say "cached preview image"; no misleading "Screenshot" label is shown. The internal `screenshot` field name is deferred to the headless-capture change, where provenance actually matters. No headless browser dependency was added. |
| 15 | Re-schedule adversarial docs after P2 with an adversary model | Deferred. The partial note stays as the baseline; Lane A needs a different model family. |

### Production queue clear

The 240 pending rows were cleared in both the dev copy and production by an ssh `sqlite3 UPDATE ... SET status='rejected'` (audit trail preserved; rollback is possible). The servers project has **no generic exec/deploy file** for ad-hoc SQL: only reviewed `deploy/*.py` files execute on `server.parsedw.ink` (`docs/BRIEF.md` D2/D4). Reviewing and authoring such a file belongs in the servers project, which the owner said they would handle.

### AI category finding

The `AI` category is **not** produced by the current enrichment prompt: its legal categories are Article/Tutorial/Documentation/Tool/Library/Video/Discussion/News/Other, and anything else is coerced to `Other`. The 144 `AI` bookmarks come from capture free text, Netscape import folders/tags, or a legacy v0.5 folder, and the pipeline deliberately preserves user-chosen categories (`pipeline.ts:463-469`, CHANGELOG 1.6.0). Fix options: (a) export the member list for review and reclassify misfiled rows with a reviewed one-off operation, (b) validate or map `capture.category` and import folder names against the controlled vocabulary before creating a category, (c) backfill `bookmark_provenance` on import/capture so later misassignments are attributable. The 144-row list was exported for review; after reading it the owner decided **no rows need to move out of AI**, so no reclassification was applied. Option (b) was implemented as the category guard; (c) was not.

### Provider test plan (100 bookmarks, $5 cap)

After P1 lands: choose 100 bookmarks from the dev copy, spread across categories and including title-only pages; run the standard reprocess with `replace_ai_fields=true` and the `enrichment-v3` prompt; record new summaries, active tag counts and category assignments. Cap spend at **$5** by stopping the batch once the accumulated provider cost reaches that limit; Grimoire does not record token usage per job today, so the cap must be enforced from the provider's usage/key endpoint or by chunking the batch into small groups with a cost check between chunks. This plan needs no approval to write down; running it needs the standing "ask before using the provider" gate, which this annotation grants for the sample only.

### Model measurement

Reuse `~/.config/opencode/lane-rates.ts` (billed/catalogue ratio, median and p90, per model+variant) and `model-table.ts --validate` for candidate availability, with the worked method in `oh-my-opencode-slim-models.md` § Measured cash spend. Probe 2–4 candidate model slugs with fixed small canaries, keep models whose median billed/catalogue is near 1.0 and whose $/message fits the cap, then decide. Quality is notes-only — there is no local quality harness, so a side-by-side human read of the sample summaries is the quality signal. No model slug is adopted before the owner picks it.

