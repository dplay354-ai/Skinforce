export interface D1Result<T = Record<string, unknown>> {
  results?: T[];
  success: boolean;
  meta?: { changes?: number };
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
  batch<T = unknown>(statements: D1Statement[]): Promise<D1Result<T>[]>;
}

export interface Env {
  DB: D1Database;
  SESSION_SECRET?: string;
  ADMIN_PANEL_PASSWORD?: string;
  VEX_OWNER_ACCOUNT_ID?: string;
}

export interface AccountRow {
  id: string;
  username: string;
  username_key: string;
  password_hash: string;
  role: "player" | "owner";
  balance_exact: StoredBalance;
  game_json: string;
  fortune_mode: "standard" | "raise" | "lower";
  fortune_percent: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface SessionAccount {
  session_id: string;
  account_id: string;
  username: string;
  role: "player" | "owner";
  balance_exact: StoredBalance;
  game_json: string;
  fortune_mode: "standard" | "raise" | "lower";
  fortune_percent: number;
  version: number;
  expires_at: string;
  admin_unlocked_at: string | null;
  admin_failures: number;
  admin_locked_until: string | null;
}

export interface Context {
  request: Request;
  env: Env;
}

export const nowIso = () => new Date().toISOString();
// The projection returns text for exact balances. A legacy SQLite REAL is
// already a double, so read it directly to preserve the value it represents.
export type StoredBalance = string | number;
export const BALANCE_VALUE_SQL = `COALESCE(accounts.balance_decimal, CASE
  WHEN typeof(accounts.balance) = 'real' THEN accounts.balance
  ELSE CAST(accounts.balance AS TEXT)
END)`;

export function readBalance(value: StoredBalance): string {
  return typeof value === "number" ? BigInt(Math.trunc(value)).toString() : value;
}
export const json = (data: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...Object.fromEntries(new Headers(headers)) },
  });
export const bad = (message: string, status = 400) => json({ error: message }, status);

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await request.json();
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  const part = header.split(";").map((chunk) => chunk.trim()).find((chunk) => chunk.startsWith(`${name}=`));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : null;
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function sha256(value: string | Uint8Array): Promise<Uint8Array> {
  const input = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", input));
}

export async function hmac(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

export function safeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export async function makePasswordHash(password: string): Promise<string> {
  const iterations = 310_000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return `pbkdf2-sha256$${iterations}$${base64Url(salt)}$${base64Url(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, iterationText, saltText, expectedText] = stored.split("$");
  const iterations = Number(iterationText);
  if (algorithm !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || !saltText || !expectedText) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromBase64Url(saltText), iterations }, key, 256);
  return safeEqual(base64Url(new Uint8Array(bits)), expectedText);
}

export function sessionCookie(value: string, secure: boolean, maxAge = 60 * 60 * 24 * 30): string {
  return `sf_session=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export const isSecureRequest = (request: Request) => new URL(request.url).protocol === "https:";

export function usernameParts(value: unknown): { username: string; key: string } | null {
  if (typeof value !== "string") return null;
  const username = value.normalize("NFKC").trim();
  const length = [...username].length;
  if (length < 3 || length > 32 || /[\p{Cc}\p{Cf}\s]/u.test(username)) return null;
  if (!/^[\p{L}\p{N}_.-]+$/u.test(username)) return null;
  return { username, key: username.toLocaleLowerCase("ru-RU") };
}

export function isRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f-]{36}$/i.test(value);
}
