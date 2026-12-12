# Tasks

## 1. Frontend URL handling

- [x] 1.1 Change `normaliseDaemonMediaUrl` in `src/lib/media-url.ts` to return `/media/...` paths unchanged while keeping `data:image/...` and same-origin absolute URLs, and verify unit tests cover relative, same-origin absolute, external and credentialed inputs
- [x] 1.2 Add a Vite `server.proxy` entry for `/media` targeting `VITE_DAEMON_URL` with a loopback default, and verify a Playwright load from `http://localhost:8080/` shows a cached rendered capture with `naturalWidth > 0`

## 2. Verification and docs

- [x] 2.1 Document the dev media proxy in `docs/04-development.md`, and verify `npm run docs:links:check` passes
- [x] 2.2 Run `npm run lint`, `npm run type-check:frontend`, `npm test -- src/lib/media-url.test.ts` and `npm run build`, and verify all pass
- [x] 2.3 Confirm the daemon-served origin `http://127.0.0.1:3210/` still shows the same media, and verify no daemon security-header or API-contract change was introduced
