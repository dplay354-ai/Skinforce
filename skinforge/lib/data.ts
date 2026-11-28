// =====================================================================
//  SKINFORGE — каталог кейсов, экономика, сохранение
//
//  1) Из сырых названий (caseData.ts) собираются предметы.
//  2) Цены предметов считаются ТОЛЬКО по формуле:
//        fc_price = round_to_nice(цена_кейса × множитель_редкости)
//  3) Множители подстраиваются так, чтобы средний дроп кейса был
//     чуть ниже его цены (игрок в среднем немного в минусе).
// =====================================================================

import { COLOR_CASE_OFFERS, RAW_CASES, type Direction, type RawCase } from "./caseData";

export const MAX_ITEM_PRICE = 100_000_000_000n;

export function cappedItemPrice(value: string | number | bigint): string {
  const price = BigInt(value);
  return (price > MAX_ITEM_PRICE ? MAX_ITEM_PRICE : price).toString();
}

export type { Direction };

// ---------------------------------------------------------------------
//  ТИПЫ
// ---------------------------------------------------------------------
export type RarityId =
  | "Consumer"
  | "Industrial"
  | "Mil-Spec"
  | "Restricted"
  | "Classified"
  | "Covert"
  | "★";

export type ItemType =
  | "weapon"
  | "knife"
  | "gloves"
  | "sticker"
  | "agent"
  | "music"
  | "patch"
  | "graffiti";

export type Skin = {
  id: string;
  name: string;
  weapon: string;
  type: ItemType;
  rarity: RarityId;
  fc_price: number;
  description: string;
  image: string;
  caseId: string;
  c1: string;
  c2: string;
  look: number;
};

export type Drop = { skin: Skin; chance: number };

export type GameCase = {
  id: string;
  name: string;
  direction: Direction;
  price: string;
  blurb: string;
  kind: RawCase["kind"];
  palette: [string, string, string];
  emblem: Emblem;
  drops: Drop[];
  /** Средний возврат (1 = ровно цена кейса). Для проверки экономики. */
  rtp: number;
};

export type Emblem = "flame" | "crystal" | "shield" | "crown" | "hex" | "sparkle" | "orb" | "bolt";

/** Предмет в инвентаре игрока (копия скина со своим uid). */
export type Item = {
  uid: string;
  id: string;
  name: string;
  weapon: string;
  type: ItemType;
  rarity: RarityId;
  fc_price: string;
  description: string;
  caseId: string;
  c1: string;
  c2: string;
  look: number;
  legacy?: boolean;
};

// Если положишь настоящие картинки в /public/images/items/<кейс>/<предмет>.png
// и поставишь true — сайт попробует показывать их вместо рисунков.
export const USE_IMAGE_FILES = false;

// ---------------------------------------------------------------------
//  РЕДКОСТИ (цвета как в CS2)
// ---------------------------------------------------------------------
export const RARITY_ORDER: RarityId[] = [
  "Consumer",
  "Industrial",
  "Mil-Spec",
  "Restricted",
  "Classified",
  "Covert",
  "★",
];

export const RARITIES: Record<
  RarityId,
  {
    id: RarityId;
    ru: string;
    color: string;
    rank: number;
    chance: number;
    special: number;
    mult: [number, number];
  }
> = {
  Consumer: { id: "Consumer", ru: "Ширпотреб", color: "#b0c3d9", rank: 0, chance: 30, special: 18, mult: [0.08, 0.15] },
  Industrial: { id: "Industrial", ru: "Промышленное", color: "#5e98d9", rank: 1, chance: 25, special: 18, mult: [0.3, 0.5] },
  "Mil-Spec": { id: "Mil-Spec", ru: "Армейское", color: "#4b69ff", rank: 2, chance: 20, special: 20, mult: [0.7, 1.0] },
  Restricted: { id: "Restricted", ru: "Запрещённое", color: "#8847ff", rank: 3, chance: 13, special: 18, mult: [1.2, 1.6] },
  Classified: { id: "Classified", ru: "Засекреченное", color: "#d32ee6", rank: 4, chance: 8, special: 13, mult: [2.5, 4.0] },
  Covert: { id: "Covert", ru: "Тайное", color: "#eb4b4b", rank: 5, chance: 3, special: 10, mult: [6.0, 9.0] },
  "★": { id: "★", ru: "Редчайший", color: "#ffd24a", rank: 6, chance: 1, special: 3, mult: [15.0, 20.0] },
};

