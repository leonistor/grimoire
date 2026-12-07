# tag-vocabulary Specification

## Purpose

Keeps the tag vocabulary intentional by giving every tag an active or deprecated lifecycle, restricting automatic tag selection to active tags, and preserving each classification decision as immutable evidence.

## Requirements

### Requirement: Tag status lifecycle

Every tag SHALL have a status of `active` or `deprecated`, defaulting to `active` for new tags. Tag read responses SHALL include the status, and the tags API SHALL allow changing it. Deprecating a tag MUST NOT detach it from bookmarks or delete its history.

#### Scenario: A new tag starts active

- **WHEN** a caller creates a tag through `POST /tags`
- **THEN** the response contains `status: "active"` and the tag is eligible for classification

#### Scenario: Deprecating and reactivating a tag

- **WHEN** a caller sends `PUT /tags/:id` with `status: "deprecated"` and later with `status: "active"`
- **THEN** the tag reports the new status each time and its bookmark associations are unchanged

#### Scenario: Invalid status is rejected

- **WHEN** a caller sends `PUT /tags/:id` with a status other than `active` or `deprecated`
- **THEN** the daemon answers 422 and the tag keeps its current status

### Requirement: Enrichment classifies against the active vocabulary

The enrichment stage SHALL offer only currently active tag names to the model and SHALL persist only returned names that are active at write time. Enrichment MUST NOT create tags; returned names outside the active vocabulary are dropped.

#### Scenario: Invented tag is dropped

- **WHEN** the model returns a tag name that no active tag matches
- **THEN** no tag is attached for that name and no tag row is created

#### Scenario: Deprecated tag is not selected

- **WHEN** the model returns a tag name that exists only as a deprecated tag
- **THEN** the tag is not attached to the bookmark

#### Scenario: Active tag is attached

- **WHEN** the model returns a tag name that matches an active tag
- **THEN** that tag is attached to the bookmark

#### Scenario: Empty active vocabulary

- **WHEN** the library has no active tags
- **THEN** enrichment completes with no tags attached and no tag rows created

### Requirement: Classification runs are immutable evidence

Each enrichment that selects tags SHALL append one `vocabulary_classification_runs` row containing the bookmark, model, prompt version, the active candidates offered, the selected tag names, the rejected tag names, and the confidence. An existing run MUST NOT be updated or deleted by the application, and the database MUST reject updates to these rows.

#### Scenario: A run records the decision

- **WHEN** enrichment selects tags for a bookmark
- **THEN** one run row records the offered candidates, the selected names, the rejected names, the model, the prompt version and the confidence

#### Scenario: Re-running enriches evidence instead of overwriting it

- **WHEN** enrichment runs again for the same bookmark
- **THEN** a second run row is appended and the first row is unchanged

#### Scenario: Updates are rejected

- **WHEN** an update is issued against a `vocabulary_classification_runs` row
- **THEN** the database aborts the statement

### Requirement: Automatic tag paths never create vocabulary

Automatic pipeline paths, including enrichment and extraction-derived tags, SHALL NOT create tags; they may attach only existing active tags. Explicit user actions, including the tags API, bookmark edits, capture, import and legacy migration, MAY create tags, and those tags start `active`.

#### Scenario: Extraction drops an unknown tag

- **WHEN** extraction derives a tag name that matches no active tag
- **THEN** no tag row is created and the bookmark gets no such tag

#### Scenario: Explicit capture creates a tag

- **WHEN** a capture request supplies a new tag name
- **THEN** the tag is created with `status: "active"` and attached to the bookmark

### Requirement: Vocabulary backfill

The `grimoire vocabulary backfill` command SHALL accept a keep file listing tag names. A dry run SHALL report counts without writing. A writing run SHALL require `--yes`, set the listed tags `active`, set every other tag `deprecated`, report keep names that match no tag, and be idempotent.

#### Scenario: Dry run reports without writing

- **WHEN** the command runs with `--dry-run` against a database
- **THEN** it prints total, kept, deprecated and missing counts and changes no tag status

#### Scenario: Backfill applies the keep list

- **WHEN** the command runs with `--yes` and a keep file
- **THEN** every listed tag is `active`, every other tag is `deprecated`, and no tag or bookmark association is deleted

#### Scenario: Missing names are reported

- **WHEN** a keep-file name matches no tag
- **THEN** the output lists that name as missing and the run still applies the names that matched

#### Scenario: Backfill is idempotent

- **WHEN** the command runs twice with the same keep file
- **THEN** the second run reports the same counts and changes no rows
