# Spec Delta

## Purpose

Lets the owner ask Grimoire to capture a real rendered image of one bookmark on demand, with provenance that keeps it separate from downloaded preview images.

## ADDED Requirements

### Requirement: On-demand page capture

The daemon SHALL provide an authenticated action that captures a rendered image of one existing bookmark's URL when the owner requests it. Capture MUST NOT run as part of normal fetch, reprocess or import jobs.

#### Scenario: Owner requests a capture
- **WHEN** an authenticated client requests a screenshot for an existing bookmark
- **THEN** the daemon navigates to that bookmark's URL in a headless browser and stores a rendered image

### Requirement: Capture target safety

Before navigation, the daemon SHALL validate the bookmark URL with the public HTTP URL guard and SHALL refuse private, loopback, credential-bearing and non-http(s) targets. Redirects to disallowed targets MUST be blocked before the page is rendered.

#### Scenario: Private target rejected
- **WHEN** the bookmark URL resolves to a private or loopback address
- **THEN** the daemon refuses the capture and stores nothing

#### Scenario: Redirect to a private target
- **WHEN** navigation redirects to a private or loopback address
- **THEN** the daemon aborts the capture and adds no media row or cache file

### Requirement: Distinct capture provenance

A successful capture SHALL be stored in the local media cache with a media kind distinct from favicon and OG image records. The stored record SHALL identify the source page URL and the capture method, and SHALL NOT replace an existing preview image.

#### Scenario: Capture stored beside an OG preview
- **WHEN** a capture succeeds for a bookmark that already has an OG preview image
- **THEN** both media records remain and the capture is distinguishable as a rendered page capture

### Requirement: Bounded capture

Each capture SHALL use a fixed viewport, a navigation timeout, a bounded redirect count and a maximum stored image size. A failed or timed-out capture SHALL report an error and MUST NOT leave a partial cache file or media row.

#### Scenario: Timeout leaves no artifact
- **WHEN** a page does not finish within the configured timeout
- **THEN** the daemon reports failure and no partial media row or cache file remains