// Хранилища: шансы и множители по «ярусам» ножей / перчаток
const VAULT_TIERS = {
  "vault-knife": {
    chances: [45, 30, 18, 6, 1],
    mults: [[0.7, 1.0], [1.0, 1.5], [1.8, 2.8], [4.0, 6.0], [10.0, 15.0]] as [number, number][],
  },
  "vault-glove": {
    chances: [40, 35, 20, 4, 1],
    mults: [[0.7, 1.0], [1.0, 1.4], [1.6, 2.2], [3.0, 4.0], [8.0, 12.0]] as [number, number][],
  },
};

export const DIRECTIONS: Direction[] = [
  "Красные",
  "Синие",
  "Зелёные",
  "Белые",
  "Чёрные",
  "Особые",
  "Премиальные",
  "???",
];

export const DIRECTION_LABEL: Record<Direction, string> = {
  Красные: "Красные кейсы",
  Синие: "Синие кейсы",
  Зелёные: "Зелёные кейсы",
  Белые: "Белые кейсы",
  Чёрные: "Чёрные кейсы",
  Особые: "Особые кейсы",
  Премиальные: "Премиальная коллекция",
  "???": "???",
};

const DIRECTION_PALETTE: Record<Direction, [string, string, string]> = {
  Красные: ["#ff4d5e", "#ff8a4d", "#7a0f24"],
  Синие: ["#4d8bff", "#45d9ee", "#10307a"],
  Зелёные: ["#4ce0ac", "#9be85c", "#0b4a37"],
  Белые: ["#f4f6ff", "#b9c8ff", "#5b6a99"],
  Чёрные: ["#8b7cff", "#4a5278", "#0b0e1a"],
  Особые: ["#ffd24a", "#ff4d6d", "#3a1a5e"],
  Премиальные: ["#ffd24a", "#fff1b8", "#6b4a00"],
  "???": ["#bd8cff", "#7c55e8", "#21113f"],
};

const DIRECTION_EMBLEMS: Record<Direction, Emblem[]> = {
  Красные: ["flame", "hex", "crown", "bolt"],
  Синие: ["crystal", "orb", "bolt", "shield"],
  Зелёные: ["orb", "hex", "shield", "crystal"],
  Белые: ["sparkle", "crown", "crystal", "orb"],
  Чёрные: ["hex", "orb", "bolt", "shield"],
  Особые: ["flame", "sparkle", "crown", "bolt", "hex"],
  Премиальные: ["crown", "sparkle", "crystal", "shield", "hex"],
  "???": ["orb", "sparkle", "hex"],
};

// ---------------------------------------------------------------------
//  МАЛЕНЬКИЕ ПОМОЩНИКИ
// ---------------------------------------------------------------------

/** Стабильное «случайное» число 0..1 из строки (одно и то же при каждом запуске). */
export function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return ((h >>> 0) % 1000003) / 1000003;
}

/** Округление цены до «красивых» чисел: 10 / 50 / 100 / 250 / 500 / 1000 / ... */
export function roundToNice(value: number): number {
  const steps: [number, number][] = [
    [100, 10],
    [500, 50],
    [1000, 100],
    [2500, 250],
    [5000, 500],
    [10000, 1000],
    [25000, 2500],
    [50000, 5000],
    [100000, 10000],
    [250000, 25000],
    [500000, 50000],
  ];
  for (const [limit, step] of steps) {
    if (value < limit) return Math.max(10, Math.round(value / step) * step);
  }
  return Math.round(value / 100000) * 100000;
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s = Math.min(1, Math.max(0, s));
  l = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function tint(hex: string, dh: number, dl: number): string {
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h + dh, s, l + dl);
}

