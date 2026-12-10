import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runLittleImpCli } from "../cli.js";
import { Config } from "../config.js";
import { closeDatabase, getDatabase } from "../db/database.js";
import { AuthRepository } from "../db/auth-repository.js";

type MutableConfig = {
  DATA_DIR: string;
  AUTH_ENROLLMENT_TOKEN_FILE: string;
  AUTH_ENROLLMENT_TOKEN: string;
  AUTH_REQUIRED: boolean;
};

describe("auth CLI", () => {
  let dir: string;
  const original = {
    DATA_DIR: Config.DATA_DIR,
    AUTH_ENROLLMENT_TOKEN_FILE: Config.AUTH_ENROLLMENT_TOKEN_FILE,
    AUTH_ENROLLMENT_TOKEN: Config.AUTH_ENROLLMENT_TOKEN,
    AUTH_REQUIRED: Config.AUTH_REQUIRED,
  };

  beforeEach(async () => {
    closeDatabase();
    dir = await mkdtemp(join(tmpdir(), "grimoire-cli-auth-"));
    const config = Config as unknown as MutableConfig;
    config.DATA_DIR = dir;
    config.AUTH_ENROLLMENT_TOKEN_FILE = join(dir, "enrollment-token");
    config.AUTH_ENROLLMENT_TOKEN = "";
    config.AUTH_REQUIRED = true;
  });

  afterEach(async () => {
    closeDatabase();
    Object.assign(Config, original);
    await rm(dir, { recursive: true, force: true });
  });

  async function run(args: string[]) {
    const lines: string[] = [];
    const code = await runLittleImpCli(args, {
      stdout: (line) => lines.push(line),
      stderr: (line) => lines.push(line),
    });
    return { code, output: lines.join("\n") };
  }

  it("reports status without exposing the enrolment token", async () => {
    const { code, output } = await run(["auth", "status", "--json"]);
    expect(code).toBe(0);
    const data = JSON.parse(output) as {
      auth_required: boolean;
      passkey_configured: boolean;
      enrollment_required: boolean;
      enrollment_token_file: string;
    };
    expect(data.auth_required).toBe(true);
    expect(data.passkey_configured).toBe(false);
    expect(data.enrollment_required).toBe(true);
    expect(data.enrollment_token_file).toBe(Config.AUTH_ENROLLMENT_TOKEN_FILE);
    expect(data).not.toHaveProperty("token");
    expect(data).not.toHaveProperty("enrollment_token");
  });

  it("refuses reset without --yes", async () => {
    const { code } = await run(["auth", "reset"]);
    expect(code).toBe(2);
    expect(existsSync(Config.AUTH_ENROLLMENT_TOKEN_FILE)).toBe(false);
  });

  it("resets passkeys, clears sessions and writes a new enrolment token", async () => {
    const db = getDatabase();
    const repo = new AuthRepository(db);
    repo.insertPasskey({
      credentialId: "credential-one",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
    });
    repo.createEnrollmentToken();
    closeDatabase();

    const { code, output } = await run(["auth", "reset", "--yes", "--json"]);
    expect(code).toBe(0);
    const result = JSON.parse(output) as {
      reset: boolean;
      passkeys_removed: number;
      enrollment_token_source: string;
      restart_required: boolean;
    };
    expect(result.reset).toBe(true);
    expect(result.passkeys_removed).toBe(1);
    expect(result.enrollment_token_source).toBe("file");
    expect(result.restart_required).toBe(true);
    expect(existsSync(Config.AUTH_ENROLLMENT_TOKEN_FILE)).toBe(true);

    const reopened = getDatabase();
    try {
      const after = new AuthRepository(reopened);
      expect(after.hasPasskey()).toBe(false);
      expect(after.hasEnrollmentToken()).toBe(true);
    } finally {
      closeDatabase();
    }
  });
});
