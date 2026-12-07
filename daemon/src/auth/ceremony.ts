import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context } from "hono";
import { Config } from "../config.js";
import { AuthRepository } from "../db/auth-repository.js";
import { signPayload, verifySignedPayload } from "./signed-token.js";

export type CeremonyType = "registration" | "authentication";

export interface CeremonyPayload {
  type: CeremonyType;
  challenge: string;
  exp: number;
}

const CEREMONY_COOKIE = "grimoire_webauthn";
const CEREMONY_TTL_SECONDS = 5 * 60;

export class CeremonyService {
  private secret: Buffer | null = null;
  private readonly now: () => number;

  constructor(private repo: AuthRepository, options: { now?: () => number } = {}) {
    this.now = options.now ?? Date.now;
  }

  private getSecret(): Buffer {
    this.secret ??= this.repo.getOrCreateSessionSecret();
    return this.secret;
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: Config.AUTH_SECURE_COOKIE,
      sameSite: "Lax" as const,
      path: "/",
      maxAge: CEREMONY_TTL_SECONDS,
    };
  }

  set(c: Context, type: CeremonyType, challenge: string): void {
    const payload: CeremonyPayload = {
      type,
      challenge,
      exp: Math.floor(this.now() / 1000) + CEREMONY_TTL_SECONDS,
    };
    setCookie(c, CEREMONY_COOKIE, signPayload(payload, this.getSecret()), this.cookieOptions());
  }

  read(c: Context): CeremonyPayload | null {
    const payload = verifySignedPayload<CeremonyPayload>(
      getCookie(c, CEREMONY_COOKIE),
      this.getSecret()
    );
    if (!payload) return null;
    if (payload.type !== "registration" && payload.type !== "authentication") return null;
    if (typeof payload.challenge !== "string" || !payload.challenge) return null;
    if (typeof payload.exp !== "number" || payload.exp <= Math.floor(this.now() / 1000)) return null;
    return payload;
  }

  clear(c: Context): void {
    deleteCookie(c, CEREMONY_COOKIE, { path: "/" });
  }
}