// ---------------------------------------------------------------------
//  ТИПЫ ПРЕДМЕТОВ
// ---------------------------------------------------------------------
const KNIVES = [
  "Bayonet", "M9 Bayonet", "Karambit", "Butterfly Knife", "Huntsman Knife",
  "Falchion Knife", "Navaja Knife", "Stiletto Knife", "Ursus Knife",
  "Bowie Knife", "Talon Knife", "Skeleton Knife",
];

function detectType(weapon: string): ItemType {
  if (KNIVES.includes(weapon)) return "knife";
  if (/Gloves$/.test(weapon) || weapon === "Hand Wraps") return "gloves";
  return "weapon";
}

// Запасные оружия: если название уже занято в другом кейсе, меняем ствол
const WEAPON_POOLS: string[][] = [
  ["P250", "P2000", "USP-S", "Five-SeveN", "Glock-18", "Tec-9", "CZ75-Auto", "Dual Berettas"],
  ["MP9", "MP7", "UMP-45", "MAC-10", "PP-Bizon", "P90", "MP5-SD"],
  ["AK-47", "M4A4", "M4A1-S", "Galil AR", "FAMAS", "SG 553", "AUG"],
  ["AWP", "SSG 08", "SCAR-20", "G3SG1"],
  ["Desert Eagle", "R8 Revolver"],
];

function alternatives(weapon: string): string[] {
  const pool = WEAPON_POOLS.find((p) => p.includes(weapon));
  if (!pool) return [];
  const start = pool.indexOf(weapon);
  return [...pool.slice(start + 1), ...pool.slice(0, start)];
}

function describe(type: ItemType, weapon: string, caseName: string): string {
  switch (type) {
    case "weapon":
      return `Скин для ${weapon} из кейса ${caseName}.`;
    case "knife":
      return `Коллекционный нож ${weapon} из кейса ${caseName}.`;
    case "gloves":
      return `Перчатки ${weapon} из кейса ${caseName}.`;
    case "sticker":
      return `Наклейка из коллекции кейса ${caseName}.`;
    case "agent":
      return `Агент из коллекции кейса ${caseName}.`;
    case "music":
      return `Музыкальный набор из кейса ${caseName}.`;
    case "patch":
      return `Значок (Patch) из коллекции кейса ${caseName}.`;
    default:
      return `Граффити из коллекции кейса ${caseName}.`;
  }
}

// ---------------------------------------------------------------------
//  СБОРКА КЕЙСОВ
// ---------------------------------------------------------------------
type Draft = {
  tier: number;
  weapon: string;
  pattern: string;
  type: ItemType;
  rarity: RarityId;
  chance: number;
  lo: number;
  hi: number;
};

const EXTRA_SUFFIX: Record<string, string[]> = {
  graffiti: ["Tag", "Splash", "Mark", "Sigil", "Stencil", "Drip", "Spray"],
  sticker: ["Holo", "Foil", "Glitter", "Crest", "Emblem", "Spark", "Seal"],
  patch: ["Badge", "Insignia", "Chevron", "Crest", "Pin", "Rank", "Banner"],
  music: ["Anthem", "Overture", "Echoes", "Pulse", "Theme", "Drop", "Rhythm"],
  agent: ["Operative", "Specialist", "Vanguard", "Sentinel", "Ranger", "Marshal", "Warden"],
};

function parseTier(text: string): { weapon: string; pattern: string }[] {
  return text
    .split(", ")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [weapon, pattern] = chunk.split(" | ");
      return { weapon: weapon.trim(), pattern: pattern.trim() };
    });
}

const usedNames = new Set<string>();

function claimName(weapon: string, pattern: string, type: ItemType, raw: RawCase) {
  const key = (w: string, p: string) => `${w} | ${p}`.toLowerCase();
  if (!usedNames.has(key(weapon, pattern))) {
    usedNames.add(key(weapon, pattern));
    return { weapon, pattern };
  }
  if (type === "weapon" && raw.kind === "standard") {
    for (const alt of alternatives(weapon)) {
      if (!usedNames.has(key(alt, pattern))) {
        usedNames.add(key(alt, pattern));
        return { weapon: alt, pattern };
      }
    }
  }
  let candidate = `${pattern} ${raw.name}`;
  let n = 2;
  while (usedNames.has(key(weapon, candidate))) candidate = `${pattern} ${raw.name} ${n++}`;
  usedNames.add(key(weapon, candidate));
  return { weapon, pattern: candidate };
}

