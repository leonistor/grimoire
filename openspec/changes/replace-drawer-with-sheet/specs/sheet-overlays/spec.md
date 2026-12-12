# Spec Delta

## Purpose

Defines the side-panel overlays after the owner's correction: bookmark detail and
mobile navigation use the shadcn Sheet primitive, with no vaul Drawer left in the
application.

## ADDED Requirements

### Requirement: Bookmark detail is a Sheet

Bookmark detail SHALL render as a `Sheet` from the right edge at every breakpoint,
with full height and an accessible `SheetTitle`. Inline editors for title, URL,
category and notes SHALL remain inside that Sheet.

#### Scenario: Desktop detail edit
- **WHEN** a user opens a bookmark at a desktop viewport and edits its title
- **THEN** the edit happens inside a right-hand Sheet and the library stays visible beside it

#### Scenario: Narrow detail edit
- **WHEN** a user opens a bookmark at a narrow viewport and edits its URL
- **THEN** the same Sheet component is used, with no swipe-gesture Drawer

### Requirement: Mobile navigation is a Sheet

Narrow-viewport navigation SHALL render as a left-hand `Sheet`. Escape, backdrop
dismissal and the close control SHALL close it and restore page scrolling.

#### Scenario: Escape closes navigation
- **WHEN** the mobile navigation Sheet is open and the user presses Escape
- **THEN** the Sheet closes and the page can scroll again

### Requirement: Escape preserves inline edits

An active inline editor inside the detail Sheet SHALL cancel its own edit on the
first Escape; a second Escape SHALL close the Sheet.

#### Scenario: Inline edit stays open
- **WHEN** an inline editor is active and the user presses Escape
- **THEN** the edit is cancelled and the detail Sheet stays open

### Requirement: No Drawer ships

The application SHALL NOT import or ship the vaul Drawer primitive. The `vaul`
dependency SHALL be removed once no source file imports it.

#### Scenario: Overlay sources
- **WHEN** the frontend source is searched for Drawer imports
- **THEN** none remain, and `package.json` no longer declares `vaul`

### Requirement: Existing visual decisions preserved

Sheet surfaces SHALL keep the signed-off square corners, with no rounded corners
introduced by the restored primitive. The palette tokens from
`refresh-app-palette` and the muted-foreground values from
`consolidate-ui-primitives` SHALL NOT change.

#### Scenario: Sheet corners
- **WHEN** a Sheet is open at any breakpoint
- **THEN** its visible corners are square, consistent with `--radius: 0`

