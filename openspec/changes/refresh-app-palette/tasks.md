# Tasks

## 1. Token replacement

- [x] 1.1 Replace the light and dark color tokens in `src/index.css` with the Neon values in `design.md`, and verify the diff touches only the listed primary/accent/ring/sidebar/pipeline/status groups and not `--muted-foreground`
- [x] 1.2 Run a one-off contrast check over the edited tokens for primary, accent, sidebar-accent and every pipeline badge pair, and verify all sampled pairs are at least 4.5:1 in both themes

## 2. Verification

- [x] 2.1 Capture light and dark screenshots of the library, a primary action and the pipeline badges with the Playwright browser, and verify both themes are inspected before handoff
- [x] 2.2 Run `npm run lint`, `npm run type-check:frontend` and `npm run build`, and verify all pass with no generated-doc change
