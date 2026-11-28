import { getSession, isAdminUnlocked, publicUser, readAccountGame } from "../../_lib/auth";
import { json, type Context } from "../../_lib/shared";

export const onRequestGet = async (context: Context) => {
  const session = await getSession(context);
  if (!session) return json({ authenticated: false });
  return json({ authenticated: true, user: publicUser(session, isAdminUnlocked(session), context.env.VEX_OWNER_ACCOUNT_ID), game: readAccountGame(session) });
};
