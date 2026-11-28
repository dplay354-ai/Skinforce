import { getSession, isAdminUnlocked, isOwnerSession, readAccountGame } from "../../_lib/auth";
import { BALANCE_VALUE_SQL, json, isRequestId, nowIso, readJson, type AccountRow, type Context } from "../../_lib/shared";
export const onRequestPost = async (context: Context) => {
  const actor = await getSession(context);
  if (!actor) return json({ error: "Войдите в аккаунт." }, 401);
  if (!isOwnerSession(actor, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  if (!isAdminUnlocked(actor)) return json({ error: "Сначала введите пароль панели владельца." }, 423);
  const body = await readJson(context.request);
  if (!isRequestId(body?.requestId)) return json({ error: "Некорректный идентификатор операции." }, 400);
  const operation = body.operation;
  const reset = operation === "reset";
  if (typeof body.username !== "string" || (!reset && operation !== "credit" && operation !== "debit")) return json({ error: "Проверьте логин и тип операции." }, 400);
  const amountText = typeof body.amount === "string" || Number.isSafeInteger(body.amount) ? String(body.amount) : "";
  const amount = !reset && /^\d+$/.test(amountText) ? BigInt(amountText) : 0n;
  if (!reset && amount <= 0n) return json({ error: "Сумма должна быть положительным целым числом." }, 400);
  const key = body.username.normalize("NFKC").trim().toLocaleLowerCase("ru-RU");
  const target = await context.env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE username_key = ?`).bind(key).first<AccountRow>();
  if (!target) return json({ error: "Игрок не найден." }, 404);
  const duplicate = await context.env.DB.prepare("SELECT details_json FROM admin_audit WHERE request_id = ?").bind(body.requestId).first<{ details_json: string }>();
  if (duplicate) return json(JSON.parse(duplicate.details_json));
  const game = readAccountGame(target);
  const beforeBalance = BigInt(game.balance);
  const afterBalance = reset ? 0n : operation === "credit" ? beforeBalance + amount : beforeBalance - amount;
  if (afterBalance < 0n) return json({ error: "Недостаточно FC для списания." }, 409);
  const beforeBalanceText = beforeBalance.toString();
  const afterBalanceText = afterBalance.toString();
  game.balance = afterBalanceText;
  const timestamp = nowIso();
  const response = { ok: true, username: target.username, operation, amount: reset ? beforeBalanceText : amount.toString(), beforeBalance: beforeBalanceText, afterBalance: afterBalanceText };
  const update = context.env.DB.prepare("UPDATE accounts SET balance_decimal = ?, game_json = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?")
    .bind(afterBalanceText, JSON.stringify(game), timestamp, target.id, target.version);
  const audit = context.env.DB.prepare("INSERT INTO admin_audit (request_id, actor_id, target_id, action, amount_decimal, details_json, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND version = ?)")
    .bind(body.requestId, actor.account_id, target.id, operation === "credit" ? "balance_credit" : "balance_debit", reset ? null : amount.toString(), JSON.stringify(response), timestamp, target.id, target.version + 1);
  const changes = await context.env.DB.batch([update, audit]);
  if ((changes[0]?.meta?.changes ?? 0) !== 1) {
    const retry = await context.env.DB.prepare("SELECT details_json FROM admin_audit WHERE request_id = ?").bind(body.requestId).first<{ details_json: string }>();
    return retry ? json(JSON.parse(retry.details_json)) : json({ error: "Баланс изменился. Повторно найдите аккаунт." }, 409);
  }
  return json(response);
};
