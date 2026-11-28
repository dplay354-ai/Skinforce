import { destroySession, getSession } from "../../_lib/auth";
import { isSecureRequest, json, sessionCookie, type Context } from "../../_lib/shared";

export const onRequestPost = async (context: Context) => {
  const session = await getSession(context);
  if (session) await destroySession(context, session);
  const response = json({ ok: true });
  response.headers.append("set-cookie", sessionCookie("", isSecureRequest(context.request), 0));
  return response;
};
