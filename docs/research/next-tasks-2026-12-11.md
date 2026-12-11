# Next tasks after the URL editor — 2026-12-11

Baseline: `verify/v1.6.0-lex` at `b6f6f16`, clean tree. All P0 items and the unblocked P1 items have landed. Updated after the owner's Plannotator annotations (`pn-505a2b`).

## What actually remains

| Stream | State | What holds it up |
|---|---|---|
| Model canary / `:floor` choice | Not started | Explicit go-ahead for 2–4 small OpenRouter probes; the slug is the owner's pick |
| 100-bookmark / $5 re-enrichment | Planned only | Explicit go-ahead plus a cost meter — the daemon discards response usage today |
| Tag floor (fewer than 3 active tags) | Warning only at `daemon/src/ai/enrichment.ts:262-268` | Should be decided from the 100-bookmark data; 1 of the 20 approved samples had 2 tags |
| Plain-text / Markdown import | Not started | Nothing — parser + route + file input are all local |
| Full adversarial docs + devdocs edits | Postponed | Owner: do the full adversarial pass **after a release to production**, then update devdocs |
| Adversarial docs Lane A | Leave partial for now | Needs a different model family; revisit in the post-release pass |
| Real screenshots / OG provenance | Honest OG label already in place | A headless-browser dependency pick if actual captures are wanted |

## Recommended order

1. **Plain-text / Markdown import — do now.** Add `POST /import/markdown` accepting one URL per line, `[title](url)` links and bare domains, then feed the existing Netscape row shape into the preview/rename/merge/skip flow and SSE progress. No dependency, no provider call.
2. **Model canary — needs explicit go-ahead.** Validate 2–4 candidate slugs with `~/.config/opencode/model-table.ts --validate`, then score them with `~/.config/opencode/lane-rates.ts` (billed/catalogue ratio, median and p90). No model is adopted until the owner picks one.
3. **100-bookmark / $5 test — needs explicit go-ahead.** Chunk the reprocess with `replace_ai_fields=true` and check spend between chunks; record summaries, active-tag counts and category assignments. Cost measurement is clarified below.
4. **Tag-floor decision — after step 3.** Three real options: reject runs with fewer than 3 active tags, keep the warning and accept them, or lower the prompt floor to 2 and stop warning. The 20-row sample suggests the third is closest to reality, but it is not enough to settle it.
5. **After a production release — full adversarial docs pass, then devdocs.** Run the full pass with Lane A in a fresh session using a different model family the owner names; only then add the four Mermaid diagrams to `docs/04-development.md` and document the provider-approval rule and the prod-data-copy trap. The current partial pass stays the baseline and is explicitly partial until then.
6. **Deferred without a date:** real screenshots, pending a headless-browser dependency pick.

## Model canary — measured 2026-12-11

Four small OpenRouter probes, one fixed bookmark-style JSON task each (`max_tokens: 200`), using the dev copy's configured key. Total spend **$0.000193**. Raw report: `grimoire-canary-report.json` in the session temp workspace. Catalogue prices came from `~/.cache/opencode/models-dev.json`; the ratio is billed `usage.cost` divided by the catalogue price for the same token counts.

| Model | Served by | Tokens (in+out) | Billed | Catalogue | Ratio | Output |
|---|---|---|---|---|---|---|
| `anthropic/claude-haiku-5.5` | Claude Platform on AWS | 158+87 | $0.0000593 | $0.0000593 | 1.00 | valid JSON, 2 tags, 2 sentences |
| `anthropic/claude-haiku-5.5:floor` | Google | 158+85 | $0.0000583 | $0.0000583 | 1.00 | valid JSON, 2 tags, 2 sentences |
| `deepseek/deepseek-v4.1-flash-1017` | StepFun | 140+121 | $0.0000655 | $0.0000365 | **1.79** | valid JSON, 3 tags, 2 sentences |
| `inclusionai/ling-3.0-flash` | Ant Digital | 110+128 | $0.0000104 | $0.0000104 | 1.00 | valid JSON, 3 tags, 1 sentence |

**Owner decision (2026-12-11, reopened by the test):** `inclusionai/ling-3.0-flash` was picked from the canary, but the gated 100-bookmark run exposed a 25% failure rate, so the final slug is back for a decision after the comparison below. No slug has been written into Grimoire's defaults.

