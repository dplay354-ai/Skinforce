import { getSession, isAdminUnlocked, isOwnerSession } from "../../_lib/auth";
import { BALANCE_VALUE_SQL, json, isRequestId, nowIso, readBalance, readJson, type AccountRow, type Context } from "../../_lib/shared";

export const onRequestPost = async (context: Context) => {
  const actor = await getSession(context);
  if (!actor) return json({ error: "Войдите в аккаунт." }, 401);
  if (!isOwnerSession(actor, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  if (!isAdminUnlocked(actor)) return json({ error: "Сначала введите пароль панели владельца." }, 423);
  const body = await readJson(context.request);
  if (!isRequestId(body?.requestId) || typeof body.username !== "string") return json({ error: "Проверьте логин и идентификатор операции." }, 400);
  const mode = body.mode;
  const percent = body.percent;
  if (mode !== "standard" && mode !== "raise" && mode !== "lower") return json({ error: "Неизвестный режим удачи." }, 400);
  if (mode === "standard" ? percent !== 0 : !Number.isInteger(percent) || Number(percent) < 10 || Number(percent) > 100 || Number(percent) % 10 !== 0) return json({ error: "Выберите 10–100% с шагом 10%." }, 400);
  const key = body.username.normalize("NFKC").trim().toLocaleLowerCase("ru-RU");
  const target = await context.env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE username_key = ?`).bind(key).first<AccountRow>();
  if (!target) return json({ error: "Игрок не найден." }, 404);
  const duplicate = await context.env.DB.prepare("SELECT details_json FROM admin_audit WHERE request_id = ?").bind(body.requestId).first<{ details_json: string }>();
  if (duplicate) return json(JSON.parse(duplicate.details_json));
  const timestamp = nowIso();
  const result = { ok: true, username: target.username, mode, percent: Number(percent), balance: readBalance(target.balance_exact) };
  const update = context.env.DB.prepare("UPDATE accounts SET fortune_mode = ?, fortune_percent = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?")
    .bind(mode, Number(percent), timestamp, target.id, target.version);
  const audit = context.env.DB.prepare("INSERT INTO admin_audit (request_id, actor_id, target_id, action, details_json, created_at) SELECT ?, ?, ?, 'fortune_update', ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND version = ?)")
    .bind(body.requestId, actor.account_id, target.id, JSON.stringify(result), timestamp, target.id, target.version + 1);
  const changes = await context.env.DB.batch([update, audit]);
  if ((changes[0]?.meta?.changes ?? 0) !== 1) return json({ error: "Настройка изменилась. Повторно найдите аккаунт." }, 409);
  return json(result);
};
