import { getSession, isAdminUnlocked, isOwnerSession } from "../../_lib/auth";
import { BALANCE_VALUE_SQL, json, readBalance, type Context, type StoredBalance } from "../../_lib/shared";

export const onRequestGet = async (context: Context) => {
  const session = await getSession(context);
  if (!session) return json({ error: "Войдите в аккаунт." }, 401);
  if (!isOwnerSession(session, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  if (!isAdminUnlocked(session)) return json({ error: "Сначала введите пароль панели владельца." }, 423);
  const query = (new URL(context.request.url).searchParams.get("q") ?? "").trim().slice(0, 32);
  if (!query) return json({ users: [] });
  const found = await context.env.DB.prepare(`SELECT username, ${BALANCE_VALUE_SQL} AS balance, fortune_mode, fortune_percent FROM accounts WHERE username_key LIKE ? ORDER BY username_key LIMIT 25`)
    .bind(`%${query.normalize("NFKC").toLocaleLowerCase("ru-RU")}%`).all<{ username: string; balance: StoredBalance; fortune_mode: string; fortune_percent: number }>();
  const users = (found.results ?? []).map((user) => ({ ...user, balance: readBalance(user.balance) }));
  return json({ users });
};