**Reading:** `ling-3.0-flash` is roughly 6× cheaper than the current Haiku on this task with a clean 1.00 ratio and usable output. `:floor` on Haiku saved only ~2% here and routed to Google. DeepSeek was routed to a provider charging 1.79× its catalogue rate — the same routing variance `lane-rates.ts` reports over 30 days (`deepseek-v4.1-flash:floor` median ratios 0.42–1.5 by lane, plain `1017` 1.23). One prompt per model is a canary, not a median/p90 measurement; quality is a read of one output, not a harness. No slug is adopted until the owner picks one.

## 100-bookmark comparison — 2026-12-11

Two bounded runs of the same deterministic 100-bookmark sample (52 categories, 13 title-only), both from the same pre-test DB snapshot, both well under the $5 cap. The first used the dev DB; the second used a copy of the backup so both started from the same baseline.

| | `inclusionai/ling-3.0-flash` | `anthropic/claude-haiku-5.5:floor` |
|---|---|---|
| Successful enrichments | 75/100 | 97/100 |
| Failures | 20 empty-content, 5 invalid JSON | 3 invalid JSON |
| Local cost | $0.00328 | $0.03330 |
| Reconciled cost (all generation IDs) | $0.003277 | $0.033301 |
| Summaries with caveat wording | 3 | 0 |
| Bookmarks with fewer than 3 active tags | 9/75 | 4/97 |
| Served by | several providers | Google for all 97 |

**Owner decision (2026-12-11):** keep the current warning and accept enrichments with fewer than 3 active tags; do not reject them and do not lower the prompt floor. No code change is needed — the original review's tag-floor item is closed.

The failures on ling were concentrated on pages with longer content (median 8,663 chars for failures vs 3,638 for successes). Haiku floor cost about 10× more but still only 3.3 cents for 100 bookmarks, with no caveat summaries and a healthier tag distribution. Raw reports: `enrichment-sample-100-report.json` and `enrichment-sample-haiku-floor-report.json` in the session temp workspace. The pre-test dev DB backup is `littleimp-pre-100-backup.db`.

**Catalog refresh and research.** The daemon's live OpenRouter catalog (`GET /settings/ai-models?provider=openrouter`) returned 474 models, fetched 2026-12-11T06:52:46Z. Current public guidance treats Haiku 5.5 as a high-volume summarization model ($0.10/$0.50 per 1M) and warns that the cheapest endpoint may lack structured outputs or have poor uptime. Independent extraction tests in Oct/Nov 2026 put Haiku 5.5 near 99.7% whole-record accuracy, ahead of DeepSeek V4.1 Flash and Ministral 3 8B. Newer cheap families worth a future canary, not adopted here: `qwen/qwen4-35b-a3b` ($0.024/$0.144 per 1M, 1M context), `openai/gpt-oss-20b` (listed $0.03/$0.13, cheaper on PrimeIntellect), `z-ai/glm-5.3-flash` ($0.0399/$0.0784), and `nex-agi/nex-n2.5-mini` ($0.025/$0.10).

## Clarification: how the $5 cap is measured

The daemon records no token usage — `chatCompletion()` in `daemon/src/ai/llm-client.ts:80-129` parses only the assistant message and throws away the rest of the response. Three ways to meter the batch:

- **A — provider usage endpoint.** Stop the batch and query OpenRouter's generation/usage API for accumulated spend. Accurate to what was billed, but a separate authenticated call, and generation IDs are not retained today.
- **B — local price estimate.** Multiply estimated tokens by `prompt_price`/`completion_price` from `daemon/src/ai/models-catalog.ts`. No extra call, but an estimate; it can drift from the invoice with routing/flex pricing.
- **C — per-response usage, reconciled at the end (recommended).** OpenRouter returns `usage` on every non-streaming completion: `prompt_tokens`, `completion_tokens`, and an optional `cost`, plus `cost_details`. `/api/v1/generation?id=<generation_id>` gives authoritative cost for a generation afterwards. Concretely: add a usage-returning variant of `chatCompletion()` that keeps `usage.cost` when present and otherwise derives cost from the catalog prices, accumulate it in the batch harness, stop before the next chunk when the running total approaches $5, and reconcile the final total against `/api/v1/generation` for the recorded IDs. This is measured spend rather than a guess, with a small, local code change and no new dependency.

The cap itself stays a harness rule, not a daemon setting: Grimoire's normal enrichment path should not acquire a hard spend limit just to serve a one-off test.

## Decisions I need from you

1. Explicit go-ahead for the model canary (the 👍 on this line is recorded as acknowledgement, not authorisation)?
2. Confirm option C for the $5 cap, or pick A/B?
3. Should I start the plain-text / Markdown import now?
4. Model family for the **post-release** Lane A — name it later, or keep the pass explicitly partial until then?
