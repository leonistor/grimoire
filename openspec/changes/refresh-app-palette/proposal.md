# Proposal

## Why

The current purple palette makes every primary action and pipeline badge look alike, and several light-theme status colors are weak. The owner reviewed three visual directions and picked the Neon palette: electric cyan for actions, magenta for accents, and distinct stage/status colors in both themes.

## What Changes

- Replace `--primary`, `--primary-foreground`, `--accent`, `--accent-foreground`, `--ring` and the matching `--sidebar-*` tokens with the Neon values in both themes.
- Replace the five `--pipeline-*` stage colors and the four status colors (`--info`, `--success`, `--warning`, `--knowledge`) with the Neon values in both themes.
- Keep the Balanced muted-foreground pair from `consolidate-ui-primitives`; this change does not touch muted text, backgrounds, surfaces, borders or typography.
- Verify contrast on every sampled pair and review light/dark screenshots before handoff.

## Capabilities

### New Capabilities
- `app-color-system`: the palette contract for controls, stage badges, status markers and their legibility in both themes.

### Modified Capabilities
- None.

## Impact

- `src/index.css` color token blocks only.
- No daemon, API, generated-doc or layout change.
- Depends on `consolidate-ui-primitives` for the Balanced muted text; apply that change first so the two changes do not edit the same token.
