# Design

## Context

`src/index.css` defines light and dark HSL token blocks. `--primary` currently drives every action and focus ring, while the five `--pipeline-*` colors are close in hue and the light-theme status colors are muted. The owner reviewed three visual directions with screenshots and picked Neon. The Balanced muted-foreground values are owned by `consolidate-ui-primitives` and must not be edited here.

## Goals / Non-Goals

**Goals:**
- Give actions, accents, stages and statuses distinct roles in both themes.
- Keep every sampled foreground/background pair at WCAG AA or better.
- Land as a token-only change that is easy to review and revert.

**Non-Goals:**
- No typography, spacing, radius, background, surface or border changes.
- No component or layout changes.
- No change to `--muted-foreground`.

## Decisions

- **Neon, not a component-by-component restyle.** Change the shared tokens once so buttons, rings, chips, badges and status markers all follow the same system. Rejected: Tailwind class rewrites in each component (large diff, drifts from theme tokens).
- **Light actions are dark, dark actions are bright.** Cyan `hsl(187 90% 27%)` with near-white text in light mode; cyan `hsl(187 90% 60%)` with near-black text in dark mode. Measured foreground contrast: 5.20:1 and 11.69:1.
- **Magenta accents and tinted sidebar accents.** Accent is `hsl(320 85% 41%)` light / `hsl(320 85% 65%)` dark; sidebar accent uses a soft magenta surface (`320 70% 94%` light, `320 40% 20%` dark) with high-contrast text (7.42:1 and 5.62:1). Rejected: using the raw accent as a sidebar fill (too strong for dense navigation).
- **Separate stage hues.** Saved green, fetched teal/blue, extracted violet, ai-enriched magenta, indexed olive. The values are tuned against the badge's 15%-tinted background, not the bare page background, so every badge reaches AA (≥4.6:1 in the measurement). Rejected: keeping the current near-purple stage family (the reason the badges are hard to scan).
- **Status colors follow their meaning.** Info blue, success green, warning amber, knowledge teal, with light and dark variants chosen for visibility.

Token values to apply:

| Token group | Light | Dark |
| --- | --- | --- |
| `--primary` / `--ring` | `187 90% 27%` | `187 90% 60%` |
| `--primary-foreground` | `225 20% 98%` | `225 24% 8%` |
| `--accent` | `320 85% 41%` | `320 85% 65%` |
| `--accent-foreground` | `225 20% 98%` | `225 24% 8%` |
| `--sidebar-primary` / `--sidebar-ring` | `187 90% 27%` | `187 90% 60%` |
| `--sidebar-primary-foreground` | `225 20% 98%` | `225 24% 8%` |
| `--sidebar-accent` | `320 70% 94%` | `320 40% 20%` |
| `--sidebar-accent-foreground` | `320 85% 30%` | `320 85% 72%` |
| `--pipeline-saved` | `150 65% 26%` | `150 65% 38%` |
| `--pipeline-fetched` | `190 75% 28%` | `190 75% 40%` |
| `--pipeline-extracted` | `265 80% 54%` | `265 80% 69%` |
| `--pipeline-ai-enriched` | `320 85% 38%` | `320 85% 59%` |
| `--pipeline-indexed` | `90 60% 26%` | `90 60% 38%` |
| `--info` | `215 85% 45%` | `215 85% 58%` |
| `--success` | `150 65% 28%` | `150 65% 37%` |
| `--warning` | `40 90% 29%` | `40 90% 49%` |
| `--knowledge` | `190 75% 30%` | `190 75% 45%` |

## Risks / Trade-offs

- [Neon is high-energy and may fatigue some users] → Keep saturation in the action and accent colors only; stage/status colors stay restrained and AA-safe.
- [Light stage badges use dark tints] → Check contrast after the token edit rather than trusting the earlier mock.
- [Sidebar tokens can drift from the main palette] → Update the matching `--sidebar-*` values in the same edit.

## Migration Plan

Token-only frontend change; no data or API migration. Roll back by reverting the commit. Apply after `consolidate-ui-primitives` so the Balanced muted text is already in place.

## Open Questions

None. The owner picked Neon from the three visual proposals.
