# Spec Delta

## Purpose

Defines the single primary image a bookmark shows, with a predictable fallback order that distinguishes a rendered page capture from an OG preview and a built-in placeholder.

## ADDED Requirements

### Requirement: Primary image resolution

The UI SHALL resolve one primary image URL for every bookmark in this order: rendered page capture, then OG preview image, then the built-in placeholder at `placeholder.svg`. Collected page images MUST NOT be used as the primary image.

#### Scenario: Rendered capture exists
- **WHEN** a bookmark has a rendered page capture and an OG preview
- **THEN** the gallery and detail views show the rendered capture

#### Scenario: Only an OG preview exists
- **WHEN** a bookmark has no rendered capture but has an OG preview
- **THEN** the gallery and detail views show the OG preview

#### Scenario: No image exists
- **WHEN** a bookmark has neither a rendered capture nor an OG preview
- **THEN** the gallery and detail views show the built-in placeholder image

### Requirement: Collected images are removed

The daemon SHALL NOT create new `kind='image'` media rows. A one-time migration SHALL delete existing collected image rows and remove their cache files. The `images` field in `BookmarkMediaSet` SHALL remain present for compatibility and SHALL be empty.

#### Scenario: Normal ingest after the change
- **WHEN** a page contains extracted `<img>` candidates
- **THEN** no new `kind='image'` media row is stored for that bookmark

#### Scenario: Existing collected images
- **WHEN** the migration runs on a library with collected image rows
- **THEN** those rows and their cached files are removed while favicon, preview and rendered-capture media remain

### Requirement: Distinct capture provenance

The rendered page capture SHALL be exposed separately as `page_screenshot_url` on bookmarks and `page_screenshot` in `BookmarkMediaSet`. It MUST NOT overwrite or replace the OG `screenshot` field.

#### Scenario: Both images present
- **WHEN** a bookmark has both a rendered capture and an OG preview
- **THEN** the API returns both and the UI uses the rendered capture as the primary image

### Requirement: Capture remains on demand

Adding or reprocessing a bookmark SHALL NOT create a rendered page capture. A capture SHALL only be created by the explicit screenshot action.

#### Scenario: Ordinary bookmark add
- **WHEN** a bookmark is added through the normal add, capture, import or bookmarklet flow
- **THEN** no headless-browser capture is created for it
