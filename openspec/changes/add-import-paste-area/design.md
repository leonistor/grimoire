# Design

## Context

`daemon/src/import/markdown-parser.ts` already parses URLs, bare domains, Markdown links and folder hints into the Netscape `ParseResult` shape. `daemon/src/routes/import.ts` accepts `.md/.markdown/.txt` files, and `src/lib/api.ts` sends them as multipart form data. `ImportDialog` holds one `selectedFile` and drives preview, remapping, duplicate policy, SSE progress and final report from it. The preview response already carries `warnings` with line-numbered skip messages.

## Goals / Non-Goals

**Goals:**
- Make pasted text a first-class source with no second parser or API route.
- Reuse the existing preview, remapping, duplicate policy, commit and progress path unchanged.
- Show skipped lines before the user commits.

**Non-Goals:**
- No parser feature additions (HTML anchor tags, inline tags, autolinks).
- No daemon, database, API contract or generated-doc changes.
- No change to the file picker or drag-and-drop behavior.

## Decisions

- **Synthesize a `File`.** Pasted text becomes a `File` named `pasted-bookmarks.txt` with `text/plain`, then enters the existing `handleFile` path. Rejected: a new `/import/text` route (duplicates the daemon contract); parsing in the browser (would fork the parser and duplicate safety rules).
- **Source toggle, not a second dialog.** Add File/Paste tabs in the existing drop zone; the inactive source is cleared when the user switches. Rejected: a separate paste button that leaves both sources live (stale preview risk).
- **Preview-driven invalidation.** Editing the textarea clears the preview and requires a new preview; closing the dialog clears the pasted text and generated file. Rejected: auto-preview on every keystroke (network churn and focus loss).
- **Warnings surface as a list.** Render `preview.warnings` under the summary counts. Rejected: folding warnings into the row table (line context is lost).

## Risks / Trade-offs

- [Large pastes can exceed the daemon's file cap] → Apply the same client-side byte-size check before creating the `File` and show the daemon's error unchanged.
- [A generated `File` looks like a real file in state] → Keep a `source` field (`file` | `paste`) alongside `selectedFile` so UI copy and reset behavior stay honest.
- [Existing tests mock the sidebar and dialog heavily] → Add focused `ImportDialog` tests for paste preview, warning rendering and invalidation instead of extending unrelated mocks.

## Open Questions

None. The owner chose the paste area and the existing parser defines the accepted line shapes.
