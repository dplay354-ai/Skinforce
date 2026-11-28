import { createSession } from "../../_lib/auth";
import { makePasswordHash, nowIso, readJson, bad, BALANCE_VALUE_SQL, usernameParts, json, type AccountRow, type Context } from "../../_lib/shared";
import { DEFAULT_GAME } from "../../_lib/data";

export const onRequestPost = async ({ request, env }: Context) => {
  const body = await readJson(request);
  const login = usernameParts(body?.username);
  const password = body?.password;
  if (!login) return bad("Логин: от 3 до 32 букв, цифр или символов . _ -; пробелы не допускаются.");
  if (login.key === "vex") return bad("Логин vex зарезервирован за владельцем проекта.", 409);
  if (typeof password !== "string" || password.length < 6 || password.length > 256) return bad("Пароль должен содержать не менее 6 символов.");
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return json({ error: "На сервере не настроен SESSION_SECRET." }, 503);
  const id = crypto.randomUUID();
  const createdAt = nowIso();
  const game = { ...DEFAULT_GAME, earned: DEFAULT_GAME.balance };
  const result = await env.DB.prepare(`
    INSERT INTO accounts (id, username, username_key, password_hash, role, balance_decimal, game_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'player', ?, ?, ?, ?)
    ON CONFLICT(username_key) DO NOTHING
  `).bind(id, login.username, login.key, await makePasswordHash(password), game.balance, JSON.stringify(game), createdAt, createdAt).run();
  if (!result.meta?.changes) return bad("Этот логин уже занят.", 409);
  const account = await env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE id = ?`).bind(id).first<AccountRow>();
  if (!account) return json({ error: "Не удалось создать аккаунт." }, 500);
  return createSession({ request, env }, account);
};
