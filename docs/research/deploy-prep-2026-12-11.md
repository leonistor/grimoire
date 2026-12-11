# Deploy preparation — Grimoire to production — 2026-12-11

## State at writing

- Source: branch `verify/v1.6.0-lex`, `package.json` version `1.6.0`. The branch is pushed to `origin`; candidate tag `v1.6.0-lex.4` is being verified after two earlier tags were superseded by red release gates.
- Production: `server.parsedw.ink`, stack `grimoire`, image pinned in `/Users/leo/work/servers/stacks/grimoire/compose.yaml:24` to `ghcr.io/leonistor/grimoire:1.5.0-lex.1@sha256:66f12a9a715b816580195c239edcdf8298af3edc933ff3e461cb4c6a25253816`. Public URL `https://bookmarks.parsedw.ink`, bind `127.0.0.1:3210`, health `/health`.
- The delta below is the 29 commits from `v1.5.0-lex.1` to `8698330`, including the merge of upstream `v1.6.0`. The upstream release has its own long [changelog](../../CHANGELOG.md); this note lists what this fork added on top.

## Changelog for this deploy

**Search**
- `ac5ddb4` FTS5 indexes `url` and `domain` (migration `0029_fts_url_domain_columns.sql`); a search for `facet` now finds a bookmark whose only match is its URL. The earlier LIKE fallback was removed.

**AI summaries and tags**
- `13f3dd3` use page metadata (og/description, GitHub repo description) as the summary when it passes a quality gate, skipping the LLM call; prompt rewritten to `enrichment-v3` with a scrub for disclaimer phrasing.
- Prompt asks 3–6 active tags; write path caps at 10; fewer than 3 logs a warning and is still accepted (owner decision 2026-12-11).
- `bc702fd` the OpenRouter default model becomes `anthropic/claude-haiku-5.5:floor`, chosen from a $5-capped 100-bookmark comparison (97/100 successes, $0.03330, no caveat summaries; the cheaper ling candidate was 75/100). `0812f6e`/`26de9fb` add per-response cost metering; `scripts/enrichment-sample.ts` is a dev test harness, not a daemon setting.
- Measured evidence is in `docs/research/next-tasks-2026-12-11.md`.

**Bookmarks and import**
- `20c9f26` `PUT /bookmarks/:id` accepts `url`, guards duplicates, recomputes the domain and enqueues re-ingest; `b6f6f16` adds the inline URL editor in the detail sheet.
- `650bcb0` import accepts plain text and Markdown (`.md`/`.txt`): one URL per line, `[title](url)` links, bare domains, optional heading/`HD:` folder hints. It reuses the existing preview, duplicate policy and progress path. Generated API docs were updated from the daemon-owned contract.

**Vocabulary, categories, queue**
- `ffe85ba` capture/import no longer silently create categories; `65a6c91` prunes deprecated vocabulary links and caps merge suggestions.
- The 240 pending `merge_categories` suggestions were set to `rejected` on production earlier (audit trail kept). No new action is needed at deploy.
- The deprecated-link prune was applied to the **dev copy only** (2,257 attachments detached). Production still has them; see decisions below.

**UI**
- `e737abf` detail is a sheet at every breakpoint, with a category picker; the Domains sidebar section is gone (`/domains` remains route-only); square radius (`--radius`, `--radius-control`, `--radius-surface` all `0`; originals recorded in the review doc).

**CI and docs**
- `3d8313a`/`8698330` PR CI keeps fast checks; browser e2e and the network-backed dependency audit moved to the tag-triggered `Release Quality Gates` workflow. This matters for this deploy: **run that workflow on the release tag before pinning the image**.

## Production impact and risks

1. **Migrations run on first start of the new image.** Fork migrations `0025`–`0029` (including FTS rowid mapping and the new URL/domain FTS columns) are applied in place. A failed migration means the old image cannot simply be re-pinned; rollback is the captured data restore.
2. **Model config precedence.** `configuredLlmModel()` uses the stored `ai.openrouter.model` when present; the new code default only applies when it is unset. If production has an explicit `anthropic/claude-haiku-5.5`, deploying alone will **not** switch it to `:floor`. Verify on the target and decide whether to change it.
3. **Vocabulary prune is a data change** and was never applied to production. Dry-run first; applying detaches deprecated tag attachments from bookmarks (tag rows and classification evidence are kept).
4. **Capture/import behaviour changed** — unknown category names no longer create categories. Imports that relied on auto-created folders will need explicit remapping in the preview.
5. **UI changes are user-visible** (sheet detail, no Domains sidebar, square corners); user-facing copy was updated for the importer.

## Release steps — commands and runbooks

**Publish (requires your explicit push/tag words first; nothing is pushed now):**
```sh
cd /Users/leo/work/grimoire
git push origin verify/v1.6.0-lex
git tag v1.6.0-lex.4            # forks use the -lex.N shape so upstream tags cannot collide
git push origin v1.6.0-lex.4
```
The fork's `.github/workflows/docker-publish.yml` builds and pushes `ghcr.io/leonistor/grimoire:v1.6.0-lex.4` and creates the GitHub Release. `.github/workflows/quality-release.yml` runs `npm run check`, `npm run audit:production`, the demo smoke and both Playwright suites on that tag — all must be green.

