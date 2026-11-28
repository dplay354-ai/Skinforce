import { getSession, isOwnerSession } from "../../_lib/auth";
import { bad, json, nowIso, readJson, safeEqual, type Context } from "../../_lib/shared";

const MAX_FAILURES = 5;
const LOCK_MS = 60 * 1000;

export const onRequestPost = async (context: Context) => {
  const session = await getSession(context);
  if (!session) return json({ error: "Сначала войдите в аккаунт." }, 401);
  if (!isOwnerSession(session, context.env.VEX_OWNER_ACCOUNT_ID)) return json({ error: "Доступ закрыт." }, 403);
  if (!context.env.ADMIN_PANEL_PASSWORD || context.env.ADMIN_PANEL_PASSWORD.length < 8) return json({ error: "Пароль панели владельца не настроен на сервере." }, 503);
  const body = await readJson(context.request);
  if (typeof body?.password !== "string") return bad("Введите пароль панели.");

  const now = nowIso();
  const attemptState = await context.env.DB.prepare("SELECT failures, locked_until FROM admin_unlock_attempts WHERE account_id = ?")
    .bind(session.account_id).first<{ failures: number; locked_until: string | null }>();
  if (attemptState?.locked_until && Date.parse(attemptState.locked_until) > Date.now()) {
    const remainingLock = Date.parse(attemptState.locked_until) - Date.now();
    if (remainingLock > LOCK_MS) {
      const lockedUntil = new Date(Date.now() + LOCK_MS).toISOString();
      await context.env.DB.prepare("UPDATE admin_unlock_attempts SET locked_until = ? WHERE account_id = ?")
        .bind(lockedUntil, session.account_id).run();
    }
    return json({ error: "Слишком много попыток. Доступ к панели заблокирован на 1 минуту." }, 429);
  }

  if (!safeEqual(body.password, context.env.ADMIN_PANEL_PASSWORD)) {
    const lockedUntil = new Date(Date.now() + LOCK_MS).toISOString();
    const updated = await context.env.DB.prepare(`
      INSERT INTO admin_unlock_attempts (account_id, failures, locked_until) VALUES (?, 1, NULL)
      ON CONFLICT(account_id) DO UPDATE SET
        failures = CASE WHEN admin_unlock_attempts.locked_until IS NOT NULL AND admin_unlock_attempts.locked_until <= ? THEN 1 ELSE MIN(admin_unlock_attempts.failures + 1, ?) END,
        locked_until = CASE
          WHEN admin_unlock_attempts.locked_until IS NOT NULL AND admin_unlock_attempts.locked_until > ? THEN admin_unlock_attempts.locked_until
          WHEN (CASE WHEN admin_unlock_attempts.locked_until IS NOT NULL AND admin_unlock_attempts.locked_until <= ? THEN 1 ELSE admin_unlock_attempts.failures + 1 END) >= ? THEN ?
          ELSE NULL END
      RETURNING failures, locked_until
    `).bind(session.account_id, now, MAX_FAILURES, now, now, MAX_FAILURES, lockedUntil).first<{ failures: number; locked_until: string | null }>();
    await context.env.DB.prepare("UPDATE sessions SET admin_unlocked_at = NULL WHERE account_id = ?").bind(session.account_id).run();
    const locked = !!updated?.locked_until && Date.parse(updated.locked_until) > Date.now();
    return json({ error: locked ? "Лимит попыток исчерпан. Повторите через 1 минуту." : "Неверный пароль панели.", attemptsRemaining: Math.max(0, MAX_FAILURES - (updated?.failures ?? 0)) }, locked ? 429 : 401);
  }

  await context.env.DB.prepare("DELETE FROM admin_unlock_attempts WHERE account_id = ?").bind(session.account_id).run();
  const unlockedAt = nowIso();
  await context.env.DB.prepare("UPDATE sessions SET admin_failures = 0, admin_locked_until = NULL, admin_unlocked_at = ? WHERE id = ?")
    .bind(unlockedAt, session.session_id).run();
  return json({ ok: true, unlockedAt });
};
