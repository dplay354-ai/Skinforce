import { createSession } from "../../_lib/auth";
import { bad, BALANCE_VALUE_SQL, nowIso, readJson, usernameParts, verifyPassword, type Context, type AccountRow } from "../../_lib/shared";

export const onRequestPost = async ({ request, env }: Context) => {
  const body = await readJson(request);
  const login = usernameParts(body?.username);
  const password = body?.password;
  if (!login || typeof password !== "string" || password.length > 256) return bad("Проверьте логин и пароль.", 401);
  const row = await env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE username_key = ?`).bind(login.key).first<AccountRow>();
  if (!row || !(await verifyPassword(password, row.password_hash))) return bad("Неверный логин или пароль.", 401);
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowIso()).run();
  return createSession({ request, env }, row);
};