**Deploy on the fleet** — `/Users/leo/work/servers/docs/runbooks/grimoire-access.md` § *Upgrades*, with BRIEF D2/D4 (repository is the guardrail; only reviewed deploy files execute; `parsedw` is internal, not the gated customer target):
```sh
cd /Users/leo/work/servers
sudo fleet-backup run                                   # snapshot first — migrations are in place
# edit stacks/grimoire/compose.yaml line 24: new tag AND its index digest
uv run pyinfra inventory.py deploy/stacks.py --limit server.parsedw.ink --yes
uv run pyinfra inventory.py deploy/imagewatch.py --limit server.parsedw.ink --yes
uv run pyinfra inventory.py deploy/watchdog.py --limit server.parsedw.ink --yes
```
Both `imagewatch.py` and `watchdog.py` are mandatory: the scan and the digest read different rendered scopes.

**Verify** — same runbook § *Verify it*: `/health` 200 unauthenticated, `/bookmarks` 401 without a session, passkey sign-in, a `full` token reads REST/MCP, prober up, `sudo cat /var/lib/fleet-backup/status.json` shows `ok` and includes `littleimp.db` + `media-cache`, then `uv run python observe.py server.parsedw.ink` and `uv run python drift.py`. Delete the snapshot after it has held for a day.

**Rollback** — runbook § *Rollback*: remove the route via `deploy/caddy.py`, stop the stack, keep captures, `restic restore <snapshot>`, `chown -R 999:999 /srv/tools/grimoire/data`, start, verify health. This is the rollback for a migration failure; re-pinning the old tag is not enough.

**Optional data step** — `grimoire vocabulary prune --dry-run`, then `--yes` only after approval:
```sh
sudo docker compose -f /srv/tools/grimoire/compose.yaml exec -T grimoire \
  sh -lc 'cd daemon && bun run cli vocabulary prune --dry-run'
```

## Deploy executed — 2026-12-11

- Candidate tag `v1.6.0-lex.4`, image `ghcr.io/leonistor/grimoire:1.6.0-lex.4@sha256:c3d3b580f7065997fbaf08044ce5086101d2a69a0136f4f4038f2b8ff13f5dee`. Release Quality Gates passed (4/4 jobs); the Docker publish needed three reruns because of transient Docker Hub 504s on `tonistiigi/binfmt`. Earlier `.1`, `.2` and `.3` tags were superseded by red mocked-e2e gates — `.2` fixed the mock daemon origin, `.4` added the missing `/auth/status` mock that a local daemon had been masking.
- Fleet: pre-change `fleet-backup run` returned `ok`; `stacks/grimoire/compose.yaml` pinned to the new tag and digest and committed in the servers repo as `c5d454d` (not pushed); `deploy/stacks.py`, `deploy/imagewatch.py` and `deploy/watchdog.py` applied to `server.parsedw.ink`.
- Runtime: container is `Up (healthy)` on the pinned digest; public `/health` returns 200 with version `1.6.0`, `/bookmarks` returns 401 unauthenticated; prober's last result for `bookmarks.parsedw.ink` is success at 20:36Z; `observe.py` and `drift.py` are clean.
- Config: production stored `ai.openrouter.model` was `anthropic/claude-haiku-5.5`; it is now `anthropic/claude-haiku-5.5:floor`, with a backup copy at `config.json.bak-20261211`, and the container was restarted. The code default alone would not have changed it.
- Vocabulary: dry run found 2,257 deprecated attachments; `--yes` detached 2,257; a second dry run reports 0.
- Residual: the owner confirmed the existing passkey login still works after the deploy, which matches the runbook (the signing key lives in `littleimp.db`, not in the container). A fresh `full`/`capture` token check still needs a token value. Keep the pre-change snapshot for a day, then delete it. The servers-repo pin commit remains unpushed.
- Review queue after deploy: 258 pending `merge_categories` rows created at 2026-12-11T14:50:10Z by the **old** image, confidence 0.0016–0.788 (average 0.29). They were set to `rejected` with `resolved_at`; the queue is now 0 pending (1 accepted, 520 rejected). The merge-confidence gate from `65a6c91` is an ancestor of the deployed tag, so the new image should not recreate them.

## Owner decisions (2026-12-11, Plannotator `pn-4a342b`)

1. Push the branch and tag `v1.6.0-lex.4` — approved.
2. Verify production's stored OpenRouter model, then change it to `anthropic/claude-haiku-5.5:floor` — approved.
3. Apply `vocabulary prune` to production after the snapshot — approved.
4. I run the fleet commands; the owner gave explicit words ("go ahead!") on that question.

No fleet command has been executed. `v1.6.0-lex.4` is the candidate tag; `.1` and `.2` remain published but are superseded.
