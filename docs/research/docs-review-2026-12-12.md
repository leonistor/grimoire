# Docs review — Grimoire devdocs — 2026-12-12

## Status

Full adversarial verification pass, read-only during the lanes. No product code
or documentation was edited while the lanes ran. Lane A ran in a fresh session
with `opencode-go/gpt-6-luna` (the owner's explicit pick) and was docs-only; the
only external model call in this pass was that approved Lane A call. Lanes B and
C ran in parallel on disjoint scopes with no provider calls. After the lanes,
confirmed corrections were applied in the working tree; they are not committed
because the owner chose to leave the work uncommitted for review.

## The brief

> verify devdocs using the adversarial method (see my opencode config cookbook), add mermaid diagrams

Extended this turn by the owner's request to approach the remaining "Adversarial
docs" item and pick a Lane A model family.

## The method, as run

1. Frozen the tree read-only. Branch `verify/v1.6.0-lex`, HEAD
   `8f12a3db9ad5524923445e23865f8023cfc5c7a0`, with uncommitted work from the
   four implementation changes. Baseline commands and status were saved to
   `/private/var/folders/g1/pktp2chd6y18ychrwd2h44lc0000gn/T/opencode/docs-review-baseline.txt`.
2. Defined inputs before the lanes. **Entry set** = `README.md` → `docs/README.md`
   → `docs/01-intro.md` → `docs/02-quick-start.md` → `docs/03-using-grimoire.md`
   → `docs/04-development.md` → `CONTRIBUTING.md`. **Contract set** = `API.md`,
   `docs/api-contract.json`, `docs/openapi.json`, `docs/VOCABULARY.md`,
   `docs/07-authentication.md`, `docs/docker-deployment.md`, `SECURITY.md`.
   **Lane-A deny list** = `src/`, `daemon/`, `openspec/`, `scripts/`, `release/`,
   `local/`, `docs/research/`, contract files, and the temp workspace holding the
   author answers and baseline. **Question set** = 8 fact questions plus 3
   adversarial residue questions, written before lane output.
3. The author wrote answers to the question set first, timestamped and held
   aside in the temp workspace. Lane A never saw them.
4. The four Mermaid diagrams and the provider-boundary/local-data coverage fixes
   were added to `docs/04-development.md` before Lane A, as the previous note
   required, so the blind lane had a structure to describe.
5. Lane A answered the fixed question set using only the entry docs, with
   `file:line` citations and confidence; "not answered" was allowed. Lanes B and
   C audited entry docs and contracts respectively, in parallel, with disjoint
   file scopes. Neither lane edited files or called a provider.
6. Every candidate finding was re-read directly by the author agent before being
   called confirmed. Inverse residue grep used `\blittleimp\b`; the regex was
   first proved against a known hit.
7. The note was written after the lanes. Line numbers below are **as found before
   the post-review corrections**.

## Measured baseline

| Command | Result |
| --- | --- |
| `git rev-parse HEAD` | `8f12a3db9ad5524923445e23865f8023cfc5c7a0` (uncommitted work present) |
| `npm run docs:links:check` | `docs-links: 28 documents, all relative links resolve` |
| `npm run docs:api:check` | `API documentation is up to date` (30 informational status warnings) |
| `npm run test:daemon` | 1095 pass, 0 fail across 103 files |
| `docker build -t grimoire-capture-check .` | built; Chromium 1255 and headless shell present in the final image |
| Lane A model | `opencode-go/gpt-6-luna`, fresh session, docs-only |

## What the instrument showed

Lane A answered 8 of 11 questions from the entry docs with high confidence. Its
answers agree with the author on local run commands, prerequisites, release
gates, data paths, tag vocabulary, screenshots and the provider boundary. The
useful disagreements were:

- Lane A's `npm run check` description came from `CONTRIBUTING.md:79-80` and
  omitted the release metadata and docs-links checks that the author had listed
  from `package.json` and `docs/04-development.md:140-142`. This is a coverage
  gap in the devdocs list, not a contradiction between sources.
- Lane A said backfill details were "not answered by the entry docs"; the author
  answer had them from `docs/VOCABULARY.md`, which is in the Lane-A deny list.
  This is the expected shape of a blind-lane/author disagreement: the entry docs
  do not carry that detail.
- Public-host wording differs (`README.md:215-216` allows proxy, VPN or
  firewall; `docs/04-development.md:164-166` requires an exact `CORS_ORIGINS`
  entry behind an authenticated proxy). Compatible scopes, not a false claim.
- Installer wording differs (`README.md:153-179` documents a native *source*
  install; `CONTRIBUTING.md:153-155` warns against claiming native-archive or
  Homebrew *release* paths). Compatible scopes, not a false claim.

Lane B returned one `PARTLY STALE` row and several `UNVERIFIED` rows; Lane C
returned three `STALE` candidates and two `UNVERIFIED` rows. Direct reads turned
one Lane-B candidate into a wording fix, one into a precision improvement, and
dismissed the rest as context or candidates. Lane C's main result is that the new
`POST /bookmarks/:id/screenshot` claim is `TRUE` end to end: contract, generated
docs, route, media kind and tests all agree.

## What was found

### FALSE table

None confirmed. No lane found a claim that was false against code, generated
artifacts or a measured command.

### STALE

| Claim | Reality | Verdict |
| --- | --- | --- |
| `docs/04-development.md:140-142` lists `npm run check` as lint, type-check, tests, API drift, build and task board | `package.json:22-23` shows `check` also runs `release:metadata:check`, and `check:fast` also runs `docs:links:check`. The devdocs list omitted both. | Confirmed coverage gap; fixed after the pass. |
| `docs/03-using-grimoire.md:72` says a title-only page "gets a short summary derived from the title" with no content claim | `daemon/src/ai/enrichment.ts:36` instructs the LLM to do this when only a title exists; `daemon/src/ai/metadata-summary.ts:11-21` only handles page descriptions. There is no deterministic local title-summary path; the sentence reads as automatic. | Confirmed wording ambiguity; fixed after the pass. |
| `docs/04-development.md:156-162` says "other control routes" get the 64 KiB cap | `daemon/src/server.ts:73-90` explicitly includes `/settings/test-s3`, `/demo/load` and `/migrate/legacy/*`. The generic wording is true but imprecise. | Precision improvement; fixed after the pass. |
| `SECURITY.md:5-14` lists `1.5.0` as the newest supported version; `docker-deployment.md:29` pulls `1.5.0` | `package.json:4` and `daemon/package.json:3` are `1.6.0`, but this fork's public docs intentionally track the published upstream release (`1.5.0` in `AGENTS.md`). | Context, not a defect; left unchanged. |
| `API.md:3053-3056` MCP example reports `serverInfo.version 1.1.0` | Current package version is `1.6.0`; the value is inside an illustrative example, not a claim about the running daemon. | Not a defect; left unchanged. |

### Vocabulary

Canonical CLI name is `grimoire`; `littleimp` is the compatibility alias and the
legacy data-directory/problem-URI name, not a retired primary CLI token. The
inverse residue grep matched 58 hits across docs and specs; every hit is a path,
alias, legacy-archive note or problem URI. No statement uses `littleimp` as the
primary command. No formal canonical→retired table is published, so this pass
used the CLI rename as its table. `N/A` for a stricter vocabulary check.

### Gaps

- Entry docs did not say what the vocabulary backfill does; Lane A correctly
  answered "not answered by the documentation" while the author knew the detail
  from the contract set. Fixed after the pass by adding one sentence to the Tags
  bullet in `docs/03-using-grimoire.md:44`.
- Four Mermaid diagrams and the provider-boundary/local-data warnings were added
  to `docs/04-development.md` before the pass; Lane B confirmed all four diagrams
  against the pipeline and vocabulary code.

### Docstrings

Not run. The input was not a rename/restructure commit, so Lane D has no trigger.

### Held up

- Lane A no longer held up the pass; it ran and is recorded above.
- `UNVERIFIED` candidates remain: Later retry-retention wording
  (`docs/03-using-grimoire.md:52-55`), exact Later round-size button semantics
  (`:57-70`), browser-extension store listings and Firefox Android version
  (`:109`), Android PWA share target (`:174-181`), the historical dev-data count
  and key observation (`docs/04-development.md:108-112`), and the sample
  backfill counts (`docs/VOCABULARY.md:135-143`). None is confirmed.
- No local Mermaid CLI render check was run. Plannotator session `pn-eba2ea` was
  opened on `docs/04-development.md` for the rendered-view check; no annotation
  decision has arrived yet.

## Reconciliation

Confirmed = two lanes or a direct read. Every `FALSE` candidate was dismissed on
direct read. The `HD:` folder-hint candidate from Lane B
(`docs/03-using-grimoire.md:189-194`) was dismissed: `daemon/src/import/markdown-parser.ts:28,44`
implements `HD:`/`H1`–`H6` headings. The provider-boundary claim is policy rather
than code; Lane B marked it directionally TRUE and the author answer is the
authoritative rule. Everything marked `UNVERIFIED` above stays a candidate and
is not presented as fact.

## Decisions

- Corrections were applied in the working tree after the lanes: devdocs check-scope
  list, body-cap examples, title-only summary wording, and the Tags backfill
  sentence. Per the owner's standing rule, nothing was committed.
- No OpenSpec change was opened for the review itself; the adversarial method
  requires the review to stay read-only. Fixes land with this note in the same
  tree, not as a separate exploration change.
- The version/context candidates were left unchanged; they describe the fork's
  public upstream-facing release line.

## Running the next one

Keep this note as the baseline; do not retitle `docs-review-2026-12-10.md`. Re-run
from a settled tree with Lane A in a fresh session using a different model family
than GPT-6 Luna, keeping the same entry set and deny list. Re-run the inverse
residue grep with an explicit canonical→retired table if a rename happens, and
re-check after archiving any change that renamed terms. Render-check the Mermaid
fences in Plannotator before committing.

## Limits

- Lane A was docs-only by design, so it could not verify contract-set claims;
  its agreement with the author is not proof, and its disagreements are the
  signal that produced the gap fixes.
- Several external claims (store listings, Android share target) and historical
  observations (dev-data copy) have no repo-grounded evidence and remain
  `UNVERIFIED`.
- No local Mermaid renderer was installed; the rendered-view check is pending in
  Plannotator session `pn-eba2ea`.
- Line numbers are as found before the post-review corrections.
