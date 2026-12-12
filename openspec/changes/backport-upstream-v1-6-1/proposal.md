# Proposal

## Why

Upstream released `v1.6.1` on 2026-12-11 with three fixes the fork does not have:
the AI connection test fails for reasoning models that spend their token budget
before writing text, enrichment gives reasoning models too few tokens and lets
DeepSeek think before categorising, and the Add dialog cannot paste Safari's
**Copy Links** list. The owner chose a selective backport and a `1.6.1` version
line for the fork.

## What Changes

- Add `parsePastedLinks` and use it in the Add dialog so Safari's title lines are
  skipped and reported, while ordinary URL lists still work.
- Make the provider connection test accept a completed response with no text,
  send a single request, and explain HTTP 429 in the Settings error.
- Give enrichment 4096 max tokens and disable DeepSeek thinking for
  categorisation, without changing the fork's metering or Haiku-floor default.
- Bump the fork's package and lockfile versions to `1.6.1` and record the change
  in the README badge and CHANGELOG. Do not create a tag or push.

## Capabilities

### New Capabilities
- `pasted-link-import`: how a Safari Copy Links paste is parsed before saving.
- `reasoning-model-ai`: connection testing and enrichment for reasoning models.

### Modified Capabilities
- None.

## Impact

- `src/lib/pasted-links.ts` (new), `src/components/AddBookmarkDialog.tsx` and its test.
- `daemon/src/ai/llm-client.ts`, `llm-provider.ts`, `enrichment.ts`,
  `daemon/src/routes/settings.ts` and focused daemon tests.
- `package.json`, `daemon/package.json`, `package-lock.json`, `README.md`, `CHANGELOG.md`.
- No API contract or data migration change.
