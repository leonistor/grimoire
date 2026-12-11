# Docs review — Grimoire devdocs — 2026-12-10

## Status

Partial adversarial verification, read-only. No repository file was changed. No AI provider was contacted: no OpenRouter call, no probe, no test that reaches a provider.

**Lane A (blind Q&A by a different model family) did not run.** This host cannot select a different model family without the owner choosing one, and the method forbids treating a same-family blind lane as a measurement. What ran: the author's answer set, two disjoint claim-audit lanes (B: entry docs, C: contracts), direct confirmation reads, and the inverse residue grep. Anything resting on a single lane is marked `UNVERIFIED` or `candidate` below.

## The brief

> verify devdocs using the adversarial method (see my opencode config cookbook), add mermaid diagrams

## The method, as run

1. Froze the tree read-only: branch state at commit `0e5049089363e5f2d2bb3e6d53e2baa152ba89e9`, clean working tree.
2. Defined inputs before the lanes: **entry set** = `README.md` → `docs/README.md` → `docs/01-intro.md` → `docs/02-quick-start.md` → `docs/03-using-grimoire.md` → `docs/04-development.md` → `CONTRIBUTING.md`; **contract set** = `API.md`, `docs/api-contract.json`, `docs/openapi.json`, `docs/VOCABULARY.md`, `docs/07-authentication.md`, `docs/docker-deployment.md`, `SECURITY.md`. **Lane-A deny list** = `src/`, `daemon/`, `openspec/`, `scripts/`, `release/`, `local/`, and all contract files.
3. Author wrote the question answers below before reading any lane output; they were held aside.
4. Lane B audited entry docs; lane C audited contracts, in parallel, disjoint scopes. Neither edited files, ran tests, or made network calls.
5. Every candidate finding was re-read directly by the owner agent before being called confirmed.
6. Inverse residue grep run on the retired primary-name term `littleimp` across docs.

## Measured baseline

| Command | Result |
|---|---|
| `git rev-parse HEAD` | `0e5049089363e5f2d2bb3e6d53e2baa152ba89e9` (clean tree) |
| `npm run docs:links:check` | `docs-links: 21 documents, all relative links resolve` |
| `npm run docs:api:check` | `API documentation is up to date` (29 informational status warnings) |
| Local daemon `/health` during this session | `{"status":"ok","version":"1.6.0","queueSize":0}` |
| Local Vite dev server | `http://127.0.0.1:8080/` → 200 |

## What the instrument showed

Both audit lanes returned a clean contract surface: 13 C-lane claims and the entry-doc claims about data paths, ports, auth defaults, providers and search modes were `TRUE` against code that was actually read. Lane B produced two *candidate* conflicts and lane C one wording nuance; direct reads resolved all three as non-defects or owner-interpretation cases. There is no confirmed `FALSE` claim in this pass.

The real gap is one a claim audit cannot see: `docs/04-development.md` answers "how do I run this?" but says nothing about the AI-provider boundary, the imported production dataset, or the pipeline stages a contributor will touch. That is a coverage gap, visible only to the blind lane and the person reading as a newcomer — and the blind lane did not run.

## What was found

### FALSE table

| Quote | Reality | Verdict |
|---|---|---|
| — | No confirmed false claim. | — |

### STALE / candidate (resolved by direct read)

| Quote | Location | Lanes said | Direct read | Final verdict |
|---|---|---|---|---|
| Release badge `1.6.0` vs "Current published release: `1.5.0`" | `README.md:10`, `AGENTS.md:10`, `docs/faq.md:7` | STALE (B) | Badge alt text is literally **"Release target"**; `README.md:192` still says 1.5.0 is the published Homebrew release, and `package.json:4` is `1.6.0`. | **Not false.** Confusing at a glance; add one clarifying sentence, not a correction. |
| `/add` `note` limit "10,000 characters" vs contract `maxLength: 100000` | `docs/03-using-grimoire.md:206`, `daemon/src/api/contract.ts:391` | STALE/FALSE (B) | The doc row is about the **URL query parameter** consumed by the frontend Add dialog; the contract field is the REST body. `daemon/src/routes/capture.ts:38` is 100,000 for capture notes and `:41` is 10,000 for `selected_text`. | **Not confirmed.** Two different surfaces; the lane conflated them. No edit. |
| `POST /import` wording "Import accepted" with status `200` | `API.md:1628` | nuance (C) | Code returns 200 with async background work (`routes/import.ts:1074-1084`); no `202` promised. | **TRUE**, wording could say "accepted (200, background)". Cosmetic. |

### Vocab / inverse residue

`littleimp` is not a retired term in this project: it is the documented compatibility alias. Residue grep across entry docs found only correct alias statements (`README.md:21-22,160,281-282`; `docs/05-install-without-docker.md:12`; `docs/03-using-grimoire.md:228`; `docs/faq.md:64`). No canonical→retired vocabulary table is published in `docs/`, so a formal inverse-completeness check has no term list to enforce. `N/A`.

### Gaps (not claims — a claim audit cannot find these)

