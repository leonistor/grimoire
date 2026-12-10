import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApp } from "../../server.js";
import { JobQueue } from "../../queue.js";
import { makeTestDb } from "../helpers/db.js";
import { AuthRepository } from "../../db/auth-repository.js";
import type { PasskeyVerifiers } from "../../auth/webauthn.js";
import type {
  VerifiedAuthenticationResponse,
  VerifiedRegistrationResponse,
} from "@simplewebauthn/server";

function cookieValue(response: Response, name: string): string | null {
  const raw = response.headers.get("set-cookie");
  if (!raw) return null;
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1] ?? null;
}

function fakeVerifiers(overrides: Partial<PasskeyVerifiers> = {}): PasskeyVerifiers {
  return {
    verifyRegistration: async () =>
      ({
        verified: true,
        registrationInfo: {
          fmt: "none",
          aaguid: "00000000-0000-0000-0000-000000000000",
          credential: {
            id: "credential-one",
            publicKey: new Uint8Array([1, 2, 3, 4]),
            counter: 0,
            transports: ["internal"],
          },
          credentialType: "public-key",
          attestationObject: new Uint8Array(),
          userVerified: true,
          credentialDeviceType: "singleDevice",
          credentialBackedUp: false,
          origin: "http://localhost:3210",
        },
      }) as VerifiedRegistrationResponse,
    verifyAuthentication: async () =>
      ({
        verified: true,
        authenticationInfo: {
          credentialID: "credential-one",
          newCounter: 5,
          userVerified: true,
          credentialDeviceType: "singleDevice",
          credentialBackedUp: false,
          origin: "http://localhost:3210",
          rpID: "localhost",
        },
      }) as VerifiedAuthenticationResponse,
    ...overrides,
  };
}

describe("passkey authentication", () => {
  let db: Database;
  let tokenFile: string;
  let app: ReturnType<typeof createApp>;
  let repo: AuthRepository;
  let enrollmentToken: string;

  beforeEach(async () => {
    db = makeTestDb();
    repo = new AuthRepository(db);
    enrollmentToken = repo.createEnrollmentToken();
    tokenFile = join(await mkdtemp(join(tmpdir(), "grimoire-auth-")), "enrollment-token");
    await writeFile(tokenFile, `${enrollmentToken}\n`);

    app = createApp({
      db,
      queue: new JobQueue(db),
      startTime: new Date(),
      version: "0.0.0-test",
      staticDir: false,
      authRequired: true,
      webauthn: fakeVerifiers(),
      enrollmentTokenFile: tokenFile,
    });
  });

  afterEach(async () => {
    db.close();
    await rm(tokenFile, { force: true });
  });

  async function registrationOptions(token = enrollmentToken) {
    return app.request("/auth/webauthn/registration/options", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  }

  async function authenticate() {
    const options = await app.request("/auth/webauthn/authentication/options", {
      method: "POST",
    });
    const ceremony = cookieValue(options, "grimoire_webauthn");
    expect(ceremony).toBeTruthy();
    return app.request("/auth/webauthn/authentication/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `grimoire_webauthn=${ceremony}`,
      },
      body: JSON.stringify({ credential: { id: "credential-one" } }),
    });
  }

  it("rejects registration options without the enrolment token", async () => {
    const res = await registrationOptions("wrong");
    expect(res.status).toBe(401);
  });

  it("enrols a passkey, clears the token and issues a session", async () => {
    const options = await registrationOptions();
    expect(options.status).toBe(200);
    const optionsBody = (await options.json()) as { data: { challenge: string } };
    expect(optionsBody.data.challenge).toBeTruthy();

    const ceremony = cookieValue(options, "grimoire_webauthn");
    expect(ceremony).toBeTruthy();

    const verify = await app.request("/auth/webauthn/registration/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `grimoire_webauthn=${ceremony}`,
      },
      body: JSON.stringify({
        credential: { id: "credential-one" },
        name: "MacBook",
      }),
    });
    expect(verify.status).toBe(200);

    expect(repo.hasPasskey()).toBe(true);
    expect(repo.listPasskeys()[0]?.name).toBe("MacBook");
    expect(repo.hasEnrollmentToken()).toBe(false);
    await expect(readFile(tokenFile, "utf8")).rejects.toThrow();

    const session = cookieValue(verify, "grimoire_session");
    expect(session).toBeTruthy();
    const bookmarks = await app.request("/bookmarks", {
      headers: { Cookie: `grimoire_session=${session}` },
    });
    expect(bookmarks.status).toBe(200);

    const second = await registrationOptions();
    expect(second.status).toBe(409);
  });

  it("rejects a registration verification without the ceremony cookie", async () => {
    const verify = await app.request("/auth/webauthn/registration/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: { id: "credential-one" } }),
    });
    expect(verify.status).toBe(401);
  });

  it("does not enrol when verification fails", async () => {
    const appRejecting = createApp({
      db,
      queue: new JobQueue(db),
      startTime: new Date(),
      version: "0.0.0-test",
      staticDir: false,
      authRequired: true,
      webauthn: fakeVerifiers({
        verifyRegistration: async () => ({ verified: false }) as VerifiedRegistrationResponse,
      }),
      enrollmentTokenFile: tokenFile,
    });

    const options = await appRejecting.request("/auth/webauthn/registration/options", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: enrollmentToken }),
    });
    const ceremony = cookieValue(options, "grimoire_webauthn");
    const verify = await appRejecting.request("/auth/webauthn/registration/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `grimoire_webauthn=${ceremony}`,
      },
      body: JSON.stringify({ credential: { id: "credential-one" } }),
    });

    expect(verify.status).toBe(401);
    expect(repo.hasPasskey()).toBe(false);
  });

  it("authenticates a stored passkey and updates the counter", async () => {
    repo.insertPasskey({
      credentialId: "credential-one",
      publicKey: new Uint8Array([1, 2, 3, 4]),
      counter: 1,
      transports: ["internal"],
      name: "MacBook",
    });

    const verify = await authenticate();
    expect(verify.status).toBe(200);
    expect(repo.findPasskeyByCredentialId("credential-one")?.counter).toBe(5);

    const session = cookieValue(verify, "grimoire_session");
    const bookmarks = await app.request("/bookmarks", {
      headers: { Cookie: `grimoire_session=${session}` },
    });
    expect(bookmarks.status).toBe(200);
  });

  it("rejects authentication options without a configured passkey", async () => {
    const res = await app.request("/auth/webauthn/authentication/options", {
      method: "POST",
    });
    expect(res.status).toBe(409);
  });

  it("rejects an unknown credential", async () => {
    repo.insertPasskey({
      credentialId: "credential-one",
      publicKey: new Uint8Array([1, 2, 3, 4]),
      counter: 0,
    });

    const options = await app.request("/auth/webauthn/authentication/options", {
      method: "POST",
    });
    const ceremony = cookieValue(options, "grimoire_webauthn");
    const verify = await app.request("/auth/webauthn/authentication/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `grimoire_webauthn=${ceremony}`,
      },
      body: JSON.stringify({ credential: { id: "unknown" } }),
    });

    expect(verify.status).toBe(401);
  });
});
