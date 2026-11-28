import { cappedItemPrice, CASE_BY_ID, inventoryTotal, makeItem, MAX_CHANCE, MIN_CHANCE, nearestSkin, planUpgrade, wheelArc, type Game, type GameCase, type Item, type Skin } from "./data";
import { decimalFC, normalizeGame, readAccountGame } from "./auth";
import type { AccountRow, Context, SessionAccount } from "./shared";
import { bad, BALANCE_VALUE_SQL, isRequestId, json, nowIso, readJson } from "./shared";

const valuableRarities = new Set(["Classified", "Covert", "★"]);
const randomFraction = () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000;

export function effectiveChance(base: number, mode: SessionAccount["fortune_mode"], percent: number): number {
  const normalized = Math.min(100, Math.max(0, base));
  const modifier = Math.min(100, Math.max(0, percent)) / 100;
  if (mode === "raise") return normalized + (100 - normalized) * modifier;
  if (mode === "lower") return normalized * (1 - modifier);
  return normalized;
}

export function rollCaseWithFortune(gameCase: GameCase, mode: SessionAccount["fortune_mode"], percent: number): Skin {
  const valuable = gameCase.drops.filter(({ skin }) => valuableRarities.has(skin.rarity));
  const ordinary = gameCase.drops.filter(({ skin }) => !valuableRarities.has(skin.rarity));
  const valuableChance = valuable.reduce((sum, drop) => sum + drop.chance, 0);
  const group = randomFraction() * 100 < effectiveChance(valuableChance, mode, percent) ? valuable : ordinary;
  const pool = group.length ? group : gameCase.drops;
  let roll = randomFraction() * pool.reduce((sum, drop) => sum + drop.chance, 0);
  for (const drop of pool) {
    roll -= drop.chance;
    if (roll < 0) return drop.skin;
  }
  return pool[pool.length - 1].skin;
}

function savedResponse(value: string) {
  const response = JSON.parse(value) as {
    game: Game; cost?: number | string; amount?: number | string;
    prizes?: Item[]; lost?: Item[]; reward?: Item | null;
  };
  const normalizeItem = (item: Item): Item => ({ ...item, fc_price: cappedItemPrice(item.fc_price) });
  response.game = normalizeGame(response.game);
  if (response.cost !== undefined) response.cost = decimalFC(response.cost);
  if (response.amount !== undefined) response.amount = decimalFC(response.amount);
  if (response.prizes) response.prizes = response.prizes.map(normalizeItem);
  if (response.lost) response.lost = response.lost.map(normalizeItem);
  if (response.reward) response.reward = normalizeItem(response.reward);
  return json(response);
}

