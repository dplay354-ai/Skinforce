"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CaseArt, Icon, SkinArt, type IconName } from "../components/Visuals";
import UpgradeWheel, { type WheelOutcome } from "../components/UpgradeWheel";
import {
  ALL_SKINS,
  CASES,
  CASE_BY_ID,
  DIRECTIONS,
  DIRECTION_LABEL,
  RARITIES,
  RARITY_ORDER,
  DEFAULT_GAME,
  FAST_UPGRADE_MS,
  MAX_CHANCE,
  MIN_CHANCE,
  NORMAL_UPGRADE_MS,
  buildReel,
  compareFC,
  fmt,
  inventoryTotal,
  isTopDrop,
  levelInfo,
  makeParticles,
  mod360,
  nearestSkin,
  nextKey,
  planUpgrade,
  sortRank,
  validateChance,
  type Direction,
  type Drop,
  type Game,
  type GameCase,
  type Item,
  type ItemType,
  type Particle,
  type RarityId,
  type ReelLane,
  type Skin,
} from "../lib/data";
import { useLater, useToast } from "../lib/hooks";
import { setSoundEnabled, sfx, watchTicks } from "../lib/sound";

// =====================================================================
//  SKINFORGE — главная страница и вся игровая логика
// =====================================================================

type Page = "Главная" | "Кейсы" | "Скины" | "Апгрейд" | "Заработать" | "Инвентарь" | "Профиль";

const PAGES: { name: Page; icon: IconName }[] = [
  { name: "Главная", icon: "home" },
  { name: "Кейсы", icon: "cases" },
  { name: "Скины", icon: "skins" },
  { name: "Апгрейд", icon: "upgrade" },
  { name: "Заработать", icon: "earn" },
  { name: "Инвентарь", icon: "inventory" },
  { name: "Профиль", icon: "profile" },
];

const CHANCES = [1, 10, 20, 30, 50, 75];

// Рулетка: ширина карточки + промежуток = шаг ленты
const ITEM_W = 128;
const ITEM_GAP = 8;
const PITCH = ITEM_W + ITEM_GAP;
const REEL_LEN = 46;
const WIN_INDEX = 38;
const BATCH_REEL_LEN = 32;
const BATCH_WIN_INDEX = 24;
const REEL_MS = 6800;
const FAST_REEL_MS = 1800;
const MAX_SELECT = 6;
const NEEDLE_TURNS = 6;
const NEEDLE_TURNS_FAST = 3;
const TOP_DROP_MS = 2600;
const CASE_QUANTITIES = Array.from({ length: 10 }, (_, i) => i + 1);

const TYPE_LABEL: Record<ItemType, string> = {
  weapon: "Оружие",
  knife: "Ножи",
  gloves: "Перчатки",
  sticker: "Наклейки",
  agent: "Агенты",
  music: "Музыка",
  patch: "Значки",
  graffiti: "Граффити",
};

const POPULAR_CASES = ["red", "frost", "emerald", "shadow", "666", "premium-1"];

const SORTED_DROPS: Record<string, Drop[]> = Object.fromEntries(
  CASES.map((c) => [c.id, [...c.drops].sort((a, b) => sortRank(a.skin, b.skin))])
);

const FEATURED_SKINS = ALL_SKINS.filter((s) => s.rarity === "Covert" || s.rarity === "★")
  .filter((_, i) => i % 9 === 0)
  .slice(0, 6);

type CardItem = {
  name: string;
  weapon: string;
  type: ItemType;
  rarity: RarityId;
  fc_price: number | string;
  c1: string;
  c2: string;
  look: number;
  id?: string;
  caseId?: string;
};

const vars = (o: Record<string, string | number>) => o as unknown as CSSProperties;

function splitName(name: string): [string, string] {
  const i = name.indexOf(" | ");
  return i < 0 ? ["", name] : [name.slice(0, i), name.slice(i + 3)];
}

type CaseSpin = { id: number; deadline: number; winIndex: number };

function caseSpinDeadline(durationMs: number) {
  return performance.now() + durationMs;
}

