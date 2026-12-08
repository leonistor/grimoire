# Fork plan — Grimoire

Status: 2026-12-07. This is the fork's working plan, not upstream documentation. The private
workspace `CONTEXT.md` names (`../_project-work/grimoire/`) does not exist yet, so this file stays
at the repository root until the owner moves it.

The fork carries two independent streams: **access** (the app authenticates its own front door) and
**vocabulary** (the reason the fork exists). It is also the image the fleet deploys.

## Decisions, 2026-12-07

| Question | Decision |
|---|---|
| Where the app runs | `server.parsedw.ink`, as the fleet deployment `grimoire` naming `stack: grimoire`. Loopback `3210`, bind mount `/srv/tools/grimoire/data`, route `bookmarks.parsedw.ink`, probe `/health`. No relay, no tunnel. |
| Where auth lives | In this fork. Passkey + signed session cookie for the owner; an integration token for agents. No external verifier, no `forward_auth`. |
| Image | `ghcr.io/leonistor/grimoire`, published by this fork's release workflow; the fleet pins the digest. Nothing is built on a target. |
| Branches | `chore/baseline` from `v1.4.0` + `upstream/main`; `feat/access` and `feat/vocabulary` from it; one release tag when both are green. |
| Vocabulary design | `~/work/al-yo-bo`'s `active ⇄ deprecated` tags, a vocabulary classifier restricted to active tags, immutable `vocabulary_classification_runs` evidence. |
| Upstream | One issue or discussion with the measured case; no pull request. `CATCHUP.md` + the sync workflow keep the fork current. |
| Fleet change | `~/work/servers/openspec/changes/grimoire-access` owns deployment, route, captures, DNS, runbook, D57. |

## 1. Base (done)

```sh
gh repo fork goniszewski/grimoire --clone=false
git clone git@github.com:leonistor/grimoire.git ~/work/grimoire
cd ~/work/grimoire
git remote add upstream https://github.com/goniszewski/grimoire.git
git remote set-url --push upstream DISABLE
git fetch upstream --tags
git checkout -b feat/vocabulary v1.4.0
npm install
(cd daemon && bun install)
```

State: `chore/baseline` is `upstream/main` (`cd375db`) plus one commit, `65fb613 chore: unblock the
local quality gate`: npm 12 `allowScripts` for `esbuild` and `@swc/core`, and the Node 26 jsdom
`localStorage` binding in `src/test/setup.ts`. `feat/access` and `feat/vocabulary` both start from
it and carry no commits yet. `npm run check` passes with 406 frontend tests and 759 daemon tests.
OpenSpec 2.3.0 is initialized and `openspec/config.yaml` carries the fork context.

## 2. Access — branch `feat/access`

Goal: every request that reaches the daemon is authenticated except the health route, the auth
routes and the login page; the fleet route then trusts the upstream like it trusts `board`.

**Gate.** One Hono middleware registered before the route table. Public paths exactly:
`/health`, the auth endpoints (`/auth/*`) and the login page. Everything else requires a valid
session cookie or a valid integration token. A test enumerates `app.routes` and fails when a path is
neither public nor gated — that test is the guard against a route added later outside the gate.

**Passkey.** `@simplewebauthn/server` 14.1.0 with `@simplewebauthn/browser` 14.0.0 (confirmed).
RP ID `bookmarks.parsedw.ink`, origin `https://bookmarks.parsedw.ink`; registration happens once,
assertion is the login. Store the credential and signature counter in SQLite. Challenges and
ceremony state are short-lived signed cookies bound to the ceremony, never in a process-global.

**Session.** HMAC-signed cookie, `HttpOnly`, `Secure`, `SameSite=Lax`, 30 days. No session table:
the signature is the session. The signing key is generated on first start and stored in SQLite, so a
restore keeps it and a restart does not sign anyone out.

**Enrolment and recovery.** A one-time enrollment token, printed by a small CLI command or written
to a file the daemon refuses to start without; cleared on first registration. Recovery is
re-enrolment — there is no second factor and no password reset.

**Agents.** A valid integration token is accepted as the bearer under the gate; token management
requires a session. `full` tokens cover REST and MCP; `capture` tokens only cover the bookmarklet.
Revocation is the existing delete and takes effect immediately.

**CORS.** Keep the existing origin allowlist and browser-extension handling; the fleet compose sets
`CORS_ORIGINS=https://bookmarks.parsedw.ink`.

**Tests.** Signed-cookie verify/expiry/tamper; token accept/revoke; the route-enumeration test;
401 without a credential and 200 with one; `/health` 200 without. Manual smoke: container on
localhost (a secure context), `/health` 200, `/` login 200, `/bookmarks` 401, cookie 200, bearer
200, revoke 401.

**Docs.** Update `docs/06-remote-access.md` (it currently says "terminate auth at the proxy or VPN")
or add `docs/07-authentication.md`. Operator steps — enrolment, recovery, token mint/revoke, image
upgrade — live in the fleet's `docs/runbooks/grimoire-access.md`, not here.

