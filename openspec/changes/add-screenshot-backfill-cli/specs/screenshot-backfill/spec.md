# Spec Delta

## Purpose

Lets the owner fill missing rendered screenshots explicitly and in bounded batches, without capturing automatically during normal ingest.

## ADDED Requirements

### Requirement: Bounded backfill command

The CLI SHALL provide a `bookmarks capture-missing` command that accepts `--limit`, defaults to a dry run, and requires `--yes` to perform captures. It SHALL select active bookmarks with no rendered capture, ordered by saved date descending.

#### Scenario: Dry run
- **WHEN** the owner runs `grimoire bookmarks capture-missing --limit 20` without `--yes`
- **THEN** the CLI lists the selected bookmarks and creates no captures

#### Scenario: Confirmed backfill
- **WHEN** the owner runs the same command with `--yes`
- **THEN** the CLI captures at most `--limit` bookmarks and reports each result

### Requirement: Already captured bookmarks are skipped

The backfill SHALL NOT request a capture for a bookmark that already has a rendered capture URL.

#### Scenario: Mixed library
- **WHEN** some selected bookmarks already have rendered captures
- **THEN** only bookmarks without one are sent to the capture action

### Requirement: Per-item failures do not abort the batch

A failed capture SHALL be reported with the bookmark ID and reason, and the command SHALL continue with the remaining bookmarks. Private or non-http(s) targets SHALL be refused by the existing capture guard.

#### Scenario: One private target
- **WHEN** a selected bookmark resolves to a private URL
- **THEN** that bookmark is reported as failed and the other captures continue

### Requirement: No automatic capture

The backfill command SHALL be the only batch capture path. Normal add, import and reprocess flows MUST NOT invoke it.

#### Scenario: Ordinary bookmark add
- **WHEN** a bookmark is added through the normal UI flow
- **THEN** no backfill command or browser capture is triggered
