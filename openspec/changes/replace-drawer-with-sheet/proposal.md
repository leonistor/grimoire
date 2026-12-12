# Proposal

## Why

The owner corrected a terminology mix-up: repeated requests for a "drawer" meant
the shadcn **Sheet** side panel (https://www.shadcn.io/ui/sheet), not vaul's
bottom Drawer. The uncommitted `consolidate-ui-primitives` change therefore made
the wrong replacement: it moved the last Sheet (the mobile sidebar) to Drawer and
deleted `src/components/ui/sheet.tsx`, while bookmark detail already used Drawer
at every breakpoint. The result is a bottom sheet for editing a bookmark and for
navigation — the opposite of what was intended.

## What Changes

- Restore the repository's own Radix-based `src/components/ui/sheet.tsx` from tag
  `v1.6.0-lex.4`; add no new dependency.
- Render bookmark detail as a right-hand Sheet at every breakpoint, keeping the
  existing inline edits (title, URL, category, notes) and their Escape behaviour.
- Render narrow-viewport navigation as a left-hand Sheet, keeping Escape,
  backdrop and close-button dismissal without a scroll-lock leak.
- Remove the Drawer primitive and the `vaul` dependency once nothing imports them.
- Keep the signed-off square-radius and palette decisions; apply the square
  corners to `SheetContent` instead of `DrawerContent`.
- Update the focused tests, the dev documentation, and supersede the
  "single overlay primitive = Drawer" requirements in `consolidate-ui-primitives`.

## Capabilities

### New Capabilities
- `sheet-overlays`: which overlays use Sheet, their sides, dismissal and inline-edit behaviour.

### Modified Capabilities
- None. This change supersedes the overlay requirements in
  `consolidate-ui-primitives`; its pruning and token decisions stay in force.

## Impact

- `src/components/BookmarkDetail.tsx`, `src/components/ui/sidebar.tsx`,
  `src/components/ui/sheet.tsx`, `src/components/ui/drawer.tsx`, `package.json`,
  the root `bun.lock` and `package-lock.json`, and the detail/sidebar tests.
- No daemon, API contract or data migration change.
- Visual behaviour changes on desktop and narrow viewports; screenshots required.
