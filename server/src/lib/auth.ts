import bcrypt from "bcryptjs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { UserRepo } from "../db/repositories.js";

export const SESSION_COOKIE = "ytpdf_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

/**
 * Sessions are stateless signed tokens rather than rows in a table — no
 * session table to prune, and a server restart doesn't invalidate anyone.
 * Format: base64(userId.expiresAt).hmac
 */
function secret(): string {
  const fromEnv = process.env.SESSION_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  // Dev fallback: stable for the process lifetime so hot reloads don't log
  // you out, but regenerated on restart. Production must set SESSION_SECRET.
  return devSecret;
}
const devSecret = randomBytes(32).toString("hex");

export function issueToken(userId: string): string {
  const payload = `${userId}.${Date.now() + SESSION_TTL_MS}`;
  const encoded = Buffer.from(payload).toString("base64url");
  const sig = createHmac("sha256", secret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;

  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac("sha256", secret()).update(encoded).digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const [userId, expiresAt] = Buffer.from(encoded, "base64url").toString().split(".");
  if (!userId || !expiresAt) return null;
  if (Number(expiresAt) < Date.now()) return null;
  return userId;
}

function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name) cookies[name] = decodeURIComponent(value);
  }
  return cookies;
}

/** Reads the session token from either the cookie or a Bearer header. */
function sessionToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.get("cookie"));
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return cookies[SESSION_COOKIE] ?? bearer ?? null;
}

/** Returns the authenticated user id, or null if the request has no valid session. */
export function requireAuth(req: Request): string | null {
  return verifyToken(sessionToken(req));
}

export function sessionCookieHeader(userId: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const maxAge = 60 * 60 * 24 * 30; // 30 days, seconds
  return `${SESSION_COOKIE}=${issueToken(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

// A fixed dummy hash so login always pays the bcrypt cost, whether or not the
// email exists — otherwise "unknown email" answers faster than "wrong
// password" and leaks which emails are registered.
const DUMMY_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8v8lVGqxT9x9k9k5vXQ5Yy0v0Y8k9G";

export async function verifyLogin(
  users: UserRepo,
  email: string,
  password: string,
): Promise<{ userId: string } | null> {
  const user = await users.findByEmail(email);
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) return null;
  return { userId: user.id };
}