function buildCase(raw: RawCase, indexInDirection: number): GameCase {
  const drafts: Draft[] = [];
  const vault = raw.kind === "vault-knife" || raw.kind === "vault-glove" ? VAULT_TIERS[raw.kind] : null;

  // 1. Предметы по ярусам
  raw.tiers.forEach((text, tier) => {
    const rarity: RarityId = vault ? "★" : RARITY_ORDER[tier];
    const entries = parseTier(text).map((e) => ({
      ...e,
      type: detectType(e.weapon),
      extra: false,
    }));

    // Дополнительные предметы других типов (наклейки, граффити, агенты...)
    if (raw.extras && tier <= 4) {
      const kinds = ["graffiti", "sticker", "patch", "music", "agent"] as const;
      const kind = kinds[tier];
      const pool = EXTRA_SUFFIX[kind];
      const suffix = pool[Math.floor(hash01(`${raw.id}:${kind}`) * pool.length)];
      const label = { graffiti: "Graffiti", sticker: "Sticker", patch: "Patch", music: "Music Kit", agent: "Agent" }[kind];
      entries.push({ weapon: label, pattern: `${titleCase(raw.name)} ${suffix}`, type: kind, extra: true });
    }

    const tierChance = vault
      ? vault.chances[tier]
      : raw.kind === "special"
        ? RARITIES[rarity].special
        : RARITIES[rarity].chance;
    const range = vault ? vault.mults[tier] : RARITIES[rarity].mult;

    entries.forEach((e) =>
      drafts.push({
        tier,
        weapon: e.weapon,
        pattern: e.pattern,
        type: e.type,
        rarity,
        chance: tierChance / entries.length,
        lo: range[0],
        hi: range[1],
      })
    );
  });

  // 2. Цены: по формуле цена_кейса × множитель, подгонка среднего дропа
  const target = 0.985;
  const spread = raw.kind === "standard" ? 0.38 : 1;
  let bestErr = Infinity;
  let bestPrices: number[] = [];
  let bestRtp = 0;
  for (let attempt = 0; attempt < 220; attempt++) {
    const mult = drafts.map((d, i) => d.lo + (d.hi - d.lo) * hash01(`${raw.id}:${i}:${attempt}`) * spread);
    const ev = drafts.reduce((sum, d, i) => sum + (d.chance / 100) * mult[i], 0);
    const k = raw.kind === "standard" ? 1 : target / ev;
    const prices = mult.map((m) => roundToNice(raw.price * m * k));
    const rtp = drafts.reduce((sum, d, i) => sum + (d.chance / 100) * prices[i], 0) / raw.price;
    const err = Math.abs(rtp - target);
    if (err < bestErr) {
      bestErr = err;
      bestPrices = prices;
      bestRtp = rtp;
    }
  }

  // 3. Итоговые предметы
  const palette = DIRECTION_PALETTE[raw.direction];
  const hueShift = ((indexInDirection * 11) % 40) - 14;
  const emblems = DIRECTION_EMBLEMS[raw.direction];

  const drops: Drop[] = drafts.map((d, i) => {
    const claimed = claimName(d.weapon, d.pattern, d.type, raw);
    const knifeLike = d.type === "knife" || d.type === "gloves";
    const name = `${knifeLike ? "★ " : ""}${claimed.weapon} | ${claimed.pattern}`;
    const id = `${raw.id}__${slug(`${claimed.weapon}-${claimed.pattern}`)}`;
    const h1 = hash01(`${id}:a`);
    const h2 = hash01(`${id}:b`);
    const h3 = hash01(`${id}:c`);
    const skin: Skin = {
      id,
      name,
      weapon: claimed.weapon,
      type: d.type,
      rarity: d.rarity,
      fc_price: Math.min(bestPrices[i], Number(MAX_ITEM_PRICE)),
      description: describe(d.type, claimed.weapon, raw.name),
      image: `/images/items/${raw.id}/${id}.png`,
      caseId: raw.id,
      c1: tint(palette[0], hueShift + (h1 - 0.5) * 26, (h2 - 0.5) * 0.12),
      c2: tint(h3 < 0.5 ? palette[1] : palette[2], hueShift + (h2 - 0.5) * 26, (h1 - 0.5) * 0.1),
      look: Math.floor(hash01(`${id}:look`) * 1000000),
    };
    return { skin, chance: d.chance };
  });

  return {
    id: raw.id,
    name: raw.name,
    direction: raw.direction,
    price: String(raw.price),
    blurb: raw.blurb,
    kind: raw.kind,
    palette: [
      tint(palette[0], hueShift, 0),
      tint(palette[1], hueShift, 0),
      palette[2],
    ],
    emblem: emblems[indexInDirection % emblems.length],
    drops,
    rtp: bestRtp,
  };
}

