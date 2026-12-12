import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Config } from "../config.js";
import { closeDatabase, getDatabase } from "../db/database.js";
import { runLittleImpCli } from "../cli.js";

describe("bookmarks screenshot CLI", () => {
  it("lists the screenshot command in help", async () => {
    const lines: string[] = [];
    const code = await runLittleImpCli(["bookmarks", "--help"], {
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    });

    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("grimoire bookmarks screenshot <id>");
  });

  it("reports an unknown bookmark id from the daemon", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          type: "https://littleimp.app/problems/not-found",
          title: "Not Found",
          status: 404,
          detail: "Bookmark not found",
        }),
        { status: 404, headers: { "content-type": "application/problem+json" } }
      )
    );
    const lines: string[] = [];
    const code = await runLittleImpCli(["bookmarks", "screenshot", "missing"], {
      env: { LITTLEIMP_DAEMON_URL: "http://127.0.0.1:3210" },
      fetch: fetchMock as unknown as typeof fetch,
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    });

    expect(code).toBe(1);
    expect(lines.join("\n")).toContain("Bookmark not found");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:3210/bookmarks/missing/screenshot",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("bookmarks capture-missing CLI", () => {
  const originalDataDir = Config.DATA_DIR;
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "little-imp-backfill-"));
    (Config as { DATA_DIR: string }).DATA_DIR = dataDir;
    const db = getDatabase();
    db.run(
      "INSERT INTO bookmarks (id, url, domain, created_at) VALUES ('bm-1', 'https://one.example.com', 'one.example.com', '2026-01-01T00:00:00Z')"
    );
    db.run(
      "INSERT INTO bookmarks (id, url, domain, created_at) VALUES ('bm-2', 'https://two.example.com', 'two.example.com', '2026-01-02T00:00:00Z')"
    );
    db.run(
      "INSERT INTO bookmarks (id, url, domain, created_at) VALUES ('bm-3', 'https://three.example.com', 'three.example.com', '2026-01-03T00:00:00Z')"
    );
    db.run("UPDATE bookmarks SET page_screenshot_url = '/media/existing' WHERE id = 'bm-1'");
    closeDatabase();
  });

  afterEach(async () => {
    (Config as { DATA_DIR: string }).DATA_DIR = originalDataDir;
    await rm(dataDir, { recursive: true, force: true });
  });

  it("dry runs without capture calls", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const lines: string[] = [];
    const code = await runLittleImpCli(["bookmarks", "capture-missing", "--limit", "20"], {
      env: { LITTLEIMP_DAEMON_URL: "http://127.0.0.1:3210" },
      fetch: fetchMock as unknown as typeof fetch,
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    });

    expect(code).toBe(0);
    expect(lines.join("\n")).toContain("bm-2");
    expect(lines.join("\n")).not.toContain("bm-1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("captures only missing bookmarks and continues on failure", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).includes("/bm-3/")) {
        return new Response(JSON.stringify({ detail: "Bookmark not found" }), {
          status: 404,
          headers: { "content-type": "application/problem+json" },
        });
      }
      return new Response(JSON.stringify({ data: { media_id: "m-2", url: "/media/m-2" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const lines: string[] = [];
    const code = await runLittleImpCli(["bookmarks", "capture-missing", "--yes", "--limit", "5"], {
      env: { LITTLEIMP_DAEMON_URL: "http://127.0.0.1:3210" },
      fetch: fetchMock as unknown as typeof fetch,
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    });

    expect(code).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lines.join("\n")).toContain("Captured 1/2; failed 1");
  });
});
