import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Database } from "bun:sqlite";
import { createApp } from "../../server.js";
import { JobQueue } from "../../queue.js";
import { makeTestDb } from "../helpers/db.js";
import { sessionCookie } from "../helpers/auth.js";
import { IntegrationTokenRepository } from "../../db/integration-token-repository.js";
import { isPublicPath } from "../../auth/paths.js";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

function appWithAuth(db: Database, authRequired = true) {
  return createApp({
    db,
    queue: new JobQueue(db),
    startTime: new Date(),
    version: "0.0.0-test",
    staticDir: false,
    authRequired,
  });
}

function bearer(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

describe("credential gate", () => {
  let db: Database;

  beforeEach(() => {
    db = makeTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it("keeps health and auth status public", async () => {
    const app = appWithAuth(db);

    const health = await app.request("/health");
    expect(health.status).toBe(200);

    const status = await app.request("/auth/status");
    expect(status.status).toBe(200);
    const body = (await status.json()) as {
      data: { required: boolean; authenticated: boolean; passkey_configured: boolean };
    };
    expect(body.data.required).toBe(true);
    expect(body.data.authenticated).toBe(false);
    expect(body.data.passkey_configured).toBe(false);
  });

  it("rejects a data route without a credential", async () => {
    const app = appWithAuth(db);
    const res = await app.request("/bookmarks");

    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("accepts a valid session and reports it on auth status", async () => {
    const app = appWithAuth(db);
    const cookie = sessionCookie(db);

    const bookmarks = await app.request("/bookmarks", { headers: { Cookie: cookie } });
    expect(bookmarks.status).toBe(200);

    const status = await app.request("/auth/status", { headers: { Cookie: cookie } });
    const body = (await status.json()) as { data: { authenticated: boolean } };
    expect(body.data.authenticated).toBe(true);
  });

  it("accepts a valid full bearer and rejects a revoked one", async () => {
    const app = appWithAuth(db);
    const repo = new IntegrationTokenRepository(db);
    const created = repo.create("API client", "full");

    const valid = await app.request("/bookmarks", { headers: bearer(created.token) });
    expect(valid.status).toBe(200);

    repo.revoke(created.record.id);
    const revoked = await app.request("/bookmarks", { headers: bearer(created.token) });
    expect(revoked.status).toBe(401);
  });

  it("limits a capture token to the capture route", async () => {
    const app = appWithAuth(db);
    const repo = new IntegrationTokenRepository(db);
    const capture = repo.create("Bookmarklet", "capture");

    const bookmarks = await app.request("/bookmarks", { headers: bearer(capture.token) });
    expect(bookmarks.status).toBe(401);

    const captured = await app.request("/capture", {
      method: "POST",
      headers: { ...bearer(capture.token), "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com/capture-scope" }),
    });
    expect(captured.status).toBe(201);
  });

  it("requires a session, not a bearer, to mint a token", async () => {
    const app = appWithAuth(db);
    const repo = new IntegrationTokenRepository(db);
    const full = repo.create("API client", "full");

    const withBearer = await app.request("/integration-tokens", {
      method: "POST",
      headers: { ...bearer(full.token), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nope" }),
    });
    expect(withBearer.status).toBe(401);

    const withSession = await app.request("/integration-tokens", {
      method: "POST",
      headers: {
        Cookie: sessionCookie(db),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Owner minted" }),
    });
    expect(withSession.status).toBe(201);
    const body = (await withSession.json()) as { data: { record: { scope: string } } };
    expect(body.data.record.scope).toBe("full");
  });

  it("serves the SPA shell for an unauthenticated HTML navigation", async () => {
    const staticDir = await mkdtemp(join(tmpdir(), "grimoire-access-shell-"));
    await mkdir(join(staticDir, "assets"));
    await writeFile(
      join(staticDir, "index.html"),
      '<!doctype html><html><body><div id="root"></div></body></html>'
    );
    await writeFile(join(staticDir, "assets", "app.js"), "console.log('app');");

    try {
      const app = createApp({
        db,
        queue: new JobQueue(db),
        startTime: new Date(),
        version: "0.0.0-test",
        staticDir,
        authRequired: true,
      });

      const shell = await app.request("/settings", { headers: { Accept: "text/html" } });
      expect(shell.status).toBe(200);
      expect(shell.headers.get("content-type")).toContain("text/html");
      expect(await shell.text()).toContain('<div id="root"></div>');

      const api = await app.request("/settings");
      expect(api.status).toBe(401);

      const asset = await app.request("/assets/app.js");
      expect(asset.status).toBe(200);
    } finally {
      await rm(staticDir, { recursive: true, force: true });
    }
  });

  it("allows credentialed CORS from the configured loopback origin", async () => {
    const app = appWithAuth(db);
    const res = await app.request("/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://127.0.0.1:3210",
        "Access-Control-Request-Method": "GET",
      },
    });

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("reports auth disabled as authenticated and not required", async () => {
    const app = appWithAuth(db, false);
    const status = await app.request("/auth/status");
    const body = (await status.json()) as {
      data: { required: boolean; authenticated: boolean };
    };

    expect(body.data.required).toBe(false);
    expect(body.data.authenticated).toBe(true);
  });

  it("creates scoped tokens and rejects an unknown scope", async () => {
    const app = appWithAuth(db);
    const cookie = sessionCookie(db);

    const capture = await app.request("/integration-tokens", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bookmarklet", scope: "capture" }),
    });
    expect(capture.status).toBe(201);
    const captureBody = (await capture.json()) as {
      data: { record: { scope: string }; token: string };
    };
    expect(captureBody.data.record.scope).toBe("capture");

    const mcp = await app.request("/mcp", {
      method: "POST",
      headers: bearer(captureBody.data.token),
    });
    expect(mcp.status).toBe(401);

    const invalid = await app.request("/integration-tokens", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bad", scope: "read" }),
    });
    expect(invalid.status).toBe(422);
  });

  it("rejects a malformed bearer even when a session is present", async () => {
    const app = appWithAuth(db);
    const res = await app.request("/bookmarks", {
      headers: {
        Cookie: sessionCookie(db),
        Authorization: "NotBearer nope",
      },
    });
    expect(res.status).toBe(401);
  });

  it("allows local token creation when authentication is disabled", async () => {
    const app = appWithAuth(db, false);
    const res = await app.request("/integration-tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Local dev" }),
    });
    expect(res.status).toBe(201);
  });

  it("clears the cookie on logout", async () => {
    const app = appWithAuth(db);
    const res = await app.request("/auth/logout", {
      method: "POST",
      headers: { Cookie: sessionCookie(db) },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("leaves local mode tokenless but still rejects a presented bad bearer", async () => {
    const app = appWithAuth(db, false);

    expect((await app.request("/bookmarks")).status).toBe(200);
    const bad = await app.request("/bookmarks", { headers: bearer("limp_it_invalid") });
    expect(bad.status).toBe(401);
  });

  it("gates every registered non-public route", async () => {
    const app = appWithAuth(db);
    const tested: string[] = [];

    for (const route of app.routes) {
      const path = route.path.replace(/\/:[^/]+/g, "/test").replace(/\*/g, "taxonomy");
      if (isPublicPath(path)) continue;
      if (path === "/" || path.includes("*")) continue;

      const method = route.method === "ALL" ? "GET" : route.method;
      const res = await app.request(path, { method });
      expect({ path, method, status: res.status }).toEqual({
        path,
        method,
        status: 401,
      });
      tested.push(`${method} ${path}`);
    }

    expect(tested.length).toBeGreaterThan(20);
  });
});
