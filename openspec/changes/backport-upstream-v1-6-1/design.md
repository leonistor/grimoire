# Design

## Context

Upstream `v1.6.1` (tag `125217b`, base `06529bb`, same v1.6.0 base as the fork)
carries three fixes in 26 files, plus release metadata. The fork has diverged in
`daemon/src/ai/enrichment.ts` (metering, Haiku floor), `llm-client.ts` (usage
reporting) and `llm-provider.ts`, so a whole-tag cherry-pick would conflict in
the AI files and would also overwrite fork-specific release metadata. The owner
picked a selective backport and a `1.6.1` version line.

## Goals / Non-Goals

**Goals:**
- Bring the three upstream fixes into the fork without losing fork behaviour.
- Keep usage metering, the Haiku-floor default and all fork AI prompt work.
- Bump version strings; leave tagging and publishing to the owner.

**Non-Goals:**
- No upstream release metadata, Homebrew formula or SECURITY/README prose.
- No new provider dependency and no API contract change.

## Decisions

- **Hand-port the AI fixes, copy the paste helper.** `src/lib/pasted-links.ts`
  and its test are added verbatim; `AddBookmarkDialog.tsx` uses the helper.
  Rejected: cherry-picking the whole tag (conflicts in AI files and metadata).
- **Add two completion options instead of upstream's refactor.** `connectionTest`
  limits attempts to one and treats a completed message with empty text as
  success; `extraBody` carries DeepSeek's `thinking: { type: "disabled" }`.
  Rejected: replacing the fork's `chatCompletion` with upstream's
  `completeWithRetries`, which would drop fork usage reporting.
- **Settings hint stays in the settings route.** The fork's existing error path
  gets the upstream 429 explanation without changing the route contract.
- **Version bump is file-local.** `package.json`, `daemon/package.json`,
  `package-lock.json`, README badge and CHANGELOG; no tag, image or push.

## Risks / Trade-offs

- [Divergent AI code] → port focused behaviour only; run the AI and settings tests.
- [Pasted title heuristic] → upstream tests are kept so non-title lines stay visible.
- [Version bump without a tag] → the badge claims 1.6.1 before a release exists;
  documented in the Inbox handoff.

## Migration Plan

No data migration. Rollback reverts the listed files; the fork version line is
the only metadata change.

## Open Questions

None. The owner chose selective backport and the 1.6.1 version line.
