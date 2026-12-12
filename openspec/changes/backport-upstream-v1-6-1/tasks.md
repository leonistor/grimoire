# Tasks

## 1. Safari Copy Links paste

- [x] 1.1 Add `src/lib/pasted-links.ts` and its test from upstream `v1.6.1`, and use `parsePastedLinks` in `AddBookmarkDialog.tsx` for submission, skipped-title confirmation and the Save button label
- [x] 1.2 Run `npm test -- src/lib/pasted-links.test.ts src/components/AddBookmarkDialog.test.tsx` and verify the parser and dialog tests pass

## 2. Reasoning-model AI fixes

- [x] 2.1 Add `connectionTest` and `extraBody` to the fork's `LlmConfig` and `LlmCompletionOptions`, use them in the OpenAI-compatible and Anthropic completion paths, and set the connection test to one request with `maxTokens: 16`
- [x] 2.2 Raise enrichment `maxTokens` to 4096 and disable DeepSeek thinking for categorisation, and verify a focused test shows the fork's usage reporting and default model are unchanged
- [x] 2.3 Add the upstream connection-test cases to a focused daemon test and add the HTTP 429 explanation in `daemon/src/routes/settings.ts`
- [x] 2.4 Run `cd daemon && bun test src/test/ai-connection-test.test.ts src/test/integration/settings-runtime.test.ts` and verify all pass

## 3. Version and verification

- [x] 3.1 Bump `package.json`, `daemon/package.json`, `package-lock.json`, the README release badge and CHANGELOG to 1.6.1 without creating a tag or pushing
- [x] 3.2 Run `npm run check`, `openspec validate backport-upstream-v1-6-1 --strict` and `npm run docs:links:check`, and verify all pass
