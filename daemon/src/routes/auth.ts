import { Hono, type Context } from "hono";
import type { Database } from "bun:sqlite";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { Config } from "../config.js";
import { AuthRepository } from "../db/auth-repository.js";
import { CeremonyService } from "../auth/ceremony.js";
import {
  credentialIdFromResponse,
  defaultPasskeyVerifiers,
  parseTransports,
  type PasskeyVerifiers,
} from "../auth/webauthn.js";
import { clearEnrollmentTokenFile } from "../auth/enrollment.js";
import type { SessionService } from "../auth/session.js";

interface AuthRouteDeps {
  db: Database;
  sessions: SessionService;
  required: boolean;
  verifiers?: PasskeyVerifiers;
  enrollmentTokenFile?: string;
}

const MAX_PASSKEY_NAME_LENGTH = 120;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function problem(
  c: Context,
  status: 400 | 401 | 409 | 415 | 422,
  title: string,
  detail?: string
) {
  return c.json(
    {
      type: `https://littleimp.app/problems/${title.toLowerCase().replace(/\s+/g, "-")}`,
      title,
      status,
      detail,
    },
    status,
    { "Content-Type": "application/problem+json" }
  );
}

async function readJsonObject(c: Context): Promise<Record<string, unknown> | Response> {
  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return problem(c, 415, "Unsupported Media Type", "Request body must use application/json");
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return problem(c, 400, "Bad Request", "Request body must be valid JSON");
  }

  if (!isRecord(body)) {
    return problem(c, 422, "Unprocessable Entity", "Request body must be a JSON object");
  }
  return body;
}

function passkeyName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_PASSKEY_NAME_LENGTH) : null;
}

function passkeyCredentials(repo: AuthRepository) {
  return repo.listPasskeys().map((row) => ({
    id: row.credential_id,
    transports: parseTransports(row.transports),
  }));
}

export function createAuthRoute(deps: AuthRouteDeps): Hono {
  const router = new Hono();
  const repo = new AuthRepository(deps.db);
  const ceremony = new CeremonyService(repo);
  const verifiers = deps.verifiers ?? defaultPasskeyVerifiers;
  const enrollmentTokenFile =
    deps.enrollmentTokenFile ?? Config.AUTH_ENROLLMENT_TOKEN_FILE;

  // Public: the login page uses this to choose setup, sign-in or the app.
  router.get("/auth/status", (c) => {
    const hasPasskey = repo.hasPasskey();
    const authenticated = !deps.required || deps.sessions.read(c) !== null;
    return c.json({
      data: {
        required: deps.required,
        authenticated,
        passkey_configured: hasPasskey,
        enrollment_required: deps.required && !hasPasskey,
      },
    });
  });

  // Public and idempotent: clearing a missing cookie is harmless.
  router.post("/auth/logout", (c) => {
    deps.sessions.clear(c);
    return c.json({ data: { ok: true } });
  });

  router.post("/auth/webauthn/registration/options", async (c) => {
    const body = await readJsonObject(c);
    if (body instanceof Response) return body;

    if (repo.hasPasskey()) {
      return problem(c, 409, "Conflict", "A passkey is already configured");
    }

    const token = body.token;
    if (typeof token !== "string" || !token) {
      return problem(c, 422, "Unprocessable Entity", "`token` is required");
    }
    if (!repo.verifyEnrollmentToken(token)) {
      return problem(c, 401, "Unauthorized", "The enrolment token is invalid");
    }

    const options = await generateRegistrationOptions({
      rpName: "Grimoire",
      rpID: Config.WEBAUTHN_RP_ID,
      userID: Buffer.from(repo.getOrCreateOwnerUserId(), "base64url"),
      userName: "owner",
      userDisplayName: "Grimoire owner",
      attestationType: "none",
      excludeCredentials: passkeyCredentials(repo),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    ceremony.set(c, "registration", options.challenge);
    return c.json({ data: options });
  });

  router.post("/auth/webauthn/registration/verify", async (c) => {
    const body = await readJsonObject(c);
    if (body instanceof Response) return body;

    const challenge = ceremony.read(c);
    if (!challenge || challenge.type !== "registration") {
      return problem(c, 401, "Unauthorized", "The registration ceremony is missing or expired");
    }
    if (repo.hasPasskey()) {
      return problem(c, 409, "Conflict", "A passkey is already configured");
    }
    if (!isRecord(body.credential)) {
      return problem(c, 422, "Unprocessable Entity", "`credential` is required");
    }

    let result;
    try {
      result = await verifiers.verifyRegistration({
        response: body.credential as unknown as RegistrationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: Config.PUBLIC_ORIGIN,
        expectedRPID: Config.WEBAUTHN_RP_ID,
        requireUserVerification: false,
      });
    } catch {
      return problem(c, 401, "Unauthorized", "The registration response could not be verified");
    }

    if (!result.verified) {
      return problem(c, 401, "Unauthorized", "The registration response was not verified");
    }

    const credential = result.registrationInfo.credential;
    try {
      repo.insertPasskey({
        credentialId: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        transports: credential.transports,
        name: passkeyName(body.name),
      });
    } catch {
      return problem(c, 409, "Conflict", "This credential is already registered");
    }

    repo.clearEnrollmentToken();
    clearEnrollmentTokenFile(enrollmentTokenFile);
    ceremony.clear(c);
    deps.sessions.set(c);
    return c.json({ data: { verified: true } });
  });

  router.post("/auth/webauthn/authentication/options", async (c) => {
    const passkeys = repo.listPasskeys();
    if (passkeys.length === 0) {
      return problem(c, 409, "Conflict", "No passkey is configured");
    }

    const options = await generateAuthenticationOptions({
      rpID: Config.WEBAUTHN_RP_ID,
      allowCredentials: passkeys.map((row) => ({
        id: row.credential_id,
        transports: parseTransports(row.transports),
      })),
      userVerification: "preferred",
    });

    ceremony.set(c, "authentication", options.challenge);
    return c.json({ data: options });
  });

  router.post("/auth/webauthn/authentication/verify", async (c) => {
    const body = await readJsonObject(c);
    if (body instanceof Response) return body;

    const challenge = ceremony.read(c);
    if (!challenge || challenge.type !== "authentication") {
      return problem(c, 401, "Unauthorized", "The authentication ceremony is missing or expired");
    }

    const credentialId = credentialIdFromResponse(body.credential);
    if (!credentialId) {
      return problem(c, 422, "Unprocessable Entity", "`credential.id` is required");
    }

    const passkey = repo.findPasskeyByCredentialId(credentialId);
    if (!passkey) {
      return problem(c, 401, "Unauthorized", "The credential is not registered");
    }

    let result;
    try {
      result = await verifiers.verifyAuthentication({
        response: body.credential as unknown as AuthenticationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: Config.PUBLIC_ORIGIN,
        expectedRPID: Config.WEBAUTHN_RP_ID,
        credential: {
          id: passkey.credential_id,
          publicKey: passkey.public_key as Uint8Array<ArrayBuffer>,
          counter: passkey.counter,
          transports: parseTransports(passkey.transports),
        },
        requireUserVerification: false,
      });
    } catch {
      return problem(c, 401, "Unauthorized", "The authentication response could not be verified");
    }

    if (!result.verified) {
      return problem(c, 401, "Unauthorized", "The authentication response was not verified");
    }

    repo.updatePasskeyCounter(passkey.id, result.authenticationInfo.newCounter);
    ceremony.clear(c);
    deps.sessions.set(c);
    return c.json({ data: { verified: true } });
  });

  return router;
}