const directionCounters: Record<string, number> = {};

const baseCases = RAW_CASES.map((raw) => {
  const index = directionCounters[raw.direction] ?? 0;
  directionCounters[raw.direction] = index + 1;
  return buildCase(raw, index);
});

function buildColorOffer(gameCase: GameCase, previousCase: GameCase | undefined): GameCase {
  const offer = COLOR_CASE_OFFERS[gameCase.id];
  if (!offer) return gameCase;

  const skins = gameCase.drops.map(({ skin }) => skin).filter(
    ({ type }) => type === "weapon" || type === "knife" || type === "gloves",
  );
  // Share one mid-tier skin with the neighboring case in the same collection.
  // Keep its catalog identity and price, and split the current case's weight.
  if (previousCase?.direction === gameCase.direction) {
    const shared = previousCase.drops.find(({ skin }) => skin.rarity === "Restricted" && skin.type === "weapon");
    if (shared) skins.push(shared.skin);
  }

  const drops = RARITY_ORDER.flatMap((rarity, index) => {
    const tier = skins.filter((skin) => skin.rarity === rarity);
    const weight = offer.weights[index];
    return weight > 0 ? tier.map((skin) => ({ skin, chance: weight / tier.length })) : [];
  });
  const expected = drops.reduce((sum, { skin, chance }) => sum + skin.fc_price * chance / 100, 0);
  return { ...gameCase, price: String(offer.price), drops, rtp: expected / offer.price };
}

export const CASES: GameCase[] = baseCases.map((gameCase, index) => buildColorOffer(gameCase, baseCases[index - 1]));

export const CASE_BY_ID: Record<string, GameCase> = Object.fromEntries(CASES.map((c) => [c.id, c]));

export const ALL_SKINS: Skin[] = baseCases.flatMap((c) => c.drops.map((d) => d.skin));

export const SKIN_BY_ID: Record<string, Skin> = Object.fromEntries(ALL_SKINS.map((s) => [s.id, s]));

export const SKINS_BY_PRICE: Skin[] = [...ALL_SKINS].sort((a, b) => a.fc_price - b.fc_price);

// ---------------------------------------------------------------------
//  ИГРОВАЯ ЛОГИКА
// ---------------------------------------------------------------------

/** Выбор выпавшего предмета строго по шансам кейса. */
export function rollDrop(gameCase: GameCase): Skin {
  let roll = Math.random() * 100;
  for (const drop of gameCase.drops) {
    roll -= drop.chance;
    if (roll < 0) return drop.skin;
  }
  return gameCase.drops[gameCase.drops.length - 1].skin;
}

export function makeUid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function makeItem(skin: Skin, priceOverride?: bigint): Item {
  return {
    uid: makeUid(),
    id: skin.id,
    name: skin.name,
    weapon: skin.weapon,
    type: skin.type,
    rarity: skin.rarity,
    fc_price: cappedItemPrice(priceOverride ?? skin.fc_price),
    description: skin.description,
    caseId: skin.caseId,
    c1: skin.c1,
    c2: skin.c2,
    look: skin.look,
  };
}

/** Ближайший по цене скин не дороже цели (для результата апгрейда). */
export function nearestSkin(targetPrice: bigint, excludeId?: string): Skin {
  let best = SKINS_BY_PRICE[0];
  for (const skin of SKINS_BY_PRICE) {
    if (skin.fc_price > targetPrice) break;
    if (skin.id !== excludeId) best = skin;
  }
  return best;
}

