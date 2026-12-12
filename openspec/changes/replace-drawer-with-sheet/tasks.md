# Tasks

## 1. Sheet primitive and call sites

- [x] 1.1 Restore `src/components/ui/sheet.tsx` from `v1.6.0-lex.4`, apply the square-corner class to `SheetContent`, and verify `npm run type-check:frontend` passes with no new dependency
- [x] 1.2 Change `src/components/BookmarkDetail.tsx` to render the detail panel with `Sheet`/`SheetContent` from the right edge at every breakpoint, keep `SheetTitle` and the inline editors, and rewrite `src/components/BookmarkDetail.test.tsx` and `BookmarkDetail.escape.test.tsx` so Escape still cancels an edit before closing
- [x] 1.3 Change the mobile branch of `src/components/ui/sidebar.tsx` to a left-hand `Sheet`, update `sidebar.mobile.test.tsx` for Escape dismissal, and verify no scroll-lock leak
- [x] 1.4 Confirm no source file imports `@/components/ui/drawer` or `vaul`, delete `src/components/ui/drawer.tsx`, remove `vaul` from `package.json` and the root lockfiles, and verify `npm run type-check:frontend` passes

## 2. Verification and docs

- [x] 2.1 Record the supersession of the Drawer-specific overlay requirements in this change's `design.md`, update `docs/04-development.md` and the README image caption for the Sheet overlay choice, and verify `npm run docs:links:check` passes
- [x] 2.2 Capture desktop and narrow screenshots of the detail Sheet and the navigation Sheet, inspect them before handoff, and verify square corners and the Neon palette are unchanged
- [x] 2.3 Run `npm run lint`, `npm run type-check:frontend`, `npm test -- src/components/BookmarkDetail.test.tsx src/components/BookmarkDetail.escape.test.tsx src/components/ui/sidebar.mobile.test.tsx src/components/AppSidebar.test.tsx`, `npm run build`, `npm run docs:api:check` and `npm run check`, and verify all pass