| Gap | Evidence | Consequence |
|---|---|---|
| `docs/04-development.md` has no diagrams of the run path or pipeline | `docs/04-development.md:1-170`, no `mermaid` fence anywhere in `docs/` | A newcomer cannot see the daemon/UI relationship or where an AI call happens; the two-terminal instructions at `:23-37` are the only orientation. |
| No documented rule that tests/probes must ask before calling the configured provider | `docs/04-development.md:41-52` lists `npm run test` / `test:daemon` / `test:e2e` with no provider boundary | A contributor can trigger billable provider calls while "just running the suite". This is the owner's standing rule and belongs in devdocs. |
| No docs for the production-data dev dataset now in place | `docs/04-development.md:10-39` assumes a fresh checkout | The local data dir is now a copy of prod (1,846 bookmarks) and `~/.config/littleimp/config.json` holds the prod key; migrating 0025–0028 happened on first local start. Undocumented state trap. |
| Docs describe "screenshot" without saying it is an OG image | `docs/03-using-grimoire.md:31`, `README.md:288` | Reader assumes a real page screenshot; code stores `og:image`/`twitter:image` only (`daemon/src/media/bookmark-media.ts:125-146`). Confirmed by direct read. |

### Docstrings

Not run. Lane D is only triggered by a rename/restructure commit; none was the input to this pass.

### Held up

- **Lane A**: requires a different model family, unavailable without the owner selecting a model. The whole blind-comprehension half of the instrument is missing; this pass is a claim audit, not a full adversarial review.
- **Backup numeric caps, import normalization examples, Homebrew data path**: single-lane marks only; not directly read here. `UNVERIFIED`, carried as candidates only.

## Author's answers to the question set (written before lane output)

1. Run locally: `npm run daemon:dev`, wait for `http://127.0.0.1:3210/health`, then `npm run dev`; UI at `http://127.0.0.1:8080`. — `docs/04-development.md:23-37`
2. Prerequisites: Node 20+ with npm, Bun 1.x; clone, `npm install`, `cd daemon && bun install`. — `docs/04-development.md:7-19`
3. `npm run check`: release metadata check, lint, type-check, unit + daemon tests, docs links, task board, production audit, API docs drift, build. — `docs/04-development.md:142-145`; `package.json:22-23`
4. Native data: `~/.local/share/littleimp/` with `littleimp.db`, `.env`, `dist/`, `backups/`, `restore-rollbacks/`, `logs/`; settings and provider keys at `~/.config/littleimp/config.json`. — `README.md:219-230,274-276`
5. `npm run test:homebrew:published` checks the public tap/formula path including an online audit, on a disposable host with no existing install or data. — `docs/04-development.md:68-72`
6. A public host needs `AUTH_REQUIRED=true`, exact `PUBLIC_ORIGIN`/`CORS_ORIGINS`, a passkey session and a scoped integration token. — `docs/07-authentication.md:22-25,90-97`; `docs/06-remote-access.md`
7. Tags are a controlled vocabulary: `active`/`deprecated`, enrichment chooses only active, and the backfill keeps a named list active while deprecating the rest. — `docs/VOCABULARY.md:1-8`, Backfill section
8. Body caps are enforced by `bodyLimitFor` in `daemon/src/server.ts`; `docs/04-development.md:154-162` names it as the source of truth. — `docs/04-development.md:154-162`
9. *(adversarial)* Every mention of `littleimp` as the primary CLI: none. It is consistently the compatibility alias — `README.md:21-22,160,281-282`, `docs/05-install-without-docker.md:12`, `docs/03-using-grimoire.md:228`, `docs/faq.md:64`.
10. *(adversarial)* Every statement about screenshot capture: `docs/03-using-grimoire.md:31` says gallery uses cached preview; `README.md:288` says media-cache is in snapshots. No statement that a headless browser captures a page screenshot. Answer: none.
11. *(adversarial)* Every documented AI summary rule: `docs/01-intro.md:16` lists optional AI summaries; `docs/03-using-grimoire.md:55` says AI "can suggest summary, tags, and a broad category during ingest". No documented sentence count, trigger condition, or reuse of page metadata. Answer: none.

## Reconciliation

Confirmed = two lanes or a direct read. The three candidate conflicts were each directly read and dismissed. The media/OG-image discrepancy and the search-FTS column list were directly read and are confirmed (`daemon/src/media/bookmark-media.ts:125-146`; `daemon/src/db/migrations/0001_initial.sql:172-179`, re-verified against live data). Everything else in the two lane tables is single-lane and stays a candidate until someone reads the cited code.

## Decisions

1. Where should this note live permanently? The private sibling workspace `../_project-work/grimoire/` does not exist on this host; AGENTS.md says to ask before creating local-only work records, and not to recreate the archive inside the public checkout. **Owner call**: create the sibling workspace, publish under `docs/research/`, or keep as a local temp artefact.
2. Should a full Lane A be run with a different model family? Requires the owner to name the model.
3. Should the four doc gaps be fixed in the same pass as the feature work, or as a separate docs commit? The recipe wants the note and corrections in one commit, but no fix pass was authorised in this turn.

## Running the next one

Re-run from a clean tree with Lane A in a fresh session using a different model family, docs-only, deny list as above. Keep this note as the previous baseline; do not retitle it. After any rename, re-run the inverse residue grep with an explicit canonical→retired table. Add the Mermaid diagrams proposed in the companion review to `docs/04-development.md` before the next pass so the blind lane has a structure to describe.

## Limits

- No Lane A: no blind comprehension measurement, so agreement/disagreement signals are unavailable.
- Ground truth was direct code reads for five claims only; the remaining lane rows are candidates.
- No tests were run (the owner's rule forbids provider-touching probes without asking; the read-only checks above were safe).
- Line numbers are as found before any corrections.
