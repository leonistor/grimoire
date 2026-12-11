# Removing inherited Homebrew machinery from the fork — 2026-12-11

## What actually failed

Both GitHub emails report the same thing, and neither is a code failure:

| Run | Result | Cause |
|---|---|---|
| `main` Quality Gates (`48874768316`) | failed | `Homebrew tap and install smoke test` — "The job was not acquired by Runner of type hosted even after multiple attempts" |
| `verify/v1.6.0-lex` Quality Gates (`48873801737`) | failed | same message, after 15 minutes |

Every other job passed on both runs: `Lint, types, unit tests, docs, build`, `Detect packaging changes`, and on PR #2 the required check was green. The Homebrew job never reached its first step, so the two red gates say nothing about the deployed code.

## Why the fork runs it at all

`.github/workflows/quality.yml:49-111` carries an upstream job that builds a release-candidate archive, prepares `Formula/grimoire.rb`, and runs `scripts/homebrew-smoke.sh` on `macos-latest`. The comment says macOS minutes bill about 10× Linux, so a cheap Linux `changes` job decides when to run it — on every main push and on PRs touching packaging files. Our `package.json` edit matched that filter.

This fork publishes only a Docker image and a GitHub Release (`.github/workflows/docker-publish.yml:1-8,70-82`); the GitHub Release has no archive assets. The Homebrew tap is `goniszewski/grimoire` — upstream's. The fork neither publishes nor tests a Homebrew path, so the job is pure inherited cost and noise.

## Scope options

**A — remove the CI jobs only (recommended first).** Delete the `changes` and `homebrew` jobs from `quality.yml`. The workflow then runs only the fast Linux `quality` job; both red gates go green on the next run. No product code, scripts or docs change. Smallest possible diff and reversible.

**B — purge the Homebrew machinery from the fork.** In addition to A:
- delete `Formula/grimoire.rb`, `Formula/release.json`, `scripts/homebrew-smoke.sh`, `scripts/homebrew-smoke.test.ts`, `scripts/homebrew-formula.test.ts`;
- remove `test:homebrew`, `test:homebrew:published` and `release:formula:prepare` from `package.json`;
- rewrite `scripts/release-metadata.ts` so `checkReleaseMetadata()` no longer reads `Formula/release.json` or `Formula/grimoire.rb` (lines 105, 110, 123-142), and trim `scripts/release-metadata.test.ts` accordingly;
- update Homebrew claims and commands in `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/03-using-grimoire.md`, `docs/04-development.md`, `docs/05-install-without-docker.md`, `docs/faq.md`;
- decide separately whether `install.sh`, `scripts/package-release.ts`, `scripts/release-packager.ts`, `scripts/release-artifacts-validator.ts` and `scripts/installed-app-smoke.ts` should also go — they are upstream archive tooling that the fork's Docker-only release does not use, but removing them is a larger release-path change.

B must keep `npm run check` green: it calls `release:metadata:check`, and `docs:links:check` will catch links left pointing at deleted files.

**C — A plus script deletion, docs left as historical upstream text.** Less work but leaves README and devdocs advertising a path the fork does not offer. Not recommended.

## Trade-offs

| | A | B | C |
|---|---|---|---|
| Fixes red gates immediately | yes | yes | yes |
| Removes misleading Homebrew docs | no | yes | no |
| Risk to build/check gates | none | moderate; needs full `check:fast` and docs-link revalidation | low |
| Upstream catch-up can reintroduce it | yes | yes | yes |
| Scope | one workflow file | ~15 files | ~10 files |

Whichever scope is chosen, add a keep-out note to `CATCHUP.md`: future upstream merges will bring the Homebrew job and files back, and they should be dropped again during the fork's forward-merge step.

## Recommendation

Do **A now** to clear the two red gates, then **B** as its own commit with full validation. Keep the upstream archive/installer scripts out of this pass unless you also want to stop publishing signed native archives — that is a separate release decision.

## Decisions needed

1. Approve A now — remove the `changes` and `homebrew` jobs from `quality.yml`?
2. Do you want B as well, in the same pass or a separate commit?
3. Should the upstream native-archive/installer scripts be removed too, or left for a later release-path decision?
4. Add the `CATCHUP.md` keep-out note as part of this work?
