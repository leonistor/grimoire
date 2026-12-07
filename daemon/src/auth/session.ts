import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context } from "hono";
import { Config } from "../config.js";
import { AuthRepository } from "../db/auth-repository.js";
import { signPayload, verifySignedPayload } from "./signed-token.js";

const OWNER_SUBJECT = "owner";

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

export interface SessionServiceOptions {
  ttlSeconds?: number;
  now?: () => number;
  secure?: boolean;
  cookieName?: string;
}

export class SessionService {
  private secret: Buffer | null = null;
  private readonly ttlSeconds: number;
  private readonly now: () => number;
  private readonly secure: boolean;
  readonly cookieName: string;

  constructor(private repo: AuthRepository, options: SessionServiceOptions = {}) {
    this.ttlSeconds = options.ttlSeconds ?? Config.AUTH_SESSION_DAYS * 24 * 60 * 60;
    this.now = options.now ?? Date.now;
    this.secure = options.secure ?? Config.AUTH_SECURE_COOKIE;
    this.cookieName = options.cookieName ?? Config.AUTH_COOKIE_NAME;
  }

  private getSecret(): Buffer {
    this.secret ??= this.repo.getOrCreateSessionSecret();
    return this.secret;
  }

  issue(subject = OWNER_SUBJECT): string {
    const issuedAt = Math.floor(this.now() / 1000);
    const payload: SessionPayload = {
      sub: subject,
      iat: issuedAt,
      exp: issuedAt + this.ttlSeconds,
    };
    return signPayload(payload, this.getSecret());
  }

  verify(token: string | undefined): SessionPayload | null {
    const record = verifySignedPayload<Partial<SessionPayload>>(token, this.getSecret());
    if (!record || typeof record !== "object") return null;
    if (typeof record.sub !== "string" || !record.sub) return null;
    if (typeof record.iat !== "number" || typeof record.exp !== "number") return null;

    const nowSeconds = Math.floor(this.now() / 1000);
    if (record.exp <= nowSeconds) return null;
    if (record.iat > nowSeconds + 60) return null;

    return { sub: record.sub, iat: record.iat, exp: record.exp };
  }

  read(c: Context): SessionPayload | null {
    return this.verify(getCookie(c, this.cookieName));
  }

  cookieOptions() {
    return {
      httpOnly: true,
      secure: this.secure,
      sameSite: "Lax" as const,
      path: "/",
      maxAge: this.ttlSeconds,
    };
  }

  set(c: Context): SessionPayload {
    const payload: SessionPayload = {
      sub: OWNER_SUBJECT,
      iat: Math.floor(this.now() / 1000),
      exp: Math.floor(this.now() / 1000) + this.ttlSeconds,
    };
    setCookie(c, this.cookieName, this.issue(), this.cookieOptions());
    return payload;
  }

  clear(c: Context): void {
    deleteCookie(c, this.cookieName, { path: "/" });
  }
}
