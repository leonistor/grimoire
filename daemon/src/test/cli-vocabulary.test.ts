import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const CLI_PATH = join(import.meta.dir, "..", "cli.ts");

interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

describe("vocabulary backfill CLI", () => {
  let dataDir: string;
  let keepFile: string;

  function runCli(args: string[]): CliResult {
    const proc = Bun.spawnSync(["bun", CLI_PATH, ...args], {
      env: { ...process.env, DATA_DIR: dataDir },
      stdout: "pipe",
      stderr: "pipe",
    });
    return {
      code: proc.exitCode ?? 1,
      stdout: proc.stdout.toString(),
      stderr: proc.stderr.toString(),
    };
  }

  function runJson(args: string[]): { code: number; data: Record<string, unknown>; stderr: string } {
    const result = runCli([...args, "--json"]);
    const lines = result.stdout.split(/\r?\n/);
    const start = lines.indexOf("{");
    const end = lines.lastIndexOf("}");
    const data =
      start !== -1 && end > start
        ? (JSON.parse(lines.slice(start, end + 1).join("\n")) as Record<string, unknown>)
        : {};
    return { code: result.code, data, stderr: result.stderr };
  }

  function openDb(): Database {
    return new Database(join(dataDir, "littleimp.db"));
  }

  function seedTags(): void {
    const db = openDb();
    try {
      db.run("INSERT INTO tags (id, name, status) VALUES ('t1', 'keep-one', 'active')");
      db.run("INSERT INTO tags (id, name, status) VALUES ('t2', 'stray', 'active')");
      db.run("INSERT INTO tags (id, name, status) VALUES ('t3', 'old', 'deprecated')");
    } finally {
      db.close();
    }
  }

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "grimoire-vocabulary-cli-"));
    keepFile = join(dataDir, "keep.txt");
    writeFileSync(keepFile, "# curated vocabulary\nkeep-one\n\nmissing-tag\n");

    // First invocation creates and migrates the isolated database.
    const init = runJson(["vocabulary", "backfill", "--keep", keepFile, "--dry-run"]);
    expect(init.code).toBe(0);
    expect(init.data.total).toBe(0);
    seedTags();
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("reports counts without writing in dry-run mode", () => {
    const result = runJson(["vocabulary", "backfill", "--keep", keepFile, "--dry-run"]);

    expect(result.code).toBe(0);
    expect(result.data).toMatchObject({
      dry_run: true,
      total: 3,
      kept: 1,
      deprecated: 2,
      unchanged: 2,
      changed: 1,
      missing: ["missing-tag"],
    });

    const db = openDb();
    try {
      const status = db
        .query<{ status: string }, []>("SELECT status FROM tags WHERE name = 'stray'")
        .get();
      expect(status?.status).toBe("active");
    } finally {
      db.close();
    }
  });

  it("applies the keep list and is idempotent", () => {
    const first = runJson(["vocabulary", "backfill", "--keep", keepFile, "--yes"]);
    expect(first.code).toBe(0);
    expect(first.data).toMatchObject({ dry_run: false, kept: 1, deprecated: 2, changed: 1 });

    const db = openDb();
    try {
      const rows = db
        .query<{ name: string; status: string }, []>("SELECT name, status FROM tags ORDER BY name")
        .all();
      expect(rows).toEqual([
        { name: "keep-one", status: "active" },
        { name: "old", status: "deprecated" },
        { name: "stray", status: "deprecated" },
      ]);
    } finally {
      db.close();
    }

    const second = runJson(["vocabulary", "backfill", "--keep", keepFile, "--yes"]);
    expect(second.code).toBe(0);
    expect(second.data).toMatchObject({ changed: 0, unchanged: 3 });
  });

  it("requires a keep file and an explicit mode", () => {
    expect(runCli(["vocabulary", "backfill"]).code).toBe(2);
    expect(runCli(["vocabulary", "backfill", "--keep", keepFile]).code).toBe(2);
    expect(
      runCli(["vocabulary", "backfill", "--keep", keepFile, "--dry-run", "--yes"]).code
    ).toBe(2);
  });
});