// ---------------------------------------------------------------------
//  Помощники, которые используют случайность. Вызываются только при клике
//  (никогда во время отрисовки страницы).
// ---------------------------------------------------------------------
let keyCounter = 0;

/** Новый уникальный номер (для ключей анимаций). */
export function nextKey(): number {
  return ++keyCounter;
}

export const mod360 = (value: number): number => ((value % 360) + 360) % 360;

export type ReelLane = { items: (Skin | Item)[]; winIndex: number };

/** The server prize occupies one specific slot, even when decoys share its skin ID. */
export function buildReel(
  gameCase: GameCase,
  winner: Item,
  length: number,
  winIndex: number,
): ReelLane {
  const items: (Skin | Item)[] = Array.from({ length }, () => rollDrop(gameCase));
  items[winIndex] = winner;
  return { items, winIndex };
}

export type Particle = { id: number; x: number; y: number; s: number; d: number };

/** Золотые частицы для ★. */
export function makeParticles(count = 32): Particle[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const dist = 170 + Math.random() * 280;
    return { id: i, x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, s: 5 + Math.random() * 9, d: Math.random() * 0.15 };
  });
}

/**
 * Зона победы на колесе апгрейда.
 * Сектор занимает ровно «шанс»% окружности и симметрично расположен относительно нижней точки.
 * Углы считаются по часовой стрелке от верха (0° = вверх), поэтому центр сектора — 180°.
 */
export function wheelArc(chance: number): { start: number; span: number } {
  const span = chance * 3.6;
  return { start: mod360(180 - span / 2), span };
}

/**
 * Бросок апгрейда. Сначала решается результат, потом выбирается угол остановки стрелки
 * ВНУТРИ нужной зоны, поэтому картинка и логика не могут разойтись.
 */
export function rollUpgrade(chance: number): { success: boolean; stop: number } {
  const success = Math.random() * 100 < chance;
  const { start, span } = wheelArc(chance);
  const margin = Math.min(5, (success ? span : 360 - span) * 0.15);
  const from = success ? start + margin : start + span + margin;
  const length = (success ? span : 360 - span) - 2 * margin;
  return { success, stop: mod360(from + Math.random() * length) };
}

/** Попал ли угол стрелки в зелёную зону (для проверки). */
export function isInWinZone(angle: number, chance: number): boolean {
  const { start, span } = wheelArc(chance);
  return mod360(angle - start) <= span;
}

// ---------------------------------------------------------------------
//  Шанс апгрейда и «ТОП-ДРОП»
// ---------------------------------------------------------------------
export const MIN_CHANCE = 1;
export const MAX_CHANCE = 75;
export const DEFAULT_CHANCE = 20;
export const FAST_UPGRADE_MS = 1000;
export const NORMAL_UPGRADE_MS = 5600;

export function planUpgrade(total: bigint, requestedChance: number): { chance: number; target: bigint } | null {
  const scaledTotal = total * 100n;
  const minimum = (scaledTotal + MAX_ITEM_PRICE - 1n) / MAX_ITEM_PRICE;
  if (minimum > BigInt(MAX_CHANCE)) return null;
  const chance = Math.max(sanitizeChance(requestedChance), Number(minimum));
  return { chance, target: scaledTotal / BigInt(chance) };
}

/** Любое значение → допустимый шанс (иначе стандартный 20%). Используется и при загрузке сохранения. */
export function sanitizeChance(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_CHANCE && value <= MAX_CHANCE
    ? value
    : DEFAULT_CHANCE;
}

/** Проверка числа, которое игрок ввёл в окне «Настроить проценты». */
export function validateChance(raw: string): { ok: true; value: number } | { ok: false; message: string } {
  const text = raw.trim();
  if (!/^-?\d+$/.test(text)) return { ok: false, message: "Введите целое число от 1 до 75%." };
  const value = Number(text);
  if (value < MIN_CHANCE) return { ok: false, message: "Такое значение нельзя установить. Минимальный шанс — 1%." };
  if (value > MAX_CHANCE) return { ok: false, message: "Такое значение нельзя установить. Максимальный шанс — 75%." };
  return { ok: true, value };
}

