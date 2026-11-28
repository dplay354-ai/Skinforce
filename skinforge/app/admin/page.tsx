"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Player = { username: string; balance: string; fortune_mode: "standard" | "raise" | "lower"; fortune_percent: number };
type Audit = { action: string; amount: string | null; details_json: string; created_at: string };

function formatFC(value: string | number | bigint) {
  try { return BigInt(value).toLocaleString("ru-RU"); }
  catch { return "0"; }
}

async function request(path: string, body?: Record<string, unknown>) {
  const response = await fetch(path, { method: body ? "POST" : "GET", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Ошибка запроса."), { status: response.status });
  return data;
}

export default function AdminPage() {
  const [status, setStatus] = useState<{ authenticated: boolean; isOwner: boolean; unlocked: boolean } | null>(null);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<Player[]>([]);
  const [player, setPlayer] = useState<Player | null>(null);
  const [amount, setAmount] = useState("1000");
  const [operation, setOperation] = useState<"credit" | "debit">("credit");
  const [pending, setPending] = useState<"balance" | "reset" | "fortune" | null>(null);
  const [fortuneMode, setFortuneMode] = useState<"standard" | "raise" | "lower">("standard");
  const [fortunePercent, setFortunePercent] = useState(10);
  const [audit, setAudit] = useState<Audit[]>([]);

  const refresh = async () => { try { setStatus(await request("/api/admin/status")); } catch (error) { setMessage(error instanceof Error ? error.message : "Ошибка."); setStatus({ authenticated: false, isOwner: false, unlocked: false }); } };
  useEffect(() => { request("/api/admin/status").then(setStatus).catch((error) => { setMessage(error instanceof Error ? error.message : "Ошибка."); setStatus({ authenticated: false, isOwner: false, unlocked: false }); }); }, []);

  async function unlock(event: React.FormEvent) {
    event.preventDefault(); setMessage("");
    try { await request("/api/admin/unlock", { password: unlockPassword }); setUnlockPassword(""); await refresh(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось разблокировать панель."); }
  }
  async function findPlayer(event: React.FormEvent) {
    event.preventDefault(); setMessage(""); setPlayer(null); setAudit([]);
    try {
      const data = await request(`/api/admin/search?q=${encodeURIComponent(search)}`);
      setMatches(data.users);
      if (!data.users.length) setMessage("Аккаунт не найден.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Поиск недоступен."); }
  }
  async function choose(candidate: Player) {
    setPlayer(candidate); setPending(null); setFortuneMode(candidate.fortune_mode); setFortunePercent(candidate.fortune_percent || 10);
    try { const data = await request(`/api/admin/audit?username=${encodeURIComponent(candidate.username)}`); setAudit(data.entries); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Журнал недоступен."); }
  }
  async function confirmBalance() {
    if (!player) return;
    try {
      const data = await request("/api/admin/balance", { requestId: crypto.randomUUID(), username: player.username, operation, amount: BigInt(amount).toString() });
      setPlayer({ ...player, balance: data.afterBalance }); setPending(null); setMessage(`Баланс ${player.username}: ${data.afterBalance} FC.`);
      const logs = await request(`/api/admin/audit?username=${encodeURIComponent(player.username)}`); setAudit(logs.entries);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Операция не выполнена."); }
  }
  async function confirmBalanceReset() {
    if (!player) return;
    try {
      const data = await request("/api/admin/balance", { requestId: crypto.randomUUID(), username: player.username, operation: "reset" });
      setPlayer({ ...player, balance: data.afterBalance }); setPending(null); setMessage(`Баланс ${player.username} обнулён.`);
      const logs = await request(`/api/admin/audit?username=${encodeURIComponent(player.username)}`); setAudit(logs.entries);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось обнулить баланс."); }
  }
  async function confirmFortune() {
    if (!player) return;
    try {
      await request("/api/admin/fortune", { requestId: crypto.randomUUID(), username: player.username, mode: fortuneMode, percent: fortuneMode === "standard" ? 0 : fortunePercent });
      setPlayer({ ...player, fortune_mode: fortuneMode, fortune_percent: fortuneMode === "standard" ? 0 : fortunePercent }); setPending(null); setMessage("Настройка удачи сохранена.");
      const logs = await request(`/api/admin/audit?username=${encodeURIComponent(player.username)}`); setAudit(logs.entries);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось сохранить удачу."); }
  }

  if (!status) return <main className="app admin-shell"><section className="auth-card glass"><h1>Панель владельца</h1><p>{message || "Проверка доступа…"}</p><Link className="btn glass" href="/">На сайт</Link></section></main>;
  if (!status.authenticated || !status.isOwner) return <main className="app admin-shell"><section className="auth-card glass"><h1>Доступ закрыт</h1><p>Эта страница доступна только владельцу аккаунта vex.</p><Link className="btn glass" href="/">Вернуться в игру</Link></section></main>;
    if (!status.unlocked) return <main className="app admin-shell"><section className="auth-card glass"><h1>Панель владельца</h1><p>Введите дополнительный пароль панели. После пяти неверных попыток вход блокируется на 1 минуту.</p><form className="auth-form" onSubmit={unlock}><label>Пароль панели<input type="password" required autoComplete="current-password" value={unlockPassword} onChange={(e) => setUnlockPassword(e.target.value)} /></label><button className="btn primary" type="submit">Открыть панель</button></form>{message && <p className="field-error">{message}</p>}<Link className="link-btn" href="/">На сайт</Link></section></main>;

  const amountInteger = /^\d+$/.test(amount) ? BigInt(amount) : BigInt(0);
  const currentBalance = player ? BigInt(player.balance) : BigInt(0);
  const projected = player ? currentBalance + (operation === "credit" ? amountInteger : -amountInteger) : BigInt(0);
  return <main className="app admin-shell"><header className="topbar"><Link className="logo" href="/">SKIN<span>FORGE</span></Link><h1>Панель владельца</h1><Link className="btn glass sm" href="/">В игру</Link></header><div className="admin-content">
    <form className="admin-search glass" onSubmit={findPlayer}><label>Поиск аккаунта по логину<input value={search} onChange={(e) => setSearch(e.target.value)} minLength={1} maxLength={32} /></label><button className="btn primary" type="submit">Найти</button></form>
    {matches.length > 0 && <div className="admin-matches">{matches.map((entry) => <button className="btn glass" key={entry.username} onClick={() => void choose(entry)}>{entry.username} · {formatFC(entry.balance)} FC</button>)}</div>}
    {player && <><section className="admin-selected glass"><h2>Аккаунт: {player.username}</h2><p>Текущий баланс: <b>{formatFC(player.balance)} FC</b></p><p>Текущая удача: <b>{player.fortune_mode === "standard" ? "Стандартные шансы" : `${player.fortune_mode === "raise" ? "+" : "−"}${player.fortune_percent}%`}</b></p></section>
      <div className="admin-panels"><section className="admin-card glass"><h2>Баланс Forge Coin</h2><div className="row">{[1000, 10000, 50000, 100000].map((n) => <button className="btn glass sm" key={n} onClick={() => setAmount(String(n))}>{n.toLocaleString("ru-RU")}</button>)}</div><label>Сумма<input type="text" inputMode="numeric" pattern="[0-9]+" value={amount} onChange={(e) => setAmount(e.target.value)} /></label><div className="row"><button className={`btn ${operation === "credit" ? "primary" : "glass"}`} onClick={() => setOperation("credit")}>Пополнить</button><button className={`btn ${operation === "debit" ? "danger" : "glass"}`} onClick={() => setOperation("debit")}>Списать</button></div><button className="btn primary wide" disabled={amountInteger <= 0n || projected < 0n} onClick={() => setPending("balance")}>Подтвердить операцию</button><button className="btn danger wide" onClick={() => setPending("reset")}>Обнулить баланс</button></section>
      <section className="admin-card glass"><h2>Настройка удачи</h2><div className="admin-choice"><button className={`btn ${fortuneMode === "raise" ? "primary" : "glass"}`} onClick={() => setFortuneMode("raise")}>Повысить удачу</button><button className={`btn ${fortuneMode === "standard" ? "primary" : "glass"}`} onClick={() => setFortuneMode("standard")}>Стандартные шансы</button><button className={`btn ${fortuneMode === "lower" ? "primary" : "glass"}`} onClick={() => setFortuneMode("lower")}>Понизить удачу</button></div>{fortuneMode !== "standard" && <div className="admin-choice">{Array.from({ length: 10 }, (_, i) => (i + 1) * 10).map((n) => <button key={n} className={`btn sm ${fortunePercent === n ? "primary" : "glass"}`} onClick={() => setFortunePercent(n)}>{n}%</button>)}</div>}<p>Выбрано: {fortuneMode === "standard" ? "стандартные шансы" : `${fortuneMode === "raise" ? "+" : "−"}${fortunePercent}%`}</p><button className="btn primary wide" onClick={() => setPending("fortune")}>Сохранить настройку</button></section></div>
      <section className="admin-card glass"><h2>Журнал операций</h2>{audit.length ? <div className="audit-list">{audit.map((entry, i) => <p key={`${entry.created_at}-${i}`}>{new Date(entry.created_at).toLocaleString("ru-RU")} · {entry.action} · {entry.details_json}</p>)}</div> : <p className="muted">Записей пока нет.</p>}</section>
    </>}
    {message && <p className="admin-message" role="status">{message}</p>}
  </div>
  {pending && player && <div className="modal-backdrop"><section className="auth-card glass confirm-admin"><h2>{pending === "reset" ? "Обнулить баланс?" : "Проверьте операцию"}</h2><p>Аккаунт: <b>{player.username}</b></p>{pending === "balance" ? <><p>Операция: {operation === "credit" ? "пополнение" : "списание"} на {formatFC(amountInteger)} FC</p><p>Текущий баланс: {formatFC(player.balance)} FC</p><p>Итоговый баланс: {formatFC(projected)} FC</p></> : pending === "reset" ? <><p>Текущий баланс: {formatFC(player.balance)} FC</p><p>Новый баланс: <b>0 FC</b></p><p>Вы уверены, что хотите обнулить баланс этого аккаунта?</p></> : <><p>Текущая удача: {player.fortune_mode} {player.fortune_percent}%</p><p>Новая удача: {fortuneMode === "standard" ? "Стандартные шансы" : `${fortuneMode === "raise" ? "+" : "−"}${fortunePercent}%`}</p></>}<div className="row"><button className="btn glass" onClick={() => setPending(null)}>Отмена</button><button className={`btn ${pending === "reset" ? "danger" : "primary"}`} onClick={() => void (pending === "balance" ? confirmBalance() : pending === "reset" ? confirmBalanceReset() : confirmFortune())}>{pending === "reset" ? "Да, обнулить" : "Подтвердить"}</button></div></section></div>}
  </main>;
}
