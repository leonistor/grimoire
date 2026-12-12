# Tasks

## 1. Overlay consolidation

- [x] 1.1 Replace the Sheet branch in `src/components/ui/sidebar.tsx` with Drawer primitives, delete `src/components/ui/sheet.tsx`, and verify `grep -r "components/ui/sheet" src` finds no importer and `npm run type-check:frontend` passes
- [x] 1.2 Keep the existing Radix scroll-lock compensation working for vaul and verify a focused frontend test shows the mobile navigation closing on Escape and the page scrolling again afterwards
- [x] 1.3 Preserve BookmarkDetail's inline-edit Escape behavior and verify `npm test -- src/components/BookmarkDetail.escape.test.tsx` still passes

## 2. Pruning and CSS tokens

- [x] 2.1 Delete the 19 unused primitives named in `design.md` and verify `npm run lint`, `npm run type-check:frontend` and `npm run build` pass with no missing imports
- [x] 2.2 Set `DrawerContent` to `rounded-t-none` and its handle to `rounded-none`, and verify narrow and desktop screenshots show square overlay corners
- [x] 2.3 Apply the Balanced muted-foreground pair (`hsl(230 12% 44%)` light, `hsl(220 12% 62%)` dark), and verify measured contrast is 5.17:1 and 6.65:1 with no other palette token changed

## 3. Integration

- [x] 3.1 Run `npm test -- src/components/AppSidebar.test.tsx src/components/BookmarkDetail.test.tsx`, `npm run lint`, `npm run type-check:frontend` and `npm run build`, and verify all pass
- [x] 3.2 Capture before/after screenshots of the library and mobile navigation with the Playwright browser and verify the images are inspected before handoff
