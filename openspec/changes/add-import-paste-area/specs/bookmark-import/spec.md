# Spec Delta

## Purpose

Lets a user bring a bookmark list into Grimoire by pasting text, preview the same result as a file import, and see why any line was skipped before committing.

## ADDED Requirements

### Requirement: Paste a bookmark list

The import UI SHALL offer a paste mode where the user can enter plain-text or Markdown bookmark lines. When the user previews pasted text, the system SHALL parse it with the same parser used for `.txt` files and SHALL NOT change the library before the user confirms the import.

#### Scenario: Preview pasted links
- **WHEN** a user pastes a list of URLs and requests a preview
- **THEN** the system shows the preview generated from that text and leaves the library unchanged

### Requirement: Skipped lines are explained

The preview SHALL show the parser's warnings, including the affected line numbers and reasons, for pasted lists and for file imports. Invalid lines MUST NOT prevent valid rows from being imported.

#### Scenario: Mixed valid and invalid lines
- **WHEN** a pasted list contains a valid URL and a non-http(s) line
- **THEN** the preview shows the valid row as importable and reports the invalid line with its reason

### Requirement: Paste state is isolated

Choosing a file, changing the paste text or closing the dialog SHALL invalidate the current pasted source and its preview so a later import cannot commit stale content.

#### Scenario: Text changed after preview
- **WHEN** the user edits pasted text after a preview and confirms an import
- **THEN** the system requires a fresh preview of the edited text before committing

#### Scenario: Reopening the dialog
- **WHEN** the import dialog is closed and opened again
- **THEN** no pasted text or paste-derived preview from the previous session is shown

### Requirement: File import unchanged

The existing file picker and drag-and-drop paths SHALL continue to work with the same formats, preview, duplicate policy and progress behavior.

#### Scenario: File import still works
- **WHEN** a user chooses a Netscape HTML or text file
- **THEN** the import proceeds exactly as before this change
