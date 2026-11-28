import { getSession } from "../../_lib/auth";
import { handleGameAction } from "../../_lib/game";
import { json, type Context } from "../../_lib/shared";

export const onRequestPost = async (context: Context) => {
  const session = await getSession(context);
  if (!session) return json({ error: "Сначала зарегистрируйтесь или войдите в аккаунт." }, 401);
  return handleGameAction(context, session);
};