export async function handleGameAction(context: Context, session: SessionAccount) {
  const body = await readJson(context.request);
  const requestId = body?.requestId;
  const action = body?.action;
  if (!isRequestId(requestId)) return bad("Некорректный идентификатор запроса.");
  if (typeof action !== "string") return bad("Неизвестное игровое действие.");
  const previous = await context.env.DB.prepare("SELECT response_json FROM game_actions WHERE account_id = ? AND request_id = ?")
    .bind(session.account_id, requestId).first<{ response_json: string }>();
  if (previous) return savedResponse(previous.response_json);

  const account = await context.env.DB.prepare(`SELECT *, ${BALANCE_VALUE_SQL} AS balance_exact FROM accounts WHERE id = ?`).bind(session.account_id).first<AccountRow>();
  if (!account) return json({ error: "Аккаунт не найден." }, 401);
  const current = readAccountGame(account);
  const balance = BigInt(current.balance);
  let next: Game = { ...current };
  let response: Record<string, unknown>;

  switch (action) {
    case "settings": {
      if (typeof body.soundEnabled === "boolean") next.soundEnabled = body.soundEnabled;
      if (typeof body.fastUpgrade === "boolean") next.fastUpgrade = body.fastUpgrade;
      if (body.upgradeChance !== undefined) {
        if (!Number.isInteger(body.upgradeChance) || Number(body.upgradeChance) < 1 || Number(body.upgradeChance) > 75) return bad("Шанс апгрейда должен быть от 1 до 75%.");
        next.upgradeChance = Number(body.upgradeChance);
      }
      response = { game: next };
      break;
    }
    case "earn":
      next = { ...next, balance: (balance + 10n).toString(), clicks: next.clicks + 1, earned: (BigInt(next.earned) + 10n).toString(), xp: next.xp + 1 };
      response = { game: next };
      break;
    case "open_case": {
      const caseId = body.caseId;
      const count = body.count;
      if (typeof caseId !== "string" || !Number.isInteger(count) || Number(count) < 1 || Number(count) > 10) return bad("Проверьте кейс и количество от 1 до 10.");
      const gameCase = CASE_BY_ID[caseId] as GameCase | undefined;
      if (!gameCase) return bad("Такого кейса нет.");
      const cost = BigInt(gameCase.price) * BigInt(Number(count));
      if (balance < cost) return json({ error: `Недостаточно FC. Не хватает ${cost - balance} FC.` }, 409);
      const prizes = Array.from({ length: Number(count) }, () => makeItem(rollCaseWithFortune(gameCase, session.fortune_mode, session.fortune_percent)));
      next = { ...next, balance: (balance - cost).toString(), inventory: [...next.inventory, ...prizes], pending: null, casesOpened: next.casesOpened + Number(count), xp: next.xp + 25 * Number(count) };
      response = { game: next, prizes, cost: cost.toString() };
      break;
    }
    case "sell_item": {
      const item = next.inventory.find((entry) => entry.uid === body.uid);
      if (typeof body.uid !== "string" || !item) return bad("Предмет уже продан или не найден.", 404);
      next = { ...next, balance: (balance + BigInt(item.fc_price)).toString(), inventory: next.inventory.filter((entry) => entry.uid !== item.uid), sold: next.sold + 1 };
      response = { game: next, amount: item.fc_price };
      break;
    }
    case "sell_items": {
      const requested = body.uids;
      if (!Array.isArray(requested) || requested.length < 1 || requested.length > 100 || requested.some((uid) => typeof uid !== "string")) return bad("Список предметов некорректен.");
      const uids = new Set(requested as string[]);
      if (uids.size !== requested.length) return bad("В списке есть повторяющиеся предметы.");
      const items = next.inventory.filter((item) => uids.has(item.uid));
      if (items.length !== uids.size) return bad("Один или несколько предметов уже отсутствуют.", 409);
      const amount = inventoryTotal(items);
      next = { ...next, balance: (balance + amount).toString(), inventory: next.inventory.filter((item) => !uids.has(item.uid)), sold: next.sold + items.length };
      response = { game: next, amount: amount.toString(), soldCount: items.length };
      break;
    }
    case "sell_all": {
      const amount = inventoryTotal(next.inventory);
      const soldCount = next.inventory.length;
      if (soldCount === 0) return bad("Инвентарь пуст.");
      next = { ...next, balance: (balance + amount).toString(), inventory: [], sold: next.sold + soldCount };
      response = { game: next, amount: amount.toString(), soldCount };
      break;
    }
    case "upgrade": {
      const uids = body.uids;
      if (!Array.isArray(uids) || uids.length < 1 || uids.length > 6 || uids.some((uid) => typeof uid !== "string")) return bad("Выберите от 1 до 6 предметов.");
      if (new Set(uids).size !== uids.length) return bad("В списке есть повторяющиеся предметы.");
      const inputs = next.inventory.filter((item) => (uids as string[]).includes(item.uid));
      if (inputs.length !== uids.length) return bad("Один или несколько предметов больше недоступны.", 409);
      const requestedChance = body.upgradeChance ?? next.upgradeChance;
      if (typeof requestedChance !== "number" || !Number.isInteger(requestedChance) || requestedChance < MIN_CHANCE || requestedChance > MAX_CHANCE) {
        return bad("Шанс апгрейда должен быть от 1 до 75%.");
      }
      const plan = planUpgrade(inventoryTotal(inputs), requestedChance);
      if (!plan) return bad("Предметы слишком дорогие для апгрейда. Убери часть предметов: награда не может стоить больше 100 млрд FC.");
      const { chance: baseChance, target } = plan;
      const actualChance = effectiveChance(baseChance, session.fortune_mode, session.fortune_percent);
      const skin = nearestSkin(target, inputs.length === 1 ? inputs[0].id : undefined);
      const success = actualChance >= 100 || (actualChance > 0 && randomFraction() * 100 < actualChance);
      // Геометрия и остановка стрелки всегда соответствуют выбранному шансу,
      // а настройка удачи влияет только на серверный результат.
      const arc = wheelArc(baseChance);
      const margin = Math.min(5, (success ? arc.span : 360 - arc.span) * 0.15);
      const from = success ? arc.start + margin : arc.start + arc.span + margin;
      const length = Math.max(0, (success ? arc.span : 360 - arc.span) - 2 * margin);
      const stop = (from + randomFraction() * length) % 360;
      const reward = success ? makeItem(skin, target) : null;
      const remaining = next.inventory.filter((item) => !(uids as string[]).includes(item.uid));
      next = { ...next, inventory: reward ? [...remaining, reward] : remaining, pending: null, upgradesTotal: next.upgradesTotal + 1, upgradesWon: next.upgradesWon + (success ? 1 : 0), xp: next.xp + 10 + (success ? 60 : 0) };
      response = { game: next, reward, lost: inputs, success, stop, chance: baseChance };
      break;
    }
    default:
      return bad("Игровое действие не поддерживается.");
  }

  const updatedAt = nowIso();
  const update = context.env.DB.prepare("UPDATE accounts SET balance_decimal = ?, game_json = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?")
    .bind(next.balance, JSON.stringify(next), updatedAt, account.id, account.version);
  const log = context.env.DB.prepare(`
    INSERT INTO game_actions (account_id, request_id, action, response_json, created_at)
    SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ? AND version = ?)
    ON CONFLICT(account_id, request_id) DO NOTHING
  `).bind(account.id, requestId, action, JSON.stringify(response), updatedAt, account.id, account.version + 1);
  const results = await context.env.DB.batch([update, log]);
  if ((results[0]?.meta?.changes ?? 0) === 1) return json(response);
  const duplicate = await context.env.DB.prepare("SELECT response_json FROM game_actions WHERE account_id = ? AND request_id = ?")
    .bind(account.id, requestId).first<{ response_json: string }>();
  if (duplicate) return savedResponse(duplicate.response_json);
  return json({ error: "Баланс или инвентарь уже изменились. Обновите страницу и повторите действие." }, 409);
}
