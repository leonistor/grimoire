# Proposal

## Why

The app uses two overlay primitives for the same job: Drawer for bookmark detail and Sheet for the mobile sidebar. The component library also carries 19 unused shadcn files, the Drawer keeps 10px top corners despite a signed-off square-radius decision, and light muted text measures 4.41:1 against the background, below WCAG AA. The owner chose consolidation and pruning, with a better color suggestion.

## What Changes

- Use Drawer for the mobile sidebar and remove the Sheet primitive from the app.
- Delete 19 unused shadcn primitives; they remain restorable with `shadcn add`.
- Make Drawer corners follow the square-radius token and set muted foreground to a contrast-safe palette selected by the owner.
- Add focused frontend tests for mobile navigation dismissal and verify desktop/narrow screenshots before handoff.
- No new dependency: vaul is already present.

## Capabilities

### New Capabilities
- `navigation-overlays`: mobile navigation overlay behavior, dismissal, surface shape and text legibility.

### Modified Capabilities
- None.

## Impact

- `src/components/ui/sidebar.tsx`, `src/components/ui/drawer.tsx`, removal of `src/components/ui/sheet.tsx` and 19 unused primitives.
- `src/index.css` and `tokens.css` for radius/contrast tokens.
- Frontend tests and before/after screenshots; no daemon, API or generated-doc change.