/** ТОП-ДРОП: стоимость выпавшего предмета в 3 раза или больше цены открытого кейса. */
export function isTopDrop(itemPrice: string, casePrice: string): boolean {
  return BigInt(itemPrice) >= BigInt(casePrice) * 3n;
}

export function levelInfo(xp: number) {
  const level = Math.floor(Math.sqrt(xp / 50)) + 1;
  const from = 50 * (level - 1) ** 2;
  const to = 50 * level ** 2;
  return { level, progress: (xp - from) / (to - from), into: xp - from, need: to - from };
}

export function fmt(value: number | string | bigint): string {
  return (typeof value === "number" ? Math.round(value) : BigInt(value)).toLocaleString("ru-RU");
}

export function compareFC(a: string | number, b: string | number): number {
  const difference = BigInt(a) - BigInt(b);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

export function inventoryTotal(items: readonly Item[]): bigint {
  return items.reduce((sum, item) => sum + BigInt(item.fc_price), 0n);
}

export function sortRank(a: { rarity: RarityId; fc_price: string | number }, b: { rarity: RarityId; fc_price: string | number }) {
  return RARITIES[b.rarity].rank - RARITIES[a.rarity].rank || compareFC(b.fc_price, a.fc_price);
}

// ---------------------------------------------------------------------
//  СОХРАНЕНИЕ (localStorage), версия 3 + перенос из версии 2
// ---------------------------------------------------------------------
export type Game = {
  balance: string;
  inventory: Item[];
  xp: number;
  clicks: number;
  earned: string;
  casesOpened: number;
  upgradesWon: number;
  upgradesTotal: number;
  sold: number;
  soundEnabled: boolean;
  /** Выбранный шанс апгрейда (целое число от 1 до 75). */
  upgradeChance: number;
  /** Быстрая прокрутка апгрейда (⚡): меняет только скорость анимации. */
  fastUpgrade: boolean;
  /** Выпавшие предметы до окончания анимации. При перезагрузке выдаются сразу. */
  pending: Item[] | null;
};

export const START_BALANCE = 1500;

export const DEFAULT_GAME: Game = {
  balance: String(START_BALANCE),
  inventory: [],
  xp: 0,
  clicks: 0,
  earned: "0",
  casesOpened: 0,
  upgradesWon: 0,
  upgradesTotal: 0,
  sold: 0,
  soundEnabled: true,
  upgradeChance: 20,
  fastUpgrade: false,
  pending: null,
};

const SAVE_KEY = "skinforge-save-v3";
const OLD_SAVE_KEY = "skinforge-save-v2";

const OLD_RARITY: Record<string, RarityId> = {
  ОБЫЧНЫЙ: "Consumer",
  НЕОБЫЧНЫЙ: "Industrial",
  РЕДКИЙ: "Mil-Spec",
  ЭПИЧЕСКИЙ: "Restricted",
  УЛУЧШЕННЫЙ: "Restricted",
  ЛЕГЕНДАРНЫЙ: "Classified",
  МИФИЧЕСКИЙ: "Covert",
  УНИКАЛЬНЫЙ: "★",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" && value ? value : fallback;
}

/** Безопасно превращает любые сохранённые данные (старые или новые) в предмет. */
export function sanitizeItem(raw: unknown): Item | null {
  if (!isObject(raw)) return null;
  const name = str(raw.name);
  if (!name) return null;

  // Новый формат
  if (typeof raw.fc_price === "number" || (typeof raw.fc_price === "string" && /^\d+$/.test(raw.fc_price))) {
    const rarity = (str(raw.rarity) in RARITIES ? str(raw.rarity) : "Consumer") as RarityId;
    const types: ItemType[] = ["weapon", "knife", "gloves", "sticker", "agent", "music", "patch", "graffiti"];
    const type = types.includes(raw.type as ItemType) ? (raw.type as ItemType) : "weapon";
    return {
      uid: str(raw.uid, makeUid()),
      id: str(raw.id, slug(name)),
      name,
      weapon: str(raw.weapon, name.split(" | ")[0]),
      type,
      rarity,
      fc_price: cappedItemPrice(typeof raw.fc_price === "string" ? raw.fc_price : Math.max(0, Math.round(num(raw.fc_price)))),
      description: str(raw.description, ""),
      caseId: str(raw.caseId, ""),
      c1: str(raw.c1, "#6688ff"),
      c2: str(raw.c2, "#9365ff"),
      look: num(raw.look, Math.floor(hash01(name) * 1000000)),
      legacy: raw.legacy === true ? true : undefined,
    };
  }

  // Старый формат (версия 2): { id, name, price, rarity: "РЕДКИЙ", color }
  if (typeof raw.price === "number") {
    const color = str(raw.color, "#6688ff");
    return {
      uid: makeUid(),
      id: `legacy-${slug(name) || "item"}`,
      name,
      weapon: "Classic",
      type: /knife|blade/i.test(name) ? "knife" : "weapon",
      rarity: OLD_RARITY[str(raw.rarity).toUpperCase()] ?? "Industrial",
      fc_price: cappedItemPrice(Math.max(0, Math.round(num(raw.price)))),
      description: "Предмет из первой версии SKINFORGE.",
      caseId: "",
      c1: color,
      c2: tint(color.startsWith("#") && color.length === 7 ? color : "#6688ff", 40, -0.15),
      look: Math.floor(hash01(name) * 1000000),
      legacy: true,
    };
  }
  return null;
}

function sanitizeInventory(value: unknown): Item[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const entry of value) {
    const item = sanitizeItem(entry);
    if (!item) continue;
    if (seen.has(item.uid)) item.uid = makeUid();
    seen.add(item.uid);
    out.push(item);
  }
  return out;
}

