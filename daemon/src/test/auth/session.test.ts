import { afterEach, describe, expect, it } from "bun:test";
import type { Database } from "bun:sqlite";
import { AuthRepository } from "../../db/auth-repository.js";
import { SessionService } from "../../auth/session.js";
import { makeTestDb } from "../helpers/db.js";

describe("session service", () => {
  let db: Database;

  afterEach(() => {
    db?.close();
  });

  function makeSession(options: ConstructorParameters<typeof SessionService>[1] = {}) {
    db = makeTestDb();
    const repo = new AuthRepository(db);
    return { repo, sessions: new SessionService(repo, options) };
  }

  it("issues a session that verifies before expiry", () => {
    const { sessions } = makeSession({ now: () => 1_000_000, ttlSeconds: 60 });
    const token = sessions.issue();
    const payload = sessions.verify(token);

    expect(payload?.sub).toBe("owner");
    expect(payload?.exp).toBe(payload!.iat + 60);
  });

  it("rejects a tampered payload", () => {
    const { sessions } = makeSession({ now: () => 1_000_000 });
    const token = sessions.issue();
    const [version, payload, signature] = token.split(".");
    const tamperedPayload = `${payload.slice(0, -1)}${payload.endsWith("A") ? "B" : "A"}`;
    expect(sessions.verify(`${version}.${tamperedPayload}.${signature}`)).toBeNull();
  });

  it("rejects an expired session", () => {
    let now = 1_000_000;
    const { sessions } = makeSession({ now: () => now, ttlSeconds: 60 });
    const token = sessions.issue();

    now += 61_000;
    expect(sessions.verify(token)).toBeNull();
  });

  it("rejects a session signed with another database secret", () => {
    const first = makeSession({ now: () => 1_000_000 });
    const token = first.sessions.issue();
    first.sessions.verify(token);

    const secondDb = makeTestDb();
    try {
      const second = new SessionService(new AuthRepository(secondDb), {
        now: () => 1_000_000,
      });
      expect(second.verify(token)).toBeNull();
    } finally {
      secondDb.close();
    }
  });

  it("keeps the signing key across service instances", () => {
    const { sessions } = makeSession({ now: () => 1_000_000 });
    const token = sessions.issue();

    const restarted = new SessionService(new AuthRepository(db), {
      now: () => 1_000_000,
    });
    expect(restarted.verify(token)?.sub).toBe("owner");
  });

  it("uses secure, HttpOnly, Lax cookie options from the configured origin", () => {
    const { sessions } = makeSession({ secure: true, ttlSeconds: 90 });
    expect(sessions.cookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 90,
    });
  });
});
