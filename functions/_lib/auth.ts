import {
  BALANCE_VALUE_SQL,
  base64Url,
  cookieValue,
  hmac,
  isSecureRequest,
  nowIso,
  readBalance,
  safeEqual,
  sessionCookie,
  sha256,
  type AccountRow,
  type Context,
  type SessionAccount,
} from "./shared";
import { cappedItemPrice, DEFAULT_GAME, type Game } from "./data";

const SESSION_DAYS = 30;
const OWNER_ADMIN_MAX_AGE_MS = 15 * 60 * 1000;

function requireSecret(secret: string | undefined, key: string): string {
  if (!secret || secret.length < 32) throw new Error(`${key} must be configured with at least 32 characters.`);
  return secret;
}

export function decimalFC(value: string | number): string {
  return BigInt(value).toString();
}

export function readAccountGame(row: Pick<AccountRow, "game_json" | "balance_exact">): Game {
  return normalizeGame(JSON.parse(row.game_json), readBalance(row.balance_exact));
}

export function normalizeGame(saved: Partial<Game>, balance = saved.balance ?? DEFAULT_GAME.balance): Game {
  const game = { ...DEFAULT_GAME, ...saved };
  return {
    ...game,
    balance: decimalFC(balance),
    earned: decimalFC(game.earned),
    inventory: game.inventory.map((item) => ({ ...item, fc_price: cappedItemPrice(item.fc_price) })),
    pending: null,
  };
}

export async function createSession(context: Context, account: AccountRow): Promise<Response> {
  const secret = requireSecret(context.env.SESSION_SECRET, "SESSION_SECRET");
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = base64Url(await sha256(token));
  const sessionId = crypto.randomUUID();
  const created = nowIso();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await context.env.DB.prepare(
    "INSERT INTO sessions (id, account_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(sessionId, account.id, tokenHash, expires, created).run();
  const value = `${token}.${await hmac(token, secret)}`;
  const url = new URL(context.request.url);
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  headers.append("set-cookie", sessionCookie(value, isSecureRequest(context.request)));
  return new Response(JSON.stringify({
    authenticated: true,
    user: publicUser(account, false, context.env.VEX_OWNER_ACCOUNT_ID),
    game: readAccountGame(account),
  }), { headers });
}

export function publicUser(account: Pick<AccountRow, "id" | "username" | "role"> | Pick<SessionAccount, "account_id" | "username" | "role">, adminUnlocked: boolean, ownerAccountId?: string) {
  const accountId = "id" in account ? account.id : account.account_id;
  return {
    username: account.username,
    role: ownerAccountId && accountId === ownerAccountId ? "owner" : "player",
    adminUnlocked,
  };
}

export async function getSession(context: Context): Promise<SessionAccount | null> {
  const value = cookieValue(context.request, "sf_session");
  if (!value) return null;
  const [token, signature, ...rest] = value.split(".");
  if (!token || !signature || rest.length) return null;
  let secret: string;
  try {
    secret = requireSecret(context.env.SESSION_SECRET, "SESSION_SECRET");
  } catch {
    return null;
  }
  if (!safeEqual(await hmac(token, secret), signature)) return null;
  const tokenHash = base64Url(await sha256(token));
  const result = await context.env.DB.prepare(`
    SELECT s.id AS session_id, s.account_id, accounts.username,
      CASE WHEN accounts.id = ? THEN 'owner' ELSE 'player' END AS role, ${BALANCE_VALUE_SQL} AS balance_exact, accounts.game_json,
      accounts.fortune_mode, accounts.fortune_percent, accounts.version, s.expires_at, s.admin_unlocked_at,
      s.admin_failures, s.admin_locked_until
    FROM sessions s JOIN accounts ON accounts.id = s.account_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).bind(context.env.VEX_OWNER_ACCOUNT_ID ?? "", tokenHash, nowIso()).first<SessionAccount>();
  return result ?? null;
}

export function isOwnerSession(session: Pick<SessionAccount, "account_id">, ownerAccountId?: string): boolean {
  return !!ownerAccountId && session.account_id === ownerAccountId;
}

export async function requirePlayer(context: Context): Promise<SessionAccount | Response> {
  const session = await getSession(context);
  return session ?? new Response(JSON.stringify({ error: "Сначала войдите в аккаунт." }), {
    status: 401,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function isAdminUnlocked(session: SessionAccount): boolean {
  if (!session.admin_unlocked_at) return false;
  const unlockedAt = Date.parse(session.admin_unlocked_at);
  return Number.isFinite(unlockedAt) && Date.now() - unlockedAt < OWNER_ADMIN_MAX_AGE_MS;
}

export async function requireOwner(context: Context): Promise<SessionAccount | Response> {
  const session = await getSession(context);
  if (!session) return new Response(JSON.stringify({ error: "Сначала войдите в аккаунт." }), {
    status: 401,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
  const owner = isOwnerSession(session, context.env.VEX_OWNER_ACCOUNT_ID);
  if (!owner || !isAdminUnlocked(session)) {
    return new Response(JSON.stringify({ error: !owner ? "Доступ закрыт." : "Введите пароль панели владельца." }), {
      status: !owner ? 403 : 423,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return session;
}

export function isResponse(value: SessionAccount | Response): value is Response {
  return value instanceof Response;
}

export async function destroySession(context: Context, session: SessionAccount): Promise<void> {
  await context.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(session.session_id).run();
}

export async function accountById(context: Context, id: string): Promise<AccountRow | null> {
  return context.env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE id = ?`).bind(id).first<AccountRow>();
}

export async function refreshAccount(context: Context, id: string): Promise<AccountRow | null> {
  return accountById(context, id);
}

export function panelUnlockExpired(session: SessionAccount): boolean {
  return !isAdminUnlocked(session);
}

export function verifyConfiguredSecret(candidate: unknown, configured: string | undefined): boolean {
  if (typeof candidate !== "string" || !configured) return false;
  return safeEqual(candidate, configured);
}

export function panelUnlockMaxFailuresReached(session: SessionAccount): boolean {
  return (session.admin_failures ?? 0) >= 5;
}

export function panelUnlockLockActive(session: SessionAccount): boolean {
  return !!session.admin_locked_until && Date.parse(session.admin_locked_until) > Date.now();
}