function savedFC(value: unknown, fallback: number): string {
  return typeof value === "string" && /^\d+$/.test(value)
    ? value
    : BigInt(Math.max(0, Math.trunc(num(value, fallback)))).toString();
}

export function loadGame(): Game {
  try {
    const saved = localStorage.getItem(SAVE_KEY);
    if (saved) {
      const data: unknown = JSON.parse(saved);
      if (isObject(data)) {
        const inventory = sanitizeInventory(data.inventory);
        const pendingItems = (Array.isArray(data.pending) ? data.pending : data.pending ? [data.pending] : [])
          .map(sanitizeItem)
          .filter((item): item is Item => item !== null);
        inventory.push(...pendingItems); // незавершённое открытие выдаёт все предметы сразу
        return {
          balance: savedFC(data.balance, START_BALANCE),
          inventory,
          xp: Math.max(0, num(data.xp)),
          clicks: Math.max(0, num(data.clicks)),
          earned: savedFC(data.earned, 0),
          casesOpened: Math.max(0, num(data.casesOpened)),
          upgradesWon: Math.max(0, num(data.upgradesWon)),
          upgradesTotal: Math.max(0, num(data.upgradesTotal)),
          sold: Math.max(0, num(data.sold)),
          soundEnabled: typeof data.soundEnabled === "boolean" ? data.soundEnabled : true,
          upgradeChance: sanitizeChance(data.upgradeChance),
          fastUpgrade: data.fastUpgrade === true,
          pending: null,
        };
      }
    }

    const old = localStorage.getItem(OLD_SAVE_KEY);
    if (old) {
      const data: unknown = JSON.parse(old);
      if (isObject(data)) {
        const clicks = Math.max(0, num(data.clicks));
        return {
          ...DEFAULT_GAME,
          balance: savedFC(data.balance, START_BALANCE),
          inventory: sanitizeInventory(data.inventory),
          clicks,
          earned: savedFC(clicks * 10, 0),
          soundEnabled: typeof data.soundEnabled === "boolean" ? data.soundEnabled : true,
        };
      }
    }
  } catch {
    console.warn("Не удалось загрузить сохранение SKINFORGE.");
  }
  return { ...DEFAULT_GAME };
}

export function saveGame(game: Game): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 3, ...game }));
  } catch {
    console.warn("Не удалось сохранить данные SKINFORGE.");
  }
}
