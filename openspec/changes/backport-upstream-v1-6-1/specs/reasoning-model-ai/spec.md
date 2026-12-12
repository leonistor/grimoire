# Spec Delta

## Purpose

Defines connection testing and enrichment behaviour for reasoning models after
the selective upstream backport.

## ADDED Requirements

### Requirement: Connection test accepts reasoning models

The provider connection test SHALL succeed when the endpoint returns a completed
chat response whose text is empty because the model spent its token budget on
reasoning. It SHALL send one request only and SHALL explain HTTP 429 as rate
limiting in the Settings error.

#### Scenario: Reasoning model returns no text
- **WHEN** a connection test receives a completed response with empty content
- **THEN** the test succeeds without further requests

#### Scenario: Rate limited test
- **WHEN** the provider answers HTTP 429 during a connection test
- **THEN** the test sends one request and reports that the provider is rate limiting

### Requirement: Enrichment budgets for reasoning

Bookmark enrichment SHALL allow up to 4096 tokens and SHALL ask DeepSeek not to
think before categorising. The fork's usage metering and default model SHALL be
unchanged.

#### Scenario: DeepSeek enrichment
- **WHEN** enrichment runs with a DeepSeek model
- **THEN** the request disables thinking and keeps the fork's default model and usage reporting

### Requirement: Fork version

The fork's package, daemon package and lockfile versions SHALL be `1.6.1`, with
the README release badge and CHANGELOG reflecting that version.

#### Scenario: Version strings
- **WHEN** the version strings are read after this change
- **THEN** they report 1.6.1 and no tag or push was created by this change
