# Tasks

## 1. Paste source

- [x] 1.1 Add a File/Paste source toggle and textarea to `ImportDialog`, with a byte-size check matching the daemon's file cap, and verify focused frontend tests render both modes and block an oversized paste
- [x] 1.2 Wrap pasted text as `pasted-bookmarks.txt` and route it through the existing `handleFile` preview path, tracking `source: "paste" | "file"`, and verify a test where preview receives a `text/plain` file and the library is untouched before commit
- [x] 1.3 Clear the pasted text, generated file and preview when the source changes or the dialog closes, and verify a test where reopening shows no stale paste preview

## 2. Skipped-line reporting and docs

- [x] 2.1 Render `preview.warnings` as a line-numbered list in the preview and verify a test where a mixed valid/invalid paste shows the valid row and the invalid line's reason
- [x] 2.2 Update `docs/03-using-grimoire.md` to describe pasted Markdown/plain-text lists and skipped-line feedback, and verify `npm run docs:links:check` passes
- [x] 2.3 Run `npm test -- src/components/ImportDialog.test.tsx`, `npm run lint`, `npm run type-check:frontend` and `npm run docs:api:check`, and verify all pass with no API contract diff
