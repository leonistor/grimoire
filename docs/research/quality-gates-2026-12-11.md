# Quality gates: where they run and what to move — 2026-12-11

## Evidence

| Surface | What actually runs | Trigger |
|---|---|---|
| `.husky/pre-commit` | `npm run check:fast` — lint, frontend + daemon type-check, unit tests, daemon tests, doc links, task board, production dependency audit | Every local commit |
| `package.json:22-23` | `check` = release metadata + `check:fast` + API docs drift + production build. `check:fast` does **not** include `test:e2e`, `test:e2e:demo` or `test:e2e:real` | — |
| `.github/workflows/quality.yml` | `quality` (`npm run check`), `dependency-audit`, `demo`, `e2e-real-daemon`, `e2e-mocked`, plus a path-gated `homebrew` job | Every pull request **and** every push to `main` |
| `docs/04-development.md:138-153` | Already describes the browser e2e jobs as a **release** check, and says most of the rest is enforced by CI on every PR | Documentation |
| `docs/security-audit-exceptions.json` | 24 reviewed exceptions, owner `goniszewski`, review date `2027-05-29`. Introduced by `cbe6844 chore(security): gate production dependency audits in CI with reviewed exceptions (TASK-137)` | Local pre-commit and CI `dependency-audit` |

So the local commit hook is not what runs e2e. The heavy gate is the `quality.yml` workflow on pull requests and `main` pushes. The audit exceptions are a separate consequence of putting `audit:production` on the every-commit path: that command runs `npm audit` and `bun audit` over the network and fails on any finding not registered in the file, so the registry has to live in the repository — including the published remote.

Nothing was pushed in this session: the remote GitHub state is unchanged from before this work. The exceptions file was already in the fork's history.

## Conflict to resolve

The docs say e2e is a release check; the workflow says it is a PR check. Whichever way this goes, one of the two should change. Browsers, a real daemon and a built demo make the `demo`, `e2e-real-daemon` and `e2e-mocked` jobs the expensive part of CI (Chromium install, multi-job setup) and they do not need to run for a docs-only or small frontend change.

## Owner decision (2026-12-11)

Option **B** — split fast and release gates. The owner agreed with the recommendation in Plannotator (`pn-f2074d`). Implementation: remove `audit:production` from `check:fast`, keep PR CI to the fast `quality` job, and move the three browser jobs plus the dependency audit into a tag-triggered release workflow. The exceptions registry stays in the repo but stops blocking ordinary commits.

## Options

**A — leave it.** Every PR pays for three browser jobs and every commit pays for a network audit. No changes; lowest immediate effort.

**B — split fast and release gates (recommended).**
- Keep pre-commit as lint + type-check + unit/daemon tests + doc links + task board; remove `audit:production` from `check:fast`.
- Keep PR CI to `quality` (without the e2e jobs) and a cheap dependency-audit job only if the owner wants PR-level security signal.
- Move `demo`, `e2e-real-daemon` and `e2e-mocked` to a release-only path: either a new `quality-release.yml` triggered by `push.tags: ["v*"]` and `workflow_dispatch` with a ref, or the same jobs in `quality.yml` behind a tag trigger. Run `npm run check` there too.
- Keep `audit:production` and its exceptions registry at release time only, with the owner reviewing the registry before a release. The file stays in the repo, but it stops blocking ordinary commits.
- Update `docs/04-development.md` to name the release workflow explicitly.

**C — move only e2e.** Move the three browser jobs to release, leave `audit:production` in `check:fast` and in PR CI. Smallest diff; commits still need network and the exceptions registry.

**D — remove the exceptions by fixing dependencies.** Update the dev/build toolchain until `npm audit --omit=dev` and both `bun audit` runs are clean, then delete the registry. This is a dependency change with lockfile churn, needs a separate owner pick on versions, and may be impossible for the affected toolchain paths at current versions. It is the only option that actually removes the exceptions from the published repo.

## Trade-offs

| | A | B | C | D |
|---|---|---|---|---|
| Cost per PR | high | low | low | low |
| Local commit speed | ~100 s + network audit | ~100 s, offline | ~100 s + network audit | ~100 s + network audit |
| Security signal before release | yes | at release only | yes | yes |
| Exceptions in published repo | yes | yes (release-only) | yes | no |
| Risk of late discovery | low | e2e failures found at release | e2e failures found at release | low |
| Scope | none | two workflows + package.json + docs | one workflow + docs | dependency updates |

## Decisions needed

1. Which scope: A, B, C or D?
2. What does "exceptions added there" mean — the published `security-audit-exceptions.json` registry, CI skip/condition exceptions, or both?
3. If B or C: should the dependency audit still run on pull requests, or only at release?
4. If D is wanted: should I first investigate whether the current toolchain can be updated cleanly, without changing any versions yet?