**Order.** Gate + cookie/token first (testable without WebAuthn), then registration/assertion, then
the docs.

## 3. Vocabulary — branch `feat/vocabulary`

Unchanged from the original plan:

- `docs/VOCABULARY.md` — `tags.status` (`active ⇄ deprecated`), `vocabulary_classification_runs` as
  immutable evidence, enrichment that may only choose from the active vocabulary, and the backfill
  of the library's 1,064 stray tags. Keep the stage name `enrichment`; use `vocabulary
  classification` for the tag-selection act.
- Change surface: `daemon/src/ai/enrichment.ts` (prompt and persistence), one SQLite migration,
  `daemon/src/db/` repositories, the API contract for tag status.
- Copy `bbossa/grimoire`'s `.github/workflows/upstream-sync.yml` and `CATCHUP.md` as the template;
  do not copy his CVE overrides.

Verify with `npm run check` plus the vocabulary classification tests and a counted dry run of the
backfill.

## 4. Release and image

Change `docker-publish.yml` for the fork:

- `IMAGE: ghcr.io/leonistor/grimoire`; `permissions: packages: write`.
- Log in to `ghcr.io` with `${{ github.actor }}` / `${{ secrets.GITHUB_TOKEN }}`; drop the Docker Hub
  secrets.
- Do not move `latest`; tag a fork release with a semver prerelease (for example `v1.4.0-lex.1`) or
  run the workflow manually with a raw tag. The fleet pins the **digest**, so the tag's shape does
  not matter to the deployment. Each tag also creates a GitHub Release — the fleet's update watch
  reads releases, not image tags, and an empty releases list is reported as `unchecked`.
- Keep the upstream sync workflow out of the publish path.

Smoke the released image before handing it over: `/health` 200, `/` login 200, `/bookmarks` 401,
cookie 200 after enrolment, bearer 200, revoked bearer 401. Record the digest.

Released 2026-12-07 as tag `v1.4.0-lex.1` (branch `release/v1.4.0-lex.1`, run
[47896411955](https://github.com/leonistor/grimoire/actions/runs/47896411955)). Image
`ghcr.io/leonistor/grimoire:1.4.0-lex.1`, anonymously pullable, multi-arch index digest:

```text
sha256:a55e32e1374e6179ce1320325c58b84488793b76e0de78f1ad5fc6fc584cfcb5
```

Smoke on the published digest passed: `/health` 200 without a credential, `/login` shell 200,
`/bookmarks` 401, session 200 after passkey enrolment, minted bearer 200, revoked bearer 401.

Released 2026-12-08 as tag `v1.4.0-lex.2` (branch `release/v1.4.0-lex.2`, run
[48052961867](https://github.com/leonistor/grimoire/actions/runs/48052961867)). A rebuild of the
same 1.4.0 source for the fleet's imagewatch findings: the runtime stage now applies Debian
security upgrades at build, and the daemon's `cross-spawn` is 7.1.2. Image
`ghcr.io/leonistor/grimoire:1.4.0-lex.2`, anonymously pullable, multi-arch index digest:

```text
sha256:c81ac5acc7a9e19f2467339f2e7a30d0a039ab3484a1dcbbcda21d21cbf27cd1
```

Smoke on the published digest passed: `/health` 200, `/` and `/login` 200 as `text/html`,
`/bookmarks` 401 without a credential, the existing bearer 200, MCP `initialize` 200.

## 5. Fleet handoff (repository `~/work/servers`)

The change `grimoire-access` owns everything on the target; do not add a route, deployment or stack
in this repository. It has a fork-release prerequisite (task 1.1) and then declares:

- `DEPLOYMENTS["grimoire"]` on `server.parsedw.ink`, `stack: grimoire`, `DATA`, `DISPOSITIONS`;
- `stacks/grimoire/compose.yaml` with the pinned digest, `127.0.0.1:3210:3210`, `./data:/data`,
  `CORS_ORIGINS`, the container healthcheck, and a `PURPOSE` line;
- `BACKUP["grimoire"]`: `littleimp.db` as `sqlite`, `media-cache` as `files`;
- the route and `probe_path: /health`; the prober change; the runbook; D57; the gate.

Then the cutover: copy the trial's data from `intelnuc.lan` to `/srv/tools/grimoire/data`, converge
the stack, add the `A` record, enrol the passkey, mint the token, and only then stop and remove the
trial.

## 6. Upstream (unchanged)

Open one issue or discussion with the measured case — 27 curated tags became 1,091 in a single pass,
and the `active / deprecated` model is `~/work/al-yo-bo`'s — and let the maintainer decide. A cold PR
against a product decision he has not agreed to is what this avoids. Keep `CATCHUP.md` current and
never enable the upstream push URL.

## 7. Working rules

- One branch per stream from `chore/baseline`; never commit to `main`; commit prefixes (`feat:`,
  `fix:`, `docs:`).
- `npm run check` before any handoff; focused tests before a commit.
- No secrets, no release publishing and no task moves unless the owner asks.
- This file is the working plan and stays at the repository root until the owner moves it.
