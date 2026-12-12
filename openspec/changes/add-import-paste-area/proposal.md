# Proposal

## Why

The Markdown/text parser and import flow already work, but the UI only accepts a file. Short lists pasted from a note or chat require saving a `.txt` first, and the preview does not explain which lines were skipped. The owner picked a paste area over parser or API changes.

## What Changes

- Add a paste mode to `ImportDialog` that accepts plain-text/Markdown lists and feeds them through the existing preview, duplicate-policy, remapping and commit path as a generated text file.
- Show skipped lines with their line numbers and rejection reasons in the preview.
- Clear the pasted text and preview when the dialog is closed or the source is changed.
- Document the paste path in the user guide. No daemon, API contract or parser changes.

## Capabilities

### New Capabilities
- `bookmark-import`: importing bookmark lists through the UI, including pasted text, preview feedback and skipped-line reporting.

### Modified Capabilities
- None.

## Impact

- `src/components/ImportDialog.tsx` and focused frontend tests.
- `docs/03-using-grimoire.md` import section.
- No API contract change; the daemon already accepts `.txt` and the existing parser handles the format.
