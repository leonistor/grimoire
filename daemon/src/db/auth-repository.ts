import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Database } from "bun:sqlite";

export interface AuthStateRow {
  key: string;
  value: string;
  created_at: string;
}

export interface WebAuthnCredentialRow {
  id: string;
  credential_id: string;
  public_key: Uint8Array;
  counter: number;
  transports: string | null;
  name: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface NewWebAuthnCredential {
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
  transports?: string[] | null;
  name?: string | null;
}

const SESSION_SECRET_KEY = "session_secret";
const OWNER_USER_ID_KEY = "owner_user_id";
const ENROLLMENT_TOKEN_HASH_KEY = "enrollment_token_hash";

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function sameHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

export class AuthRepository {
  constructor(private db: Database) {}

  getState(key: string): string | null {
    const row = this.db
      .query<AuthStateRow, [string]>("SELECT * FROM auth_state WHERE key = ?")
      .get(key);
    return row?.value ?? null;
  }

  setState(key: string, value: string): void {
    this.db.run(
      `INSERT INTO auth_state (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value]
    );
  }

  deleteState(key: string): void {
    this.db.run("DELETE FROM auth_state WHERE key = ?", [key]);
  }

  /** Session signing secret: 32 random bytes, stable across restarts. */
  getOrCreateSessionSecret(): Buffer {
    const existing = this.getState(SESSION_SECRET_KEY);
    if (existing) {
      const decoded = Buffer.from(existing, "base64url");
      if (decoded.length === 32) return decoded;
    }
    const secret = randomBytes(32);
    this.setState(SESSION_SECRET_KEY, secret.toString("base64url"));
    return secret;
  }

  /** Stable WebAuthn user ID for the single owner. */
  getOrCreateOwnerUserId(): string {
    const existing = this.getState(OWNER_USER_ID_KEY);
    if (existing) return existing;
    const id = randomBytes(16).toString("base64url");
    this.setState(OWNER_USER_ID_KEY, id);
    return id;
  }

  countPasskeys(): number {
    const row = this.db
      .query<{ count: number }, []>("SELECT COUNT(*) AS count FROM webauthn_credentials")
      .get();
    return row?.count ?? 0;
  }

  hasPasskey(): boolean {
    return this.countPasskeys() > 0;
  }

  listPasskeys(): WebAuthnCredentialRow[] {
    return this.db
      .query<WebAuthnCredentialRow, []>(
        "SELECT * FROM webauthn_credentials ORDER BY created_at"
      )
      .all();
  }

  findPasskeyByCredentialId(credentialId: string): WebAuthnCredentialRow | null {
    return (
      this.db
        .query<WebAuthnCredentialRow, [string]>(
          "SELECT * FROM webauthn_credentials WHERE credential_id = ?"
        )
        .get(credentialId) ?? null
    );
  }

  insertPasskey(input: NewWebAuthnCredential): WebAuthnCredentialRow {
    const row = this.db
      .query<
        WebAuthnCredentialRow,
        [string, Uint8Array, number, string | null, string | null]
      >(
        `INSERT INTO webauthn_credentials
           (credential_id, public_key, counter, transports, name)
         VALUES (?, ?, ?, ?, ?)
         RETURNING *`
      )
      .get(
        input.credentialId,
        input.publicKey,
        input.counter,
        input.transports ? JSON.stringify(input.transports) : null,
        input.name ?? null
      );
    if (!row) throw new Error("Failed to insert WebAuthn credential");
    return row;
  }

  updatePasskeyCounter(id: string, counter: number): void {
    this.db.run(
      `UPDATE webauthn_credentials
       SET counter = ?,
           last_used_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE id = ?`,
      [counter, id]
    );
  }

  deleteAllPasskeys(): number {
    const info = this.db.run("DELETE FROM webauthn_credentials");
    return info.changes;
  }

  /** Store the hash of an operator-provided enrolment token. */
  setEnrollmentToken(token: string): void {
    this.setState(ENROLLMENT_TOKEN_HASH_KEY, hashToken(token));
  }

  /** Generate a one-time enrolment token and store only its hash. */
  createEnrollmentToken(): string {
    const token = randomBytes(32).toString("base64url");
    this.setState(ENROLLMENT_TOKEN_HASH_KEY, hashToken(token));
    return token;
  }

  verifyEnrollmentToken(token: string): boolean {
    const stored = this.getState(ENROLLMENT_TOKEN_HASH_KEY);
    if (!stored) return false;
    return sameHex(stored, hashToken(token));
  }

  clearEnrollmentToken(): void {
    this.deleteState(ENROLLMENT_TOKEN_HASH_KEY);
  }

  hasEnrollmentToken(): boolean {
    return this.getState(ENROLLMENT_TOKEN_HASH_KEY) !== null;
  }

  /** Invalidate every existing session (used by the recovery reset). */
  clearSessionSecret(): void {
    this.deleteState(SESSION_SECRET_KEY);
  }
}
