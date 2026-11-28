import { getSession, isAdminUnlocked, isOwnerSession } from "../../_lib/auth";
import { json, type Context } from "../../_lib/shared";

export const onRequestGet = async (context: Context) => {
  const actor = await getSession(context);
  if (!actor) return json({ error: "Войдите в аккаунт." }, 401);
  if (!isOwnerSession(actor, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  if (!isAdminUnlocked(actor)) return json({ error: "Сначала введите пароль панели владельца." }, 423);
  const username = new URL(context.request.url).searchParams.get("username")?.slice(0, 32);
  const key = username?.normalize("NFKC").trim().toLocaleLowerCase("ru-RU");
  const target = key ? await context.env.DB.prepare("SELECT id FROM accounts WHERE username_key = ?").bind(key).first<{ id: string }>() : null;
  if (!target) return json({ entries: [] });
  const result = await context.env.DB.prepare("SELECT action, COALESCE(amount_decimal, CAST(amount AS TEXT)) AS amount, details_json, created_at FROM admin_audit WHERE target_id = ? ORDER BY created_at DESC LIMIT 50").bind(target.id).all<{ action: string; amount: string | null; details_json: string; created_at: string }>();
  return json({ entries: result.results ?? [] });
};
