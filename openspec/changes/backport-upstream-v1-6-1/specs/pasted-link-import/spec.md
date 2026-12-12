# Spec Delta

## Purpose

Defines how the Add dialog turns pasted link lists into bookmark entries.

## ADDED Requirements

### Requirement: Safari Copy Links paste

The Add dialog SHALL parse pasted text with a helper that treats a non-URL line
directly above a URL as a title and skips it. URLs on one line SHALL all be kept,
and skipped-title count SHALL be reported to the user after saving.

#### Scenario: Titles above links are skipped
- **WHEN** the user pastes a Safari Copy Links list with titles above URLs
- **THEN** only the URLs are saved and the confirmation reports how many title lines were skipped

#### Scenario: Ordinary lists still work
- **WHEN** the user pastes a plain list of URLs, including several on one line
- **THEN** every URL is kept and no titles are reported

### Requirement: Invalid entries remain visible

Lines that are not titles SHALL be kept so the existing validation can report
them as invalid rather than silently dropping them.

#### Scenario: Non-title non-link line
- **WHEN** the user pastes a line that is neither a URL nor a title above one
- **THEN** it is passed to validation and reported as invalid
