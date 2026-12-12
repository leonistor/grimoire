# Spec Delta

## Purpose

Defines a coherent color system for actions, accents, pipeline stages and status markers so each has a distinct role and remains legible in both themes.

## ADDED Requirements

### Requirement: Primary and accent colors

The system SHALL use the Neon primary and accent values for actions, focus rings and accent chips. Primary and accent foregrounds SHALL meet WCAG AA contrast in both themes.

#### Scenario: Light theme actions
- **WHEN** a primary action or accent chip is rendered in the light theme
- **THEN** its foreground text has at least 4.5:1 contrast against its fill

#### Scenario: Dark theme actions
- **WHEN** a primary action or accent chip is rendered in the dark theme
- **THEN** its foreground text has at least 4.5:1 contrast against its fill

### Requirement: Distinct pipeline stages

Each pipeline stage SHALL have its own Neon color, and stage badge text SHALL meet WCAG AA contrast against its tinted background in both themes.

#### Scenario: Stage badges in light theme
- **WHEN** all five pipeline stage badges are rendered in the light theme
- **THEN** each badge's text has at least 4.5:1 contrast against its tinted background

#### Scenario: Stage badges in dark theme
- **WHEN** all five pipeline stage badges are rendered in the dark theme
- **THEN** each badge's text has at least 4.5:1 contrast against its tinted background

### Requirement: Status markers

The four status colors SHALL be distinct from one another and SHALL remain visible on the application background in both themes.

#### Scenario: Status markers rendered
- **WHEN** info, success, warning and knowledge markers are shown
- **THEN** each marker is distinguishable from the others and from the background

### Requirement: Palette scope

This palette SHALL NOT change backgrounds, surfaces, borders, muted text, typography or spacing. Muted foreground MUST remain at the Balanced values set by `consolidate-ui-primitives`.

#### Scenario: Token diff scope
- **WHEN** the palette refresh is applied
- **THEN** the only CSS custom properties changed are the action, accent, ring, sidebar, pipeline and status colors
