# Spec Delta

## Purpose

Keeps mobile navigation in a single overlay primitive with predictable dismissal, square surfaces and secondary text that remains legible in both themes.

## ADDED Requirements

### Requirement: Single overlay primitive

The mobile navigation SHALL open as a Drawer. The application SHALL NOT import or ship the Sheet primitive; all overlay surfaces that present navigation or bookmark detail SHALL use Drawer.

#### Scenario: Mobile navigation opens
- **WHEN** a user opens navigation at a narrow viewport
- **THEN** the app renders a Drawer and no Sheet component is used

### Requirement: Dismissal parity

Closing the mobile navigation by Escape, backdrop dismissal or the ordinary close control SHALL restore the previous navigation state without leaving the page scroll-locked. Inline editors inside the bookmark detail Drawer SHALL still cancel their own edit on Escape before the Drawer closes.

#### Scenario: Escape closes navigation
- **WHEN** the mobile navigation Drawer is open and the user presses Escape
- **THEN** the Drawer closes and the page can scroll again

#### Scenario: Inline edit keeps the detail Drawer open
- **WHEN** an inline editor in bookmark detail is active and the user presses Escape
- **THEN** the edit is cancelled and the detail Drawer stays open

### Requirement: Square overlay surfaces

Overlay surfaces SHALL follow the application's square-radius token. The Drawer content and its handle SHALL NOT introduce rounded corners that conflict with that token.

#### Scenario: Drawer corners
- **WHEN** a Drawer is open at any breakpoint
- **THEN** its visible corners are square, consistent with `--radius: 0`

### Requirement: Legible secondary text

Muted foreground text on the application background SHALL meet WCAG AA contrast (at least 4.5:1) in both light and dark themes.

#### Scenario: Light theme muted text
- **WHEN** muted text is rendered on the light application background
- **THEN** its measured contrast ratio is at least 4.5:1

#### Scenario: Dark theme muted text
- **WHEN** muted text is rendered on the dark application background
- **THEN** its measured contrast ratio is at least 4.5:1
