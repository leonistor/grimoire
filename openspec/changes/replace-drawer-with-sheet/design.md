# Design

## Context

`src/components/BookmarkDetail.tsx:8-13,369-380` renders the detail panel with
`Drawer` from `src/components/ui/drawer.tsx` (vaul `^0.9.9`) at every breakpoint;
the same file's comment at line 47 already calls it "the sheet". Inline editors for
title, URL, category and notes are inside it and rely on
`keepOpenForInlineEditEscape` (`BookmarkDetail.tsx:51-54`) to cancel an edit before
the overlay closes. `src/components/ui/sidebar.tsx:158-173` uses Drawer for the
narrow navigation branch. The old Radix-based `src/components/ui/sheet.tsx` is
deleted in the working tree but still exists at tag `v1.6.0-lex.4`, and
`@radix-ui/react-dialog@^1.3.4` remains a dependency.

shadcn.io's current Sheet page documents a newer Base UI implementation. This
project uses shadcn/ui 1.x with Radix; adopting that newer component would add a
different dependency and API. Restoring the repository's own deleted file keeps
the existing primitives, icons and tests intact.

## Goals / Non-Goals

**Goals:**
- Make bookmark detail and mobile navigation actual Sheet side panels.
- Preserve inline-edit Escape behaviour, dismissal and scroll-lock behaviour.
- Leave one overlay primitive in the app, with no vaul dependency.
- Keep the already signed-off square corners and palette.

**Non-Goals:**
- No change to Add/Import dialogs; they are centred Dialogs, not side panels.
- No change to the capture, media, import or palette workstreams.
- No new dependency and no daemon/API/data change.

## Decisions

- **Restore, do not install.** Copy `src/components/ui/sheet.tsx` from
  `v1.6.0-lex.4` into the working tree. Rejected: installing shadcn.io's Base UI
  Sheet (different dependency and API) and hand-writing a new primitive.
- **Right-hand detail Sheet.** `BookmarkDetail` uses `Sheet`/`SheetContent` with
  `side="right"`, full height and the existing `sm:max-w-2xl` width cap;
  `SheetTitle` stays `sr-only` as today. Rejected: a bottom sheet (the current
  Drawer behaviour the owner is correcting) and a centred Dialog.
- **Left-hand navigation Sheet.** The sidebar's mobile branch uses `Side` left;
  desktop remains unchanged. Rejected: keeping Drawer for the swipe gesture —
  the owner asked for Sheet; shadcn.io notes a Sheet has no swipe gesture.
- **Escape contract preserved.** Move `keepOpenForInlineEditEscape` to the Sheet
  content's escape handler under the same `data-escape-cancels-edit` contract.
  Rejected: relying on Radix default Escape, which would close while editing.
- **Remove Drawer.** After both call sites move, delete `src/components/ui/drawer.tsx`
  and remove `vaul` from `package.json` and the lockfile. Rejected: shipping two
  overlay primitives for the same job.
- **Square corners stay.** Apply `rounded-none` to the restored `SheetContent`
  instead of reverting to the shadcn default; keep both palette token sets.

## Risks / Trade-offs

- [No swipe-to-dismiss on narrow screens] → Accepted: Sheet closes by button,
  backdrop or Escape; document it in the dev guide and verify on a narrow viewport.
- [Restored file has old shadcn styling] → It is the version that shipped in
  `v1.6.0-lex.4`; adjust only the corner classes and verify visually.
- [Tests mock Drawer] → Rewrite `BookmarkDetail.test.tsx`,
  `BookmarkDetail.escape.test.tsx` and `sidebar.mobile.test.tsx` to mock/assert Sheet.
- [Another Drawer importer appears later] → `grep` for `ui/drawer` and `vaul` before
  deleting; the change task makes that check explicit.

## Supersedes

The requirements "Single overlay primitive" and "Dismissal parity" in
`consolidate-ui-primitives/specs/navigation-overlays/spec.md` are superseded by
this change for overlay primitive choice and dismissal. Its square-surface and
legible-text requirements remain in force.

## Migration Plan

No data or API migration. Apply after the working tree's media and palette work;
rollback restores `drawer.tsx`, `vaul` and the two Drawer call sites.

## Open Questions

None. The owner confirmed that both bookmark detail and mobile navigation move
to Sheet.