function CaseReel({ items, spin, opening, laneIndex, batch, idleLength, onSettle }: {
  items: (Skin | Item)[];
  spin?: CaseSpin;
  opening: boolean;
  laneIndex: number;
  batch?: boolean;
  idleLength?: number;
  onSettle: (id: number, laneIndex: number) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const winnerRef = useRef<HTMLDivElement>(null);
  const spinId = spin?.id;
  const deadline = spin?.deadline;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const pointer = pointerRef.current;
    const track = trackRef.current;
    const winner = winnerRef.current;
    if (spinId === undefined || deadline === undefined || !viewport || !pointer || !track || !winner) return;

    const center = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return rect.left + rect.width / 2;
    };
    const currentX = () => {
      const matrix = getComputedStyle(track).transform;
      return matrix === "none" ? 0 : new DOMMatrixReadOnly(matrix).m41;
    };
    const transform = (x: number) => `translateX(${x}px)`;
    let animation: Animation | undefined;
    let stopTicks: (() => void) | undefined;
    let destination: number | undefined;
    let settled = !opening;

    const align = (animate: boolean) => {
      // Read the rendered centers, including the current transform and any flex gap.
      const from = currentX();
      const target = from + center(pointer) - center(winner);
      if (animate && animation && destination !== undefined && Math.abs(target - destination) < 0.05) return;
      destination = target;
      animation?.cancel();
      const remaining = deadline - performance.now();
      if (!animate || remaining <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        track.style.transform = transform(target);
        if (!settled) {
          settled = true;
          stopTicks?.();
          onSettle(spinId, laneIndex);
        }
        return;
      }

      track.style.transform = transform(from);
      animation = track.animate(
        [{ transform: transform(from) }, { transform: transform(target) }],
        { duration: remaining, easing: "cubic-bezier(0.1, 0.78, 0.12, 1)", fill: "forwards" },
      );
      animation.onfinish = () => align(false);
      if (laneIndex === 0 && !stopTicks && track.children.length > 1) {
        const pitch = center(track.children[1]) - center(track.children[0]);
        if (pitch > 0) {
          stopTicks = watchTicks(() => center(pointer) - center(track.children[0]) + pitch / 2, pitch, remaining, (p) => sfx.tick(p));
        }
      }
    };

    align(opening);
    const observer = new ResizeObserver(() => align(!settled));
    observer.observe(viewport);
    observer.observe(track);
    return () => {
      observer.disconnect();
      animation?.cancel();
      stopTicks?.();
    };
  }, [deadline, laneIndex, onSettle, opening, spinId]);

  return (
    <div className={`reel-window${batch ? " batch-reel-window" : ""}`} ref={viewportRef}>
      <div className="reel-pointer" ref={pointerRef} />
      <div
        ref={trackRef}
        className={`reel-track${batch ? " batch-reel-track" : ""}${spin ? "" : " idle"}`}
        style={vars({ "--iw": `${ITEM_W}px`, "--gap": `${ITEM_GAP}px`, "--loop": `${-(idleLength ?? 0) * PITCH}px` })}
      >
        {items.map((skin, index) => {
          const [weaponLine, finish] = splitName(skin.name);
          const winner = index === spin?.winIndex;
          return (
            <div
              key={index}
              ref={winner ? winnerRef : undefined}
              className={`reel-item${winner && !opening ? " won" : ""}`}
              data-item-id={skin.id}
              data-prize-uid={winner && "uid" in skin ? skin.uid : undefined}
              data-rarity={skin.rarity}
              style={vars({ "--rc": RARITIES[skin.rarity].color })}
            >
              <div className="reel-art"><SkinArt item={skin} /></div>
              <strong>{finish}</strong>
              <span>{weaponLine}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function caseWord(count: number): string {
  const lastTwo = count % 100;
  if (lastTwo >= 11 && lastTwo <= 14) return "кейсов";
  switch (count % 10) {
    case 1:
      return "кейс";
    case 2:
    case 3:
    case 4:
      return "кейса";
    default:
      return "кейсов";
  }
}


// ---------------------------------------------------------------------
//  Мелкие компоненты
// ---------------------------------------------------------------------
function SkinCard({
  item,
  badge,
  actions,
  selected,
  disabled,
  onClick,
}: {
  item: CardItem;
  badge?: ReactNode;
  actions?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const [weaponLine, finish] = splitName(item.name);
  const clickable = !!onClick && !disabled;
  return (
    <div
      className={`skin${selected ? " selected" : ""}${clickable ? " clickable" : ""}${disabled ? " disabled" : ""}`}
      data-rarity={item.rarity}
      style={vars({ "--rc": RARITIES[item.rarity].color })}
      onClick={clickable ? onClick : undefined}
    >
      <div className="skin-art">
        <SkinArt item={item} />
        {badge && <span className="skin-badge">{badge}</span>}
      </div>
      <div className="skin-info">
        <span className="skin-weapon">{weaponLine}</span>
        <strong className="skin-name">{finish}</strong>
        <div className="skin-meta">
          <span className="rar">{item.rarity}</span>
          <span className="price">{fmt(item.fc_price)} FC</span>
        </div>
      </div>
      {actions && <div className="skin-actions">{actions}</div>}
    </div>
  );
}

function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

function CaseCard({
  c,
  expanded,
  onToggle,
  onOpen,
}: {
  c: GameCase;
  /** undefined = ещё ни разу не раскрывали */
  expanded: boolean | undefined;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const mystery = c.direction === "???";
  const priceGroups = mystery ? fmt(c.price).split(/\s+/) : [];
  return (
    <article
      className={`case-card${mystery ? " mystery-card" : ""}`}
      style={vars({ "--c1": c.palette[0], "--c2": c.palette[1], "--c3": c.palette[2] })}
    >
      <button className="case-hit" onClick={onOpen} aria-label={`Открыть страницу кейса ${c.name}`}>
        <div className="case-art-wrap">
          <CaseArt palette={c.palette} emblem={c.emblem} />
        </div>
        <h3>{c.name}</h3>
        <p>{c.blurb}</p>
      </button>
      <div className="case-foot">
        {mystery ? (
          <span className="price num mystery-price">
            {priceGroups.map((group, index) => (
              <span key={index}>{index === priceGroups.length - 1 ? `${group} FC` : `${group} `}</span>
            ))}
          </span>
        ) : <span className="price num">{fmt(c.price)} FC</span>}
        <button className="btn primary sm" onClick={onOpen}>
          Открыть
        </button>
      </div>
      <button className="case-toggle" onClick={onToggle} aria-expanded={!!expanded}>
        <span>Содержимое кейса</span>
        <span className={`chev${expanded ? " up" : ""}`}>
          <Icon name="chevron" size={16} />
        </span>
      </button>
      <div className={`case-drawer${expanded ? " open" : ""}`}>
        <div className="case-drawer-inner">
          {expanded !== undefined && (
            <ul className="drawer-list">
              {SORTED_DROPS[c.id].map(({ skin, chance }) => {
                const [weaponLine, finish] = splitName(skin.name);
                return (
                  <li key={skin.id} style={vars({ "--rc": RARITIES[skin.rarity].color })}>
                    <div className="drawer-art">
                      <SkinArt item={skin} />
                    </div>
                    <div className="drawer-text">
                      <b>{finish}</b>
                      <span>{weaponLine}</span>
                    </div>
                    <div className="drawer-meta">
                      <span className="rar">
                        <i className="dot" />
                        {skin.rarity}
                      </span>
                      <b>{fmt(skin.fc_price)} FC</b>
                      <small>{chance < 1 ? chance.toFixed(2) : chance.toFixed(1)}%</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

// =====================================================================
//  ГЛАВНЫЙ КОМПОНЕНТ
// =====================================================================
export default function Home() {
  // ----- сохраняемое состояние игры -----
  const [game, setGame] = useState<Game>(DEFAULT_GAME);
  const [loaded, setLoaded] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<{ username: string; role: "player" | "owner" } | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const upgradeMs = game.fastUpgrade ? FAST_UPGRADE_MS : NORMAL_UPGRADE_MS;

  // ----- интерфейс -----
  const [page, setPage] = useState<Page>("Главная");
  const [caseId, setCaseId] = useState<string | null>(null);
  const [dir, setDir] = useState<Direction | "Все">("Все");
  const [drawers, setDrawers] = useState<Record<string, boolean>>({});
  const [toast, showToast] = useToast();
  const later = useLater();

  // ----- открытие кейса -----
  const [opening, setOpening] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [fastScroll, setFastScroll] = useState(false);
  const [openCount, setOpenCount] = useState(1);
  const [countMenuOpen, setCountMenuOpen] = useState(false);
  const [batchResults, setBatchResults] = useState<Item[] | null>(null);
  const [batchSummary, setBatchSummary] = useState<{ count: number; totalValue: bigint } | null>(null);
  const [caseRound, setCaseRound] = useState<{
    id: number;
    caseId: string;
    deadline: number;
    lanes: ReelLane[];
  } | null>(null);
  const pendingCase = useRef<{ id: number; lanes: Set<number>; reveal: () => void } | null>(null);
  const countPickerRef = useRef<HTMLDivElement | null>(null);
  const [result, setResult] = useState<Item | null>(null);
  const [fx, setFx] = useState<{ key: number; color: string; opacity: number } | null>(null);
  const [shaking, setShaking] = useState(false);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [particleColor, setParticleColor] = useState("#ffd24a");
  const [topDrop, setTopDrop] = useState<{ item: Item; casePrice: string } | null>(null);

  // ----- апгрейд -----
  const [sourceUids, setSourceUids] = useState<string[]>([]);
  const [needle, setNeedle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [lockedSources, setLockedSources] = useState<Item[]>([]);
  const [upgradeSyncBlocked, setUpgradeSyncBlocked] = useState(false);
  const upgradeRunRef = useRef(false);
  const [outcome, setOutcome] = useState<WheelOutcome>(null);
  const [roundChance, setRoundChance] = useState<number | null>(null);
  const [upgradeModal, setUpgradeModal] = useState<{ gained: Item; lost: Item[] } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chanceInput, setChanceInput] = useState("");
  const [chanceError, setChanceError] = useState("");

  // ----- инвентарь -----
  const [invSort, setInvSort] = useState<"price-desc" | "price-asc" | "rarity" | "name">("price-desc");
  const [confirmSell, setConfirmSell] = useState(false);
  const [invRarity, setInvRarity] = useState<RarityId | "Все">("Все");
  const [invType, setInvType] = useState<ItemType | "Все">("Все");

  // ----- каталог скинов -----
  const [skRarity, setSkRarity] = useState<RarityId | "Все">("Все");
  const [skType, setSkType] = useState<ItemType | "Все">("Все");
  const [skDir, setSkDir] = useState<Direction | "Все">("Все");
  const [skSort, setSkSort] = useState<"rarity" | "price-asc" | "price-desc" | "name">("rarity");
  const [skQuery, setSkQuery] = useState("");
  const [skMore, setSkMore] = useState({ key: "", count: 48 });

  // ----- заработок -----
  const [floaters, setFloaters] = useState<number[]>([]);

  // ----- ссылки на элементы -----
  const needleRef = useRef<HTMLDivElement | null>(null);

  // ----- загрузка и сохранение -----
  useEffect(() => {
    // Читаем сохранение только в браузере, уже после первой отрисовки (так нет ошибок гидратации).
    fetch("/api/auth/me", { cache: "no-store" }).then(async (response) => {
      const data = await response.json();
      if (data.authenticated) { setUser(data.user); setGame(data.game); setLoaded(true); }
    }).catch(() => {}).finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!countMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!countPickerRef.current?.contains(event.target as Node)) setCountMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCountMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [countMenuOpen]);

  useEffect(() => {
    setSoundEnabled(game.soundEnabled);
  }, [game, loaded]);

  async function apiAction(payload: Record<string, unknown>, options: { deferGame?: boolean } = {}) {
    const response = await fetch("/api/game/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId: crypto.randomUUID() }) });
    const data = await response.json();
    if (response.status === 401) { setUser(null); setLoaded(false); }
    if (!response.ok) throw new Error(data.error || "Не удалось выполнить действие.");
    if (data.game && !options.deferGame) setGame(data.game);
    return data;
  }

  async function reconcileGameFromServer(): Promise<boolean> {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.authenticated || !data.game) {
        if (response.status === 401 || !data.authenticated) {
          setUser(null);
          setLoaded(false);
          setGame(DEFAULT_GAME);
        }
        return false;
      }
      setGame(data.game);
      setUpgradeSyncBlocked(false);
      return true;
    } catch {
      return false;
    }
  }

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAuthBusy(true); setAuthError("");
    try {
      const response = await fetch(`/api/auth/${authMode === "register" ? "register" : "login"}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: authName, password: authPassword }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось войти.");
      setUser(data.user); setGame(data.game); setLoaded(true); setAuthPassword("");
    } catch (error) { setAuthError(error instanceof Error ? error.message : "Ошибка подключения к серверу."); }
    finally { setAuthBusy(false); }
  }

  async function logout() {
    if (busy) return;
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null); setLoaded(false); setGame(DEFAULT_GAME); setAuthMode("login");
  }

  const finishCaseRound = useCallback((id: number) => {
    const pending = pendingCase.current;
    if (pending?.id !== id) return;
    pendingCase.current = null;
    pending.reveal();
  }, []);

  const settleCaseLane = useCallback((id: number, laneIndex: number) => {
    const pending = pendingCase.current;
    if (pending?.id !== id) return;
    pending.lanes.delete(laneIndex);
    if (pending.lanes.size === 0) finishCaseRound(id);
  }, [finishCaseRound]);

  // ----- тики стрелки апгрейда -----
  useEffect(() => {
    if (!spinning) return;
    const el = needleRef.current;
    if (!el) return;
    const read = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return mod360((Math.atan2(m.b, m.a) * 180) / Math.PI) + 360;
    };
    return watchTicks(read, 12, upgradeMs, (p) => sfx.tick(Math.min(1, p * 0.9)), game.fastUpgrade ? 30 : 55);
  }, [spinning, upgradeMs, game.fastUpgrade]);

  // ----- производные значения -----
  const { inventory } = game;
  const balance = BigInt(game.balance);
  const busy = opening || spinning || busyAction || upgradeSyncBlocked;
  const currentCase = caseId ? CASE_BY_ID[caseId] : null;
  const level = levelInfo(game.xp);
  const inventoryValue = useMemo(() => inventoryTotal(inventory), [inventory]);

  const sortedInventory = useMemo(() => {
    const list = [...inventory];
    switch (invSort) {
      case "price-asc":
        return list.sort((a, b) => compareFC(a.fc_price, b.fc_price));
      case "rarity":
        return list.sort(sortRank);
      case "name":
        return list.sort((a, b) => a.name.localeCompare(b.name));
      default:
        return list.sort((a, b) => compareFC(b.fc_price, a.fc_price));
    }
  }, [inventory, invSort]);

  const sourceItems: Item[] =
    lockedSources.length > 0
      ? lockedSources
      : sourceUids.map((uid) => inventory.find((i) => i.uid === uid)).filter((i): i is Item => !!i);
  const totalValue = inventoryTotal(sourceItems);
  const upgradePlan = planUpgrade(totalValue, game.upgradeChance);
  const chance = ((spinning || outcome) ? roundChance : null) ?? upgradePlan?.chance ?? game.upgradeChance;
  const previewSkin = sourceItems.length > 0 && upgradePlan ? nearestSkin(upgradePlan.target, sourceItems.length === 1 ? sourceItems[0].id : undefined) : null;

  const filteredSkins = useMemo(() => {
    const q = skQuery.trim().toLowerCase();
    const list = ALL_SKINS.filter((s) => {
      const owner = CASE_BY_ID[s.caseId];
      return (
        (skRarity === "Все" || s.rarity === skRarity) &&
        (skType === "Все" || s.type === skType) &&
        (skDir === "Все" || owner?.direction === skDir) &&
        (!q || s.name.toLowerCase().includes(q) || (owner?.name.toLowerCase().includes(q) ?? false))
      );
    });
    switch (skSort) {
      case "price-asc":
        return list.sort((a, b) => a.fc_price - b.fc_price || a.name.localeCompare(b.name));
      case "price-desc":
        return list.sort((a, b) => b.fc_price - a.fc_price || a.name.localeCompare(b.name));
      case "name":
        return list.sort((a, b) => a.name.localeCompare(b.name));
      default:
        return list.sort((a, b) => sortRank(a, b) || a.name.localeCompare(b.name));
    }
  }, [skRarity, skType, skDir, skSort, skQuery]);

  // Сколько карточек показывать: при смене фильтров счётчик сам возвращается к 48
  const skKey = `${skRarity}|${skType}|${skDir}|${skSort}|${skQuery}`;
  const skLimit = skMore.key === skKey ? skMore.count : 48;

  // =====================================================================
  //  ДЕЙСТВИЯ
  // =====================================================================
  function go(next: Page) {
    if (busyAction && !spinning) return;
    setPage(next);
    setCaseId(null);
    sfx.nav();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openCasePage(id: string) {
    setPage("Кейсы");
    setCaseId(id);
    setCountMenuOpen(false);
    if (!opening) setCaseRound(null);
    sfx.select();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleSound() {
    if (busy) return;
    const next = !game.soundEnabled;
    setSoundEnabled(next);
    try { await apiAction({ action: "settings", soundEnabled: next }); } catch (error) { showToast(error instanceof Error ? error.message : "Ошибка сохранения."); }
    if (next) sfx.toggle(true);
  }

  function toggleDrawer(id: string) {
    sfx.click();
    setDrawers((d) => ({ ...d, [id]: !d[id] }));
  }

  async function earn() {
    if (!loaded || busy) return;
    try { await apiAction({ action: "earn" }); } catch (error) { showToast(error instanceof Error ? error.message : "Ошибка начисления."); return; }
    sfx.coin();
    const id = nextKey();
    setFloaters((list) => [...list, id]);
    later(() => setFloaters((list) => list.filter((x) => x !== id)), 950);
  }

  function triggerFx(rarity: RarityId) {
    const rank = RARITIES[rarity].rank;
    setFx({ key: nextKey(), color: RARITIES[rarity].color, opacity: 0.18 + rank * 0.07 });
    later(() => setFx(null), 1300);
    if (rank >= 5) {
      setShaking(true);
      later(() => setShaking(false), 750);
    }
    if (rarity === "★") {
      setParticleColor("#ffd24a");
      setParticles(makeParticles(32));
      later(() => setParticles([]), 1600);
    }
  }

  // ----- открытие кейса -----
  async function openCase(c: GameCase) {
    if (busy || !loaded) return;
    const count = Math.max(1, Math.min(10, Math.trunc(openCount)));
    const totalCost = BigInt(c.price) * BigInt(count);
    if (balance < totalCost) {
      sfx.error();
      showToast(`Недостаточно FC. Не хватает ${fmt(totalCost - balance)} FC`);
      return;
    }
    setCountMenuOpen(false);
    setResult(null);
    setBatchResults(null);
    setBatchSummary(null);

    // Результат каждого кейса определяется отдельно и строго по его шансам.
    setBusyAction(true);
    let data: { game: Game; prizes: Item[] };
    try { data = await apiAction({ action: "open_case", caseId: c.id, count }); }
    catch (error) { setBusyAction(false); sfx.error(); showToast(error instanceof Error ? error.message : "Не удалось открыть кейс."); return; }
    const prizes = data.prizes;
    if (prizes.length !== count) { setBusyAction(false); showToast("Результат открытия сохранён, обновите страницу."); return; }
    const durationMs = fastScroll ? FAST_REEL_MS : REEL_MS;

    // Каждый кейс из серии получает свою ленту; все ленты прокручиваются одновременно.
    const prize = prizes[0];
    const reelLength = count > 1 ? BATCH_REEL_LEN : REEL_LEN;
    const winIndex = count > 1 ? BATCH_WIN_INDEX : WIN_INDEX;
    const lanes = prizes.map((winner) => buildReel(c, winner, reelLength, winIndex));
    const id = nextKey();

    const reveal = () => {
      setOpening(false);
      sfx.land();
      if (count > 1) {
        setBatchResults(prizes);
        setBatchSummary({
          count,
          totalValue: inventoryTotal(prizes),
        });
        const rarest = [...prizes].sort(sortRank)[0];
        sfx.reveal(RARITIES[rarest.rarity].rank);
        triggerFx(rarest.rarity);
      } else if (isTopDrop(prize.fc_price, c.price)) {
        // ТОП-ДРОП (стоимость ≥ цена кейса × 3): красный экран и частицы, предмет в центре,
        // затем он «возвращается» в окно результатов
        setTopDrop({ item: prize, casePrice: c.price });
        setParticleColor("#ff3b4f");
        setParticles(makeParticles(40));
        setFx({ key: nextKey(), color: "#ff2d4d", opacity: 0.5 });
        setShaking(true);
        later(() => setFx(null), 1300);
        later(() => setShaking(false), 750);
        later(() => sfx.reveal(6), 170);
        later(() => {
          setTopDrop(null);
          setParticles([]);
          setResult(prize);
        }, TOP_DROP_MS);
      } else {
        setResult(prize);
        later(() => sfx.reveal(RARITIES[prize.rarity].rank), 170);
        triggerFx(prize.rarity);
      }
    };
    pendingCase.current = { id, lanes: new Set(lanes.map((_, index) => index)), reveal };
    setCaseRound({ id, caseId: c.id, deadline: caseSpinDeadline(durationMs), lanes });
    setBusyAction(false);
    setOpening(true);
    sfx.open();
    sfx.whoosh(durationMs);
    // The case page can be left before its lanes finish rendering.
    later(() => finishCaseRound(id), durationMs + 350);
  }

  function closeResult() {
    sfx.close();
    setResult(null);
  }

  function openCurrentCase() {
    if (currentCase) void openCase(currentCase);
  }

  // ----- продажа -----
  async function sellItem(uid: string) {
    if (busy) return;
    const item = game.inventory.find((i) => i.uid === uid);
    if (!item) return;
    try { await apiAction({ action: "sell_item", uid }); } catch (error) { showToast(error instanceof Error ? error.message : "Не удалось продать предмет."); return; }
    sfx.sell();
    showToast(`Продано: +${fmt(item.fc_price)} FC`);
  }

  async function sellItems(items: Item[]) {
    if (busy) return;
    const uids = new Set(items.map((item) => item.uid));
    const soldItems = game.inventory.filter((item) => uids.has(item.uid));
    if (soldItems.length === 0) return;
    const total = inventoryTotal(soldItems);
    try { await apiAction({ action: "sell_items", uids: [...uids] }); } catch (error) { showToast(error instanceof Error ? error.message : "Не удалось продать предметы."); return; }
    sfx.sell();
    showToast(`Продано предметов: ${soldItems.length} · +${fmt(total)} FC`);
  }

  async function sellAll() {
    if (busy) return;
    const total = inventoryTotal(game.inventory);
    const count = game.inventory.length;
    if (count === 0) return;
    try { await apiAction({ action: "sell_all" }); } catch (error) { showToast(error instanceof Error ? error.message : "Не удалось продать инвентарь."); return; }
    setConfirmSell(false);
    setSourceUids([]);
    sfx.sell();
    showToast(`Продано предметов: ${count} · +${fmt(total)} FC`);
  }

  // ----- апгрейд -----
  function pickSource(uid: string) {
    if (busy) return;
    if (sourceUids.includes(uid)) {
      setSourceUids((list) => list.filter((x) => x !== uid));
    } else if (sourceUids.length >= MAX_SELECT) {
      sfx.error();
      showToast(`Можно выбрать не больше ${MAX_SELECT} предметов`);
      return;
    } else {
      setSourceUids((list) => [...list, uid]);
    }
    setOutcome(null);
    sfx.select();
  }

  function removeSource(uid: string) {
    if (busy) return;
    setSourceUids((list) => list.filter((x) => x !== uid));
    sfx.click();
  }

  function pickChance(value: number) {
    if (busy) return;
    setGame((g) => ({ ...g, upgradeChance: value }));
    void apiAction({ action: "settings", upgradeChance: value }).catch((error) => showToast(error instanceof Error ? error.message : "Ошибка сохранения."));
    setOutcome(null);
    sfx.select();
  }

  function toggleFast() {
    if (busy) return;
    const next = !game.fastUpgrade;
    setGame((g) => ({ ...g, fastUpgrade: next }));
    void apiAction({ action: "settings", fastUpgrade: next }).catch((error) => showToast(error instanceof Error ? error.message : "Ошибка сохранения."));
    sfx.select();
  }

  function openChanceSettings() {
    if (busy) return;
    setChanceInput(String(chance));
    setChanceError("");
    setSettingsOpen(true);
    sfx.modal();
  }

  function saveChanceSettings() {
    if (busy) return;
    const check = validateChance(chanceInput);
    if (!check.ok) {
      setChanceError(check.message);
      sfx.error();
      return;
    }
    setGame((g) => ({ ...g, upgradeChance: check.value }));
    void apiAction({ action: "settings", upgradeChance: check.value }).catch((error) => showToast(error instanceof Error ? error.message : "Ошибка сохранения."));
    setOutcome(null);
    setSettingsOpen(false);
    sfx.select();
  }

  async function runUpgrade() {
    if (opening || spinning || busyAction || upgradeRunRef.current || upgradeSyncBlocked || !loaded || lockedSources.length > 0) return;

    // Проверяем выбранные предметы прямо перед операцией: каждый должен лежать в инвентаре, без повторов
    const ids = Array.from(new Set(sourceUids));
    const items = ids
      .map((uid) => game.inventory.find((i) => i.uid === uid))
      .filter((i): i is Item => !!i);
    if (items.length === 0 || items.length !== ids.length || items.length > MAX_SELECT) {
      sfx.error();
      showToast("Выбери предметы из инвентаря");
      return;
    }
    if (!upgradePlan) return;

    const ms = game.fastUpgrade ? FAST_UPGRADE_MS : NORMAL_UPGRADE_MS;

    // 1–2. Сначала решается результат, потом выбирается угол остановки стрелки ВНУТРИ нужной зоны
    //      (быстрая прокрутка меняет только длительность, но не шанс)
    let data: { game: Game; success: boolean; stop: number; reward: Item | null; chance: number };
    upgradeRunRef.current = true;
    setBusyAction(true);
    try { data = await apiAction({ action: "upgrade", uids: ids, upgradeChance: game.upgradeChance }, { deferGame: true }) as typeof data; }
    catch (error) {
      const reconciled = await reconcileGameFromServer();
      if (!reconciled) setUpgradeSyncBlocked(true);
      upgradeRunRef.current = false;
      setBusyAction(false);
      if (reconciled) showToast(error instanceof Error ? error.message : "Не удалось выполнить апгрейд.");
      else showToast("Не удалось сверить игру с сервером. Обновите страницу.");
      return;
    }
    const { success, stop, reward } = data;

    setLockedSources(items);
    setRoundChance(data.chance);
    setOutcome(null);
    setSpinning(true);
    const turns = game.fastUpgrade ? NEEDLE_TURNS_FAST : NEEDLE_TURNS;
    setNeedle((prev) => prev - mod360(prev) + 360 * turns + stop);

    // Результат уже сохранён сервером, но клиент пока оставляет старый инвентарь.
    sfx.upgradeStart(ms);

    later(() => {
      setGame(data.game);
      setSpinning(false);
      setLockedSources([]);
      setSourceUids([]);
      setOutcome(success ? "win" : "lose");
      setBusyAction(false);
      upgradeRunRef.current = false;
      if (success) sfx.win();
      else sfx.lose();
      // При неудаче окно не показываем: результат написан под колесом
      if (reward) {
        later(() => {
          setUpgradeModal({ gained: reward, lost: items });
          sfx.modal();
        }, 450);
      }
    }, ms + 250);
  }

  // =====================================================================
  //  ОТРИСОВКА РАЗДЕЛОВ
  // =====================================================================
  function renderHome() {
    const popular = POPULAR_CASES.map((id) => CASE_BY_ID[id]).filter(Boolean);
    return (
      <>
        <section className="hero glass">
          <div className="hero-text">
            <span className="eyebrow">Виртуальный симулятор кейсов Counter-Strike 2</span>
            <h1>
              Открывай кейсы,
              <br />
              <span className="grad">собирай коллекцию.</span>
            </h1>
            <p>
              Кейсы разных коллекций: скины, ножи, перчатки, наклейки, агенты и граффити.
              FC — внутренние баллы без денежной стоимости.
            </p>
            <div className="row">
              <button className="btn primary lg" onClick={() => go("Кейсы")}>
                К кейсам
              </button>
              <button className="btn glass lg" onClick={() => go("Инвентарь")}>
                Мой инвентарь
              </button>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-crate a">
              <CaseArt palette={CASE_BY_ID["red"].palette} emblem={CASE_BY_ID["red"].emblem} />
            </div>
            <div className="hero-crate b">
              <CaseArt palette={CASE_BY_ID["premium-3"].palette} emblem={CASE_BY_ID["premium-3"].emblem} />
            </div>
            <div className="hero-crate c">
              <CaseArt palette={CASE_BY_ID["frost"].palette} emblem={CASE_BY_ID["frost"].emblem} />
            </div>
          </div>
        </section>

        <div className="stats">
          <div className="stat glass">
            <span>Баланс</span>
            <b className="num">{fmt(balance)} FC</b>
          </div>
          <div className="stat glass">
            <span>Предметов</span>
            <b className="num">{inventory.length}</b>
          </div>
          <div className="stat glass">
            <span>Открыто кейсов</span>
            <b className="num">{game.casesOpened}</b>
          </div>
          <div className="stat glass">
            <span>Уровень</span>
            <b className="num">{level.level}</b>
          </div>
        </div>

        <div className="section-head">
          <h2>Популярное сегодня</h2>
          <button className="btn glass sm" onClick={() => go("Кейсы")}>
            Все кейсы
          </button>
        </div>
        <div className="case-grid">
          {popular.map((c) => (
            <CaseCard
              key={c.id}
              c={c}
              expanded={drawers[c.id]}
              onToggle={() => toggleDrawer(c.id)}
              onOpen={() => openCasePage(c.id)}
            />
          ))}
        </div>

        <div className="section-head">
          <h2>Последние поступления</h2>
          <button className="btn glass sm" onClick={() => go("Инвентарь")}>
            В инвентарь
          </button>
        </div>
        {inventory.length === 0 ? (
          <div className="empty glass">
            <p>Здесь появятся предметы, которые ты получишь из кейсов.</p>
          </div>
        ) : (
          <div className="skin-grid">
            {[...inventory]
              .slice(-6)
              .reverse()
              .map((item) => (
                <SkinCard key={item.uid} item={item} />
              ))}
          </div>
        )}

        <div className="section-head">
          <h2>Редкие находки</h2>
          <button className="btn glass sm" onClick={() => go("Скины")}>
            Каталог скинов
          </button>
        </div>
        <div className="skin-grid">
          {FEATURED_SKINS.map((skin) => (
            <SkinCard key={skin.id} item={skin} onClick={() => openCasePage(skin.caseId)} />
          ))}
        </div>
      </>
    );
  }

  function renderCases() {
    const groups = dir === "Все" ? DIRECTIONS : [dir];
    return (
      <>
        <div className="page-head">
          <span className="eyebrow">Каталог</span>
          <h1>Кейсы</h1>
          <p>Выбери коллекцию. Под каждым кейсом можно раскрыть список предметов и шансы выпадения.</p>
        </div>
        <div className="chips">
          {(["Все", ...DIRECTIONS] as const).map((d) => (
            <button
              key={d}
              className={`chip${dir === d ? " active" : ""}`}
              onClick={() => {
                setDir(d);
                sfx.select();
              }}
            >
              {d === "Все" ? "Все кейсы" : DIRECTION_LABEL[d]}
            </button>
          ))}
        </div>
        {groups.map((d) => (
          <section key={d} className="collection">
            <h2 className="section-title">{DIRECTION_LABEL[d]}</h2>
            <div className="case-grid">
              {CASES.filter((c) => c.direction === d)
                .sort((a, b) => d === "???" ? compareFC(a.price, b.price) : 0)
                .map((c) => (
                  <CaseCard
                    key={c.id}
                    c={c}
                    expanded={drawers[c.id]}
                    onToggle={() => toggleDrawer(c.id)}
                    onOpen={() => openCasePage(c.id)}
                  />
                ))}
            </div>
          </section>
        ))}
      </>
    );
  }

  function renderCasePage(c: GameCase) {
    const round = caseRound?.caseId === c.id ? caseRound : null;
    const idleStrip = c.drops.map(({ skin }) => skin);
    const isVault = c.kind === "vault-knife" || c.kind === "vault-glove";
    const rarityChances = RARITY_ORDER.map((r) => ({
      r,
      p: c.drops.filter((d) => d.skin.rarity === r).reduce((s, d) => s + d.chance, 0),
    })).filter((x) => x.p > 0);
    const totalCost = BigInt(c.price) * BigInt(openCount);
    const missing = totalCost - balance;
    const canOpen = loaded && !busy && balance >= totalCost;

    return (
      <section
        className="case-page"
        style={vars({ "--c1": c.palette[0], "--c2": c.palette[1], "--c3": c.palette[2] })}
      >
        <button
          className="btn glass sm back"
          onClick={() => {
            setCaseId(null);
            sfx.nav();
          }}
        >
          <Icon name="back" size={16} /> Все кейсы
        </button>

        <div className="case-hero glass">
          <div className="case-hero-art">
            <CaseArt palette={c.palette} emblem={c.emblem} />
          </div>
          <div className="case-hero-info">
            <span className="tag">{DIRECTION_LABEL[c.direction]}</span>
            <h1>{c.name}</h1>
            <p className="muted">{c.blurb}</p>
            <div className="case-price num">{fmt(c.price)} FC</div>
            <div className="case-open-controls">
              <label className={`fast-scroll-toggle${busy ? " disabled" : ""}`}>
                <input
                  type="checkbox"
                  checked={fastScroll}
                  disabled={busy || !loaded}
                  onChange={(event) => setFastScroll(event.target.checked)}
                  aria-label="Быстрая прокрутка"
                />
                <span className="fast-scroll-switch" aria-hidden="true"><i /></span>
                <span>Быстрая прокрутка</span>
              </label>
              <button
                className="btn primary lg"
                disabled={!canOpen}
                onClick={openCurrentCase}
              >
                {opening ? "Открываем…" : openCount === 1 ? "Открыть кейс" : `Открыть ${openCount} ${caseWord(openCount)}`}
              </button>
              <div className="case-count-picker" ref={countPickerRef}>
                <button
                  className="btn glass lg case-count-trigger"
                  type="button"
                  aria-expanded={countMenuOpen}
                  aria-controls="case-count-menu"
                  disabled={busy || !loaded}
                  onClick={() => setCountMenuOpen((isOpen) => !isOpen)}
                >
                  {openCount} {caseWord(openCount)} <Icon name="chevron" size={16} />
                </button>
                {countMenuOpen && (
                  <div id="case-count-menu" className="case-count-menu glass" role="group" aria-label="Количество кейсов">
                    {CASE_QUANTITIES.map((count) => (
                      <button
                        key={count}
                        type="button"
                        className={`case-count-option${openCount === count ? " selected" : ""}`}
                        aria-pressed={openCount === count}
                        onClick={() => {
                          setOpenCount(count);
                          setCountMenuOpen(false);
                        }}
                      >
                        {count} {caseWord(count)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="case-total">Итого: <b className="num">{fmt(totalCost)} FC</b></span>
            </div>
            {!busy && loaded && balance < totalCost && (
              <div className="case-insufficient">
                <span className="warn">Не хватает {fmt(missing)} FC</span>
                <button className="btn glass sm" onClick={() => go("Заработать")}>
                  Заработать FC
                </button>
              </div>
            )}
          </div>
        </div>

        {round && round.lanes.length > 1 ? (
          <div className="batch-reel-grid glass" aria-label={`Одновременное открытие ${round.lanes.length} кейсов`}>
            {round.lanes.map((lane, laneIndex) => (
              <article className="batch-reel-card" key={`${round.id}-${laneIndex}`}>
                <span className="batch-reel-label">Кейс {laneIndex + 1}</span>
                <CaseReel
                  items={lane.items}
                  spin={{ id: round.id, deadline: round.deadline, winIndex: lane.winIndex }}
                  opening={opening}
                  laneIndex={laneIndex}
                  batch
                  onSettle={settleCaseLane}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="reel glass">
            <CaseReel
              key={round?.id ?? "idle"}
              items={round?.lanes[0].items ?? [...idleStrip, ...idleStrip, ...idleStrip]}
              spin={round ? { id: round.id, deadline: round.deadline, winIndex: round.lanes[0].winIndex } : undefined}
              opening={opening}
              idleLength={idleStrip.length}
              laneIndex={0}
              onSettle={settleCaseLane}
            />
          </div>
        )}

        {!isVault && (
          <div className="odds">
            {rarityChances.map(({ r, p }) => (
              <span key={r} className="odd" style={vars({ "--rc": RARITIES[r].color })}>
                <i className="dot" />
                {r} <b>{p % 1 === 0 ? p : p.toFixed(1)}%</b>
              </span>
            ))}
          </div>
        )}

        <h2 className="section-title">Содержимое кейса · {c.drops.length} предметов</h2>
        <div className="skin-grid">
          {SORTED_DROPS[c.id].map(({ skin, chance: p }) => (
            <SkinCard
              key={skin.id}
              item={skin}
              badge={`${p < 1 ? p.toFixed(2) : p.toFixed(1)}%`}
            />
          ))}
        </div>
      </section>
    );
  }

  function renderSkins() {
    const chipsRarity: (RarityId | "Все")[] = ["Все", ...RARITY_ORDER];
    const chipsType: (ItemType | "Все")[] = ["Все", "weapon", "knife", "gloves", "sticker", "agent", "music", "patch", "graffiti"];
    const shown = filteredSkins.slice(0, skLimit);
    return (
      <>
        <div className="page-head">
          <span className="eyebrow">Все предметы</span>
          <h1>Скины</h1>
          <p>Каталог всех предметов SKINFORGE. Нажми на карточку, чтобы перейти к кейсу, где предмет выпадает.</p>
        </div>

        <div className="toolbar glass">
          <label className="search">
            <Icon name="search" size={18} />
            <input
              value={skQuery}
              onChange={(e) => setSkQuery(e.target.value)}
              placeholder="Поиск по названию или кейсу"
              aria-label="Поиск"
            />
          </label>
          <select className="select" value={skSort} onChange={(e) => setSkSort(e.target.value as typeof skSort)} aria-label="Сортировка">
            <option value="rarity">По редкости</option>
            <option value="price-asc">Сначала дешёвые</option>
            <option value="price-desc">Сначала дорогие</option>
            <option value="name">По названию</option>
          </select>
          <select className="select" value={skDir} onChange={(e) => setSkDir(e.target.value as typeof skDir)} aria-label="Коллекция">
            <option value="Все">Все коллекции</option>
            {DIRECTIONS.map((d) => (
              <option key={d} value={d}>
                {DIRECTION_LABEL[d]}
              </option>
            ))}
          </select>
        </div>

        <div className="chips">
          {chipsRarity.map((r) => (
            <button
              key={r}
              className={`chip${skRarity === r ? " active" : ""}`}
              style={r === "Все" ? undefined : vars({ "--rc": RARITIES[r].color })}
              onClick={() => {
                setSkRarity(r);
                sfx.select();
              }}
            >
              {r !== "Все" && <i className="dot" />}
              {r}
            </button>
          ))}
        </div>
        <div className="chips">
          {chipsType.map((t) => (
            <button
              key={t}
              className={`chip${skType === t ? " active" : ""}`}
              onClick={() => {
                setSkType(t);
                sfx.select();
              }}
            >
              {t === "Все" ? "Все типы" : TYPE_LABEL[t]}
            </button>
          ))}
        </div>

        <p className="muted count">Найдено предметов: {filteredSkins.length}</p>

        {filteredSkins.length === 0 ? (
          <div className="empty glass">
            <h3>Ничего не найдено</h3>
            <p>Попробуй изменить фильтры или поисковый запрос.</p>
          </div>
        ) : (
          <div className="skin-grid">
            {shown.map((skin) => (
              <SkinCard
                key={skin.id}
                item={skin}
                badge={CASE_BY_ID[skin.caseId]?.name}
                onClick={() => openCasePage(skin.caseId)}
              />
            ))}
          </div>
        )}
        {filteredSkins.length > skLimit && (
          <div className="center">
            <button
              className="btn glass"
              onClick={() => {
                setSkMore({ key: skKey, count: skLimit + 48 });
                sfx.click();
              }}
            >
              Показать ещё
            </button>
          </div>
        )}
      </>
    );
  }

  function renderUpgrade() {
    const count = sourceItems.length;
    const caption = spinning
      ? "Стрелка вращается…"
      : outcome === "win"
        ? "Успех!"
        : outcome === "lose"
          ? "Неудача"
          : count > 0
            ? "Выбери шанс и запускай"
            : "Выбери предметы внизу";
    const byPrice = [...inventory].sort((a, b) => compareFC(b.fc_price, a.fc_price));
    const [previewWeapon, previewFinish] = previewSkin ? splitName(previewSkin.name) : ["", ""];

    return (
      <>
        <div className="page-head compact">
          <h1>Апгрейд</h1>
          <p>
            Выбери от 1 до {MAX_SELECT} предметов и шанс. Попала стрелка в яркий сектор — получаешь предмет дороже.
            Если нет — выбранные предметы сгорают.
          </p>
          {upgradeSyncBlocked && <p className="field-error" role="alert">Не удалось сверить состояние с сервером. Обновите страницу, чтобы продолжить.</p>}
          {!upgradePlan && (
            <p className="field-error" role="alert">Предметы слишком дорогие для апгрейда. Максимальная стоимость награды — 100 млрд FC.</p>
          )}
          {!busy && !outcome && upgradePlan && upgradePlan.chance > game.upgradeChance && (
            <p>Шанс повышен до {upgradePlan.chance}%, чтобы стоимость награды не превышала 100 млрд FC.</p>
          )}
        </div>

        <section className="wheel-stage">
          <UpgradeWheel
            chance={chance}
            angle={needle}
            spinning={spinning}
            durationMs={upgradeMs}
            outcome={outcome}
            needleRef={needleRef}
          />
          <div className={`wheel-caption${outcome ? ` ${outcome}` : ""}`}>{caption}</div>

          <div className="chance-current">
            <span>
              Выбрано: <b className="num">{chance}%</b>
            </span>
            <button className="btn glass sm" disabled={busy} onClick={openChanceSettings}>
              <Icon name="gear" size={15} /> Настроить
            </button>
          </div>

          <div className="chance-row" role="group" aria-label="Шанс успеха">
            {CHANCES.map((value) => (
              <button
                key={value}
                className={`chance${chance === value ? " active" : ""}`}
                disabled={busy}
                onClick={() => pickChance(value)}
              >
                {value}%
              </button>
            ))}
          </div>

          <div className="run-row">
            <button
              className={`fast-btn${game.fastUpgrade ? " on" : ""}`}
              disabled={busy}
              onClick={toggleFast}
              title="Быстрая прокрутка"
              aria-label="Быстрая прокрутка"
              aria-pressed={game.fastUpgrade}
            >
              <Icon name="bolt" size={20} />
            </button>
            <button className="btn primary lg run" disabled={count === 0 || !upgradePlan || busy || !loaded} onClick={runUpgrade}>
              {spinning ? "Крутим…" : "Запустить апгрейд"}
            </button>
          </div>
        </section>

        <section className="upgrade-bottom">
          <aside className="chosen glass">
            <div className="chosen-head">
              <h2>Выбранные предметы</h2>
              <span className={`counter${count >= MAX_SELECT ? " full" : ""}`}>
                Выбрано {count}/{MAX_SELECT}
              </span>
            </div>
            {count > 0 ? (
              <>
                <ul className="sel-list">
                  {sourceItems.map((item) => {
                    const [weaponLine, finish] = splitName(item.name);
                    return (
                      <li key={item.uid} style={vars({ "--rc": RARITIES[item.rarity].color })}>
                        <div className="sel-art">
                          <SkinArt item={item} />
                        </div>
                        <div className="sel-text">
                          <b>{finish}</b>
                          <small>{weaponLine}</small>
                        </div>
                        <span className="sel-price num">{fmt(item.fc_price)}</span>
                        <button
                          className="sel-remove"
                          disabled={busy}
                          onClick={() => removeSource(item.uid)}
                          aria-label={`Убрать ${item.name}`}
                          title="Убрать"
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <dl className="chosen-stats">
                  <div>
                    <dt>Общая стоимость</dt>
                    <dd className="num">{fmt(totalValue)} FC</dd>
                  </div>
                  <div>
                    <dt>Шанс</dt>
                    <dd className="num">{chance}%</dd>
                  </div>
                  <div>
                    <dt>Цель ×{(100 / chance).toFixed(2).replace(/\.?0+$/, "")}</dt>
                    <dd className="num green">{upgradePlan ? `${fmt(upgradePlan.target)} FC` : "—"}</dd>
                  </div>
                </dl>
                {previewSkin && (
                  <div className="chosen-preview" style={vars({ "--rc": RARITIES[previewSkin.rarity].color })}>
                    <span className="muted small">Можно получить</span>
                    <div className="mini">
                      <div className="mini-art">
                        <SkinArt item={previewSkin} />
                      </div>
                      <div className="mini-text">
                        <b>{previewFinish}</b>
                        <small>{previewWeapon}</small>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="muted">Нажми на предметы из списка рядом: можно выбрать до {MAX_SELECT} штук.</p>
            )}
            <p className="note">Выбранные предметы складываются в одну сумму. FC за апгрейд не списываются. Всё виртуальное.</p>
          </aside>

          <div className="picker glass">
            <h2>Твои предметы · {byPrice.length}</h2>
            {byPrice.length === 0 && count === 0 ? (
              <div className="empty-inline">
                <p>Инвентарь пуст. Открой кейс, чтобы появились предметы для апгрейда.</p>
                <button className="btn primary sm" onClick={() => go("Кейсы")}>
                  К кейсам
                </button>
              </div>
            ) : (
              <div className="skin-grid tight">
                {byPrice.map((item) => (
                  <SkinCard
                    key={item.uid}
                    item={item}
                    selected={sourceUids.includes(item.uid)}
                    disabled={busy}
                    onClick={() => pickSource(item.uid)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </>
    );
  }

  function renderEarn() {
    return (
      <>
        <div className="page-head">
          <span className="eyebrow">Бесплатные баллы</span>
          <h1>Заработать</h1>
          <p>Нажимай на кнопку и получай виртуальные FC. Они нужны, чтобы открывать кейсы.</p>
        </div>
        <div className="earn glass">
          <div className="earn-total">
            <span>Твой баланс</span>
            <b className="num">{loaded ? fmt(balance) : "—"} FC</b>
          </div>
          <div className="earn-button-wrap">
            <button className="btn primary xl" onClick={earn} disabled={!loaded}>
              Получить 10 FC
            </button>
            {floaters.map((id) => (
              <span key={id} className="floater num">
                +10 FC
              </span>
            ))}
          </div>
          <div className="earn-stats">
            <div>
              <span>Заработано всего</span>
              <b className="num">{fmt(game.earned)} FC</b>
            </div>
            <div>
              <span>Нажатий</span>
              <b className="num">{fmt(game.clicks)}</b>
            </div>
          </div>
        </div>
      </>
    );
  }

  function renderInventory() {
    const shownItems = sortedInventory.filter(
      (item) => (invRarity === "Все" || item.rarity === invRarity) && (invType === "Все" || item.type === invType)
    );
    const filtered = invRarity !== "Все" || invType !== "Все";

    return (
      <>
        <div className="page-head compact">
          <h1>Инвентарь</h1>
          <p>Все полученные предметы сохраняются в этом браузере.</p>
        </div>

        <div className="stats two">
          <div className="stat glass">
            <span>Предметов</span>
            <b className="num">{inventory.length}</b>
          </div>
          <div className="stat glass">
            <span>Общая стоимость</span>
            <b className="num">{fmt(inventoryValue)} FC</b>
          </div>
        </div>

        {inventory.length > 0 && (
          <div className="toolbar glass">
            <select className="select" value={invSort} onChange={(e) => setInvSort(e.target.value as typeof invSort)} aria-label="Сортировка">
              <option value="price-desc">Сначала дорогие</option>
              <option value="price-asc">Сначала дешёвые</option>
              <option value="rarity">По редкости</option>
              <option value="name">По названию</option>
            </select>
            <select className="select" value={invRarity} onChange={(e) => setInvRarity(e.target.value as typeof invRarity)} aria-label="Редкость">
              <option value="Все">Все редкости</option>
              {RARITY_ORDER.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select className="select" value={invType} onChange={(e) => setInvType(e.target.value as typeof invType)} aria-label="Тип предмета">
              <option value="Все">Все типы</option>
              {(Object.keys(TYPE_LABEL) as ItemType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() => {
                setConfirmSell(true);
                sfx.modal();
              }}
            >
              <Icon name="trash" size={16} /> Продать все скины
            </button>
          </div>
        )}

        {inventory.length === 0 ? (
          <div className="empty glass">
            <h3>Коллекция пока пуста</h3>
            <p>Открой первый кейс, чтобы здесь появился предмет.</p>
            <button className="btn primary" onClick={() => go("Кейсы")}>
              Перейти к кейсам
            </button>
          </div>
        ) : shownItems.length === 0 ? (
          <div className="empty glass">
            <h3>Нет предметов с такими фильтрами</h3>
            <button
              className="btn glass sm"
              onClick={() => {
                setInvRarity("Все");
                setInvType("Все");
              }}
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <>
            {filtered && <p className="muted count">Показано: {shownItems.length} из {inventory.length}</p>}
            <div className="skin-grid">
              {shownItems.map((item) => (
                <SkinCard
                  key={item.uid}
                  item={item}
                  actions={
                    <>
                      <button className="btn glass sm" disabled={busy} onClick={() => sellItem(item.uid)}>
                        Продать · {fmt(item.fc_price)}
                      </button>
                      <button
                        className="btn primary sm"
                        disabled={busy}
                        onClick={() => {
                          setSourceUids([item.uid]);
                          setOutcome(null);
                          go("Апгрейд");
                        }}
                      >
                        В апгрейд
                      </button>
                    </>
                  }
                />
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  function renderProfile() {
    return (
      <>
        <div className="page-head">
          <span className="eyebrow">Локальный профиль</span>
          <h1>Профиль</h1>
        </div>
        <div className="profile glass">
          <div className="avatar">SF</div>
          <div className="profile-main">
            <h2>Коллекционер</h2>
            <div className="level-row">
              <span className="level-pill">Уровень {level.level}</span>
              <span className="muted">
                {level.into} / {level.need} XP до следующего
              </span>
            </div>
            <div className="xp">
              <div className="xp-fill" style={{ width: `${Math.round(level.progress * 100)}%` }} />
            </div>
          </div>
        </div>
        <div className="stats grid-4">
          <div className="stat glass"><span>Баланс</span><b className="num">{fmt(balance)} FC</b></div>
          <div className="stat glass"><span>Открыто кейсов</span><b className="num">{game.casesOpened}</b></div>
          <div className="stat glass"><span>Предметов</span><b className="num">{inventory.length}</b></div>
          <div className="stat glass"><span>Стоимость инвентаря</span><b className="num">{fmt(inventoryValue)} FC</b></div>
          <div className="stat glass"><span>Успешных апгрейдов</span><b className="num">{game.upgradesWon} из {game.upgradesTotal}</b></div>
          <div className="stat glass"><span>Заработано FC</span><b className="num">{fmt(game.earned)}</b></div>
          <div className="stat glass"><span>Продано предметов</span><b className="num">{game.sold}</b></div>
          <div className="stat glass"><span>Всего опыта</span><b className="num">{fmt(game.xp)} XP</b></div>
        </div>
        <p className="muted small center">Прогресс хранится в локальном хранилище этого браузера.</p>
      </>
    );
  }

  // =====================================================================
  //  КАРКАС СТРАНИЦЫ
  // =====================================================================
  const resultColor = result ? RARITIES[result.rarity].color : "#fff";
  const [resWeapon, resFinish] = result ? splitName(result.name) : ["", ""];
  const batchHighlight = batchResults ? [...batchResults].sort(sortRank)[0] : null;
  const batchCount = batchSummary?.count ?? batchResults?.length ?? 0;
  const batchValue = batchSummary?.totalValue ?? inventoryTotal(batchResults ?? []);

  if (!authChecked || !user) return (
    <main className="app auth-shell">
      <header className="topbar"><div className="logo">SKIN<span>FORGE</span></div></header>
      <section className="auth-card glass">
        <span className="eyebrow">SKIN FORGE · FORGE COIN</span>
        <h1>{!authChecked ? "Загрузка аккаунта…" : authMode === "register" ? "Создать аккаунт" : "Войти в Skin Forge"}</h1>
        {!authChecked ? <p className="muted">Проверяем защищённую сессию.</p> : <>
          <p className="muted">Сначала зарегистрируйтесь или войдите в аккаунт, чтобы открыть игровые функции.</p>
          <form className="auth-form" onSubmit={submitAuth}>
            <label>Логин<input required minLength={3} maxLength={32} autoComplete="username" value={authName} onChange={(e) => setAuthName(e.target.value)} /></label>
            <label>Пароль<input required minLength={6} maxLength={256} type="password" autoComplete={authMode === "register" ? "new-password" : "current-password"} value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} /></label>
            {authError && <p className="field-error" role="alert">{authError}</p>}
            <button className="btn primary lg wide" disabled={authBusy} type="submit">{authBusy ? "Подождите…" : authMode === "register" ? "Зарегистрироваться" : "Войти"}</button>
          </form>
          <button className="link-btn" onClick={() => { setAuthMode(authMode === "register" ? "login" : "register"); setAuthError(""); }}>
            {authMode === "register" ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться"}
          </button>
        </>}
      </section>
      <footer>SKINFORGE · виртуальный симулятор · FC не имеют денежной стоимости</footer>
    </main>
  );

  return (
    <main className={`app${shaking ? " shake" : ""}`}>
      <header className="topbar">
        <button className="logo" onClick={() => go("Главная")} aria-label="SKINFORGE — на главную">
          SKIN<span>FORGE</span>
        </button>

        <nav className="nav" aria-label="Основная навигация">
          {PAGES.map((p) => (
            <button
              key={p.name}
              className={`nav-btn${page === p.name ? " active" : ""}`}
              onClick={() => go(p.name)}
              aria-current={page === p.name ? "page" : undefined}
            >
              <Icon name={p.icon} size={18} />
              <span className="label">{p.name}</span>
            </button>
          ))}
        </nav>

        <div className="actions">
          <span className="account-name">{user.username}</span>
          {user.role === "owner" && <a className="btn glass sm" href="/admin">Панель</a>}
          <button
            className="icon-btn"
            disabled={busy}
            onClick={toggleSound}
            aria-label={game.soundEnabled ? "Выключить звук" : "Включить звук"}
            title={game.soundEnabled ? "Выключить звук" : "Включить звук"}
          >
            <Icon name={game.soundEnabled ? "soundOn" : "soundOff"} size={19} />
          </button>
          <div className={`balance${game.balance.length > 15 ? " is-large" : ""}`} title={loaded ? `${fmt(balance)} FC` : "Виртуальная валюта FC"}>
            <span className="coin" />
            <b key={game.balance} className="num bump">
              {loaded ? fmt(balance) : "—"}
            </b>
            <span className="unit">FC</span>
          </div>
          <button className="btn glass sm logout-btn" disabled={busy} onClick={logout}>Выйти</button>
        </div>
      </header>

      <div className="content">
        <div key={`${page}-${currentCase?.id ?? ""}`} className="page">
          {page === "Главная" && renderHome()}
          {page === "Кейсы" && (currentCase ? renderCasePage(currentCase) : renderCases())}
          {page === "Скины" && renderSkins()}
          {page === "Апгрейд" && renderUpgrade()}
          {page === "Заработать" && renderEarn()}
          {page === "Инвентарь" && renderInventory()}
          {page === "Профиль" && renderProfile()}
        </div>
      </div>

      <footer>SKINFORGE · виртуальный симулятор · FC не имеют денежной стоимости, платежей и вывода нет</footer>

      {/* Эффекты выпадения */}
      {fx && (
        <div
          key={fx.key}
          className="fx-flash"
          style={vars({ "--fx": fx.color, "--fxo": fx.opacity })}
        />
      )}
      {particles.map((p) => (
        <span
          key={p.id}
          className="particle"
          style={vars({ "--x": `${p.x}px`, "--y": `${p.y}px`, "--s": `${p.s}px`, "--d": `${p.d}s`, "--pc": particleColor })}
        />
      ))}

      {toast && <div className="toast glass">{toast}</div>}

      {/* Результат открытия кейса */}
      {batchResults && batchHighlight && (
        <Modal
          onClose={() => {
            sfx.close();
            setBatchResults(null);
            setBatchSummary(null);
          }}
          label={`Результаты открытия ${batchCount} кейсов`}
        >
          <div className="modal batch-result glass" style={vars({ "--rc": RARITIES[batchHighlight.rarity].color })}>
            <span className="result-rarity">Открыто {batchCount} {caseWord(batchCount)}</span>
            <h2>Твои предметы</h2>
            <p className="muted batch-value">Общая стоимость: {fmt(batchValue)} FC</p>
            <div className="batch-results">
              {batchResults.map((item) => {
                const [weapon, finish] = splitName(item.name);
                return (
                  <article
                    key={item.uid}
                    className="batch-drop"
                    data-rarity={item.rarity}
                    style={vars({ "--rc": RARITIES[item.rarity].color })}
                  >
                    <div className="batch-drop-art"><SkinArt item={item} /></div>
                    <div className="batch-drop-info">
                      <span>{weapon}</span>
                      <b>{finish}</b>
                      <small>{item.rarity} · {fmt(item.fc_price)} FC</small>
                      <button
                        className="btn danger sm batch-sell"
                        onClick={() => {
                          sellItem(item.uid);
                          const remaining = batchResults.filter((entry) => entry.uid !== item.uid);
                          setBatchResults(remaining.length ? remaining : null);
                          if (remaining.length === 0) setBatchSummary(null);
                        }}
                      >
                        Продать · {fmt(item.fc_price)} FC
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="muted batch-note">Все предметы уже добавлены в инвентарь.</p>
            <div className="batch-actions">
              <button className="btn danger" onClick={() => {
                sellItems(batchResults);
                setBatchResults(null);
                setBatchSummary(null);
              }}>
                Продать всё · {fmt(batchValue)} FC
              </button>
              <button className="btn primary" onClick={() => {
                setBatchResults(null);
                setBatchSummary(null);
              }}>Готово</button>
            </div>
          </div>
        </Modal>
      )}

      {result && (
        <Modal onClose={closeResult} label="Результат открытия кейса">
          <div
            className="modal result glass"
            data-rarity={result.rarity}
            style={vars({ "--rc": resultColor })}
          >
            <span className="result-rarity">{result.rarity} · {RARITIES[result.rarity].ru}</span>
            <div className="result-art">
              <SkinArt item={result} />
            </div>
            <p className="result-weapon">{resWeapon}</p>
            <h2>{resFinish}</h2>
            <div className="result-price num">{fmt(result.fc_price)} FC</div>
            <div className="result-actions">
              <button
                className="btn glass"
                onClick={() => {
                  sellItem(result.uid);
                  setResult(null);
                }}
              >
                Продать за {fmt(result.fc_price)}
              </button>
              <button className="btn primary" onClick={closeResult}>
                Забрать
              </button>
            </div>
            {currentCase && balance >= BigInt(currentCase.price) * BigInt(openCount) && (
              <button
                className="link-btn"
                onClick={() => {
                  setResult(null);
                  later(() => openCase(currentCase), 60);
                }}
              >
                Открыть ещё ×{openCount} · {fmt(BigInt(currentCase.price) * BigInt(openCount))} FC
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* Результат апгрейда (только успех; при неудаче результат написан под колесом) */}
      {upgradeModal && (
        <Modal
          onClose={() => {
            sfx.close();
            setUpgradeModal(null);
          }}
          label="Результат апгрейда"
        >
          <div
            className="modal upgrade-result glass win"
            style={vars({ "--rc": RARITIES[upgradeModal.gained.rarity].color })}
          >
            <span className="result-rarity">Апгрейд успешен</span>
            <div className="result-art">
              <SkinArt item={upgradeModal.gained} />
            </div>
            <p className="result-weapon">{splitName(upgradeModal.gained.name)[0]}</p>
            <h2>{splitName(upgradeModal.gained.name)[1]}</h2>
            <div className="result-price num">{fmt(upgradeModal.gained.fc_price)} FC</div>
            <p className="muted">
              Предметов использовано: {upgradeModal.lost.length}. Новый предмет уже в инвентаре.
            </p>
            <div className="result-actions one">
              <button
                className="btn primary"
                onClick={() => {
                  sfx.close();
                  setUpgradeModal(null);
                }}
              >
                Закрыть
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Настроить проценты */}
      {settingsOpen && (
        <Modal
          onClose={() => {
            sfx.close();
            setSettingsOpen(false);
          }}
          label="Настроить проценты"
        >
          <form
            className="modal settings glass"
            onSubmit={(e) => {
              e.preventDefault();
              saveChanceSettings();
            }}
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Закрыть"
              onClick={() => {
                sfx.close();
                setSettingsOpen(false);
              }}
            >
              <Icon name="close" size={18} />
            </button>
            <span className="modal-kicker">НАСТРОИТЬ ПРОЦЕНТЫ</span>
            <h2>Настроить проценты</h2>
            <input
              className="percent-input"
              inputMode="numeric"
              autoFocus
              value={chanceInput}
              onChange={(e) => {
                setChanceInput(e.target.value);
                setChanceError("");
              }}
              placeholder="20"
              aria-label="Желаемый шанс в процентах"
            />
            <p className="hint">Допустимое значение: от {MIN_CHANCE}% до {MAX_CHANCE}%</p>
            {chanceError && (
              <p className="field-error" role="alert">
                {chanceError}
              </p>
            )}
            <button type="submit" className="btn primary lg wide">
              СОХРАНИТЬ
            </button>
          </form>
        </Modal>
      )}

      {/* ТОП-ДРОП: стоимость предмета в 3 раза или больше цены кейса */}
      {topDrop && (
        <div className="topdrop" role="status" aria-live="polite">
          <div className="topdrop-glow" />
          <div className="topdrop-card" style={vars({ "--rc": RARITIES[topDrop.item.rarity].color })}>
            <span className="topdrop-label">ТОП-ДРОП</span>
            <div className="topdrop-art">
              <SkinArt item={topDrop.item} />
            </div>
            <h2>{splitName(topDrop.item.name)[1]}</h2>
            <p>{splitName(topDrop.item.name)[0]}</p>
            <b className="num">{fmt(topDrop.item.fc_price)} FC</b>
            <small>
              в {(Number(topDrop.item.fc_price) / Number(topDrop.casePrice)).toFixed(1).replace(/\.0$/, "")} раза дороже цены кейса
            </small>
          </div>
        </div>
      )}

      {/* «Вы уверены?» — продажа всех скинов */}
      {confirmSell && (
        <Modal
          onClose={() => {
            sfx.close();
            setConfirmSell(false);
          }}
          label="Подтверждение продажи"
        >
          <div className="ios-alert glass">
            <div className="ios-alert-body">
              <h3>Вы уверены?</h3>
              <p>
                Все скины ({inventory.length} шт.) будут проданы за {fmt(inventoryValue)} FC. Отменить это действие
                нельзя.
              </p>
            </div>
            <div className="ios-alert-actions">
              <button
                className="ios-no"
                onClick={() => {
                  sfx.close();
                  setConfirmSell(false);
                }}
              >
                Нет
              </button>
              <button className="ios-yes" onClick={sellAll}>
                Да
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
