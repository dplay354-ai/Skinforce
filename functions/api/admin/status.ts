import { getSession, isAdminUnlocked, isOwnerSession } from "../../_lib/auth";
import { json, type Context } from "../../_lib/shared";

export const onRequestGet = async (context: Context) => {
  const session = await getSession(context);
  if (!session) return json({ error: "Доступ закрыт." }, 401);
  if (!isOwnerSession(session, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  return json({ authenticated: true, isOwner: true, unlocked: isAdminUnlocked(session) });
};
