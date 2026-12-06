import crypto from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { one, run } from "./db";
import { ApiError } from "./errors";
import type { Permission } from "./permissions";
import { can, roleName, roleRank } from "./permissions";
import { createSupabaseServerClient } from "./supabase/server";

export const SESSION_COOKIE = "evidex_session";
const SESSION_DAYS = 7;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

/** scrypt with a per-password salt. Format: scrypt$N$r$p$saltHex$hashHex */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, n, r, p, saltHex, hashHex] = stored.split("$");
    if (scheme !== "scrypt") return false;
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    const actual = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  roleKey: string;
  roleName: string;
  roleRank: number;
  status: "active" | "suspended";
  organisation: string | null;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  supabaseUserId?: string | null;
}

interface UserRow {
  id: number;
  email: string;
  name: string;
  role_key: string;
  status: "active" | "suspended";
  organisation: string | null;
  email_verified_at: string | null;
  created_at: string;
  last_login_at: string | null;
  supabase_user_id: string | null;
}

function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    roleKey: row.role_key,
    roleName: roleName(row.role_key),
    roleRank: roleRank(row.role_key),
    status: row.status,
    organisation: row.organisation ?? null,
    emailVerified: Boolean(row.email_verified_at),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    supabaseUserId: row.supabase_user_id ?? null,
  };
}

const USER_SELECT = `SELECT u.id, u.email, u.name, u.status, u.organisation, u.email_verified_at,
       u.created_at, u.last_login_at, u.supabase_user_id, r.key AS role_key
  FROM users u JOIN roles r ON r.id = u.role_id`;

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return null;
  }

  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();
  if (error || !authUser?.email) return null;

  let row = await one<UserRow>(`${USER_SELECT} WHERE u.supabase_user_id = ?`, authUser.id);

  if (!row && authUser.email_confirmed_at) {
    row = await one<UserRow>(
      `${USER_SELECT} WHERE lower(u.email) = lower(?) AND u.supabase_user_id IS NULL`,
      authUser.email
    );
    if (row) {
      await run(
        "UPDATE users SET supabase_user_id = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = datetime('now') WHERE id = ?",
        authUser.id,
        authUser.email_confirmed_at,
        row.id
      );
      row = await one<UserRow>(`${USER_SELECT} WHERE u.id = ?`, row.id);
    }
  }

  if (!row) {
    const roleId = await (await import(/* webpackIgnore: true */ "./db")).roleIdByKey("standard_user");
    const inserted = await run(
      `INSERT INTO users (email, password_hash, name, role_id, status, organisation, email_verified_at, supabase_user_id)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
      authUser.email,
      "",
      String(authUser.user_metadata?.name ?? authUser.user_metadata?.full_name ?? authUser.email.split("@")[0]),
      roleId,
      authUser.user_metadata?.organisation ?? null,
      authUser.email_confirmed_at ?? null,
      authUser.id
    );
    row = await one<UserRow>(`${USER_SELECT} WHERE u.id = ?`, inserted.lastInsertRowid);
  }

  if (!row || row.status !== "active") return null;

  if (authUser.email_confirmed_at && !row.email_verified_at) {
    await run("UPDATE users SET email_verified_at = ?, updated_at = datetime('now') WHERE id = ?", authUser.email_confirmed_at, row.id);
    row.email_verified_at = authUser.email_confirmed_at;
  }

  return toSessionUser(row);
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Sign in to continue.", "unauthenticated");
  return user;
}

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.roleKey, permission)) {
    throw new ApiError(403, "Your role does not permit this action.", "forbidden", { permission });
  }
  return user;
}

export async function createSession(userId: number, meta: { ip?: string | null; userAgent?: string | null }): Promise<{
  token: string;
  expiresAt: string;
}> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  await run(
    "INSERT INTO sessions (id, user_id, token_hash, ip, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    crypto.randomUUID(),
    userId,
    sha256(token),
    meta.ip ?? null,
    (meta.userAgent ?? "").slice(0, 300),
    expiresAt
  );
  return { token, expiresAt };
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
  store.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export async function purgeExpiredSessions(): Promise<void> {
  await run("DELETE FROM sessions WHERE expires_at <= datetime('now')");
}

export async function findUserByEmail(email: string) {
  return await one<{ id: number; email: string; name: string; password_hash: string; status: string; role_key: string; locked_until: string | null; failed_attempts: number; supabase_user_id: string | null }>(
    `SELECT u.id, u.email, u.name, u.password_hash, u.status, u.locked_until, u.failed_attempts, u.supabase_user_id, r.key AS role_key
     FROM users u JOIN roles r ON r.id = u.role_id WHERE lower(u.email) = lower(?)`,
    email
  );
}

export type AuthTokenType = "email_verification" | "password_reset";

export async function createAuthToken(userId: number, type: AuthTokenType, hours: number): Promise<string> {
  const raw = randomToken(24);
  await run("DELETE FROM auth_tokens WHERE user_id = ? AND type = ?", userId, type);
  await run(
    "INSERT INTO auth_tokens (user_id, type, token_hash, expires_at) VALUES (?, ?, ?, datetime('now', ?))",
    userId,
    type,
    sha256(raw),
    `+${hours} hours`
  );
  return raw;
}

export async function consumeAuthToken(raw: string, type: AuthTokenType): Promise<number | null> {
  const row = await one<{ id: number; user_id: number }>(
    "SELECT id, user_id FROM auth_tokens WHERE token_hash = ? AND type = ? AND used_at IS NULL AND expires_at > datetime('now')",
    sha256(raw),
    type
  );
  if (!row) return null;
  const claimed = await run("UPDATE auth_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL", row.id);
  if (claimed.changes !== 1) return null;
  return row.user_id;
}

export async function userById(id: number): Promise<SessionUser | null> {
  const row = await one<UserRow>(`${USER_SELECT} WHERE u.id = ?`, id);
  return row ? toSessionUser(row) : null;
}

export async function findUserBySupabaseId(supabaseUserId: string): Promise<SessionUser | null> {
  const row = await one<UserRow>(`${USER_SELECT} WHERE u.supabase_user_id = ?`, supabaseUserId);
  return row ? toSessionUser(row) : null;
}
