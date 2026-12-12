# Design

## Context

`components.json` defines a shadcn/ui library. There are 49 primitives in `src/components/ui/`; 19 have no importer anywhere else in `src/`: accordion, aspect-ratio, avatar, breadcrumb, card, carousel, chart, collapsible, form, hover-card, input-otp, menubar, navigation-menu, pagination, radio-group, resizable, scroll-area, slider and table. Drawer (`vaul@^0.9.9`) already serves bookmark detail at every breakpoint; Sheet remains only in `src/components/ui/sidebar.tsx:158-172`. Radius tokens are `0`, while `DrawerContent` still uses `rounded-t-[10px]` and a `rounded-full` handle. See `docs/research/work-plan-2026-12-12.md` for the measurements.

## Goals / Non-Goals

**Goals:**
- One overlay implementation for navigation and detail.
- A component library that contains what the app uses, with an easy restore path.
- Surfaces and text that match the signed-off design language and WCAG AA.

**Non-Goals:**
- No redesign of layout, typography, primary/accent colors or spacing.
- No changes to BookmarkDetail's inline-edit Escape handling beyond keeping it working.
- No new dependency.

## Decisions

- **Drawer for the mobile sidebar.** Replace the Sheet branch in `sidebar.tsx` with Drawer primitives and delete `sheet.tsx`. Rejected: keeping both for different breakpoints (the owner wants one overlay path); rewriting navigation as a popover (different interaction and accessibility contract).
- **Prune the unused primitives.** Delete the 19 files listed in Context and verify with type-check and build. Rejected: leaving them in place (the owner asked for consolidation); hand-rolling replacements later (shadcn can restore them with `shadcn add`).
- **Square the Drawer.** Set the content to `rounded-t-none` and the handle to `rounded-none`; keep `--radius: 0` everywhere. Rejected: a global rewrite of every `rounded-*` utility (large diff, breaks nested shapes).
- **Contrast via muted foreground only.** Primary/accent pairs already measure 5.4:1 and 8.14:1, so only `--muted-foreground` changes. The options below were measured against the current backgrounds:

  | Option | Light | Dark | Ratios |
  | --- | --- | --- | --- |
  | Minimal | `hsl(230 10% 44%)` | unchanged `hsl(220 10% 55%)` | 5.07 / 5.29 |
  | Balanced | `hsl(230 12% 44%)` | `hsl(220 12% 62%)` | 5.17 / 6.65 |
  | High contrast | `hsl(230 10% 42%)` | `hsl(220 10% 64%)` | 5.45 / 7.16 |

  The owner picked **Balanced** in the Inbox thread `grimoire-ui-palette`; only that pair lands in this change. A broader palette refresh is tracked separately.

## Risks / Trade-offs

- [The existing AppSidebar test mocks the sidebar module] → Add a focused test that exercises the mobile Drawer branch instead of treating that mock as coverage.
- [Deleting a primitive breaks an unforeseen import] → `npm run lint`, `npm run type-check:frontend` and `npm run build` must pass after the delete; restore any file that still has an importer.
- [vaul scroll lock interacts with the custom scrollbar gutter] → Reuse the compensation already applied for Radix overlays and check narrow screenshots after the change.
- [Palette changes affect dense secondary text] → Keep the change limited to the muted token and verify screenshots in both themes.

## Migration Plan

No data or API migration. This is a frontend-only change; roll back by reverting the commit and restoring the deleted primitives from git.

## Open Questions

None. The muted-foreground pick is settled; a full app-palette refresh is a separate request and does not change this change's spec or tasks.
