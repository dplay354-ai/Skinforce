"use client";

import { useId, useState } from "react";
import { USE_IMAGE_FILES, type Emblem, type ItemType } from "../lib/data";

// =====================================================================
//  КАРТИНКИ SKINFORGE
//  Все рисунки — это SVG, нарисованные кодом: отдельный силуэт для
//  автомата, снайперки, пистолета, ножа, перчатки, наклейки и так далее.
//  Цвета и узор берутся из самого предмета, поэтому все скины разные.
// =====================================================================

type SilKey =
  | "rifleA" | "rifleB" | "sniper" | "pistol" | "deagle" | "smg"
  | "knifeStraight" | "knifeCurved" | "knifeWide" | "karambit" | "butterfly"
  | "gloves" | "sticker" | "agent" | "music" | "patch" | "graffiti";

const RIFLE_A = ["AK-47", "Galil AR", "SG 553"];
const RIFLE_B = ["M4A4", "M4A1-S", "FAMAS", "AUG"];
const SNIPER = ["AWP", "SSG 08", "SCAR-20", "G3SG1"];
const DEAGLE = ["Desert Eagle", "R8 Revolver"];
const SMG = ["MP9", "MP7", "UMP-45", "MAC-10", "PP-Bizon", "P90", "MP5-SD"];
const KNIFE_CURVED = ["Talon Knife", "Falchion Knife", "Skeleton Knife", "Navaja Knife"];
const KNIFE_WIDE = ["Bowie Knife", "Huntsman Knife", "Ursus Knife"];

function silhouetteKey(weapon: string, type: ItemType): SilKey {
  switch (type) {
    case "gloves": return "gloves";
    case "sticker": return "sticker";
    case "agent": return "agent";
    case "music": return "music";
    case "patch": return "patch";
    case "graffiti": return "graffiti";
    case "knife":
      if (weapon === "Karambit") return "karambit";
      if (weapon === "Butterfly Knife") return "butterfly";
      if (KNIFE_CURVED.includes(weapon)) return "knifeCurved";
      if (KNIFE_WIDE.includes(weapon)) return "knifeWide";
      return "knifeStraight";
    default:
      if (RIFLE_A.includes(weapon)) return "rifleA";
      if (RIFLE_B.includes(weapon)) return "rifleB";
      if (SNIPER.includes(weapon)) return "sniper";
      if (DEAGLE.includes(weapon)) return "deagle";
      if (SMG.includes(weapon)) return "smg";
      if (weapon === "Classic") return "rifleA";
      return "pistol";
  }
}

// Контуры (поле 200 × 100)
const SIL: Record<SilKey, string> = {
  rifleA:
    "M4 46 L46 40 L50 60 L10 68 Z M46 38 L124 38 L126 58 L48 60 Z M62 33 L120 33 L122 40 L62 40 Z M124 40 L176 42 L176 54 L126 56 Z M176 45 L198 46 L198 50 L176 51 Z M184 39 L190 39 L190 46 L184 46 Z M86 58 L104 58 L117 90 L98 93 Z M54 58 L66 58 L64 82 L52 82 Z",
  rifleB:
    "M2 44 L44 42 L46 58 L6 62 Z M44 38 L118 38 L120 58 L46 60 Z M54 31 L112 31 L112 38 L54 38 Z M118 42 L170 43 L170 55 L120 57 Z M170 46 L198 47 L198 51 L170 51 Z M84 58 L100 58 L100 90 L84 90 Z M52 58 L63 58 L60 82 L49 82 Z",
  sniper:
    "M2 48 L48 42 L52 62 L8 72 Z M48 44 L130 42 L132 58 L50 62 Z M130 48 L198 49 L198 53 L130 54 Z M190 45 L198 45 L198 57 L190 57 Z M70 24 L124 24 L124 34 L70 34 Z M63 22 L70 22 L70 36 L63 36 Z M124 22 L133 22 L133 36 L124 36 Z M82 34 L88 34 L88 44 L82 44 Z M108 34 L114 34 L114 43 L108 43 Z M78 60 L96 60 L96 76 L78 76 Z M54 60 L66 60 L62 84 L50 84 Z",
  pistol:
    "M60 36 L148 36 L150 52 L60 52 Z M148 39 L158 39 L158 49 L148 49 Z M62 31 L70 31 L70 36 L62 36 Z M140 30 L146 30 L146 36 L140 36 Z M66 52 L128 52 L128 60 L104 60 L100 90 L78 90 L80 60 L66 60 Z M106 60 L126 60 L122 70 L110 70 Z",
  deagle:
    "M50 30 L156 30 L158 54 L50 54 Z M158 34 L172 34 L172 50 L158 50 Z M54 25 L64 25 L64 30 L54 30 Z M60 54 L128 54 L128 62 L108 62 L102 92 L72 92 L78 62 L60 62 Z M108 62 L128 62 L124 74 L112 74 Z",
  smg:
    "M26 40 L142 40 L146 58 L30 58 Z M44 33 L120 33 L120 40 L44 40 Z M146 44 L190 45 L190 51 L146 52 Z M176 41 L186 41 L186 55 L176 55 Z M60 58 L74 58 L72 93 L58 93 Z M100 58 L112 58 L110 80 L98 80 Z M4 42 L26 40 L26 52 L4 54 Z",
  knifeStraight:
    "M6 46 Q6 40 14 40 L58 41 L58 60 L14 61 Q6 60 6 54 Z M58 34 L66 34 L66 67 L58 67 Z M66 42 L168 40 Q192 44 197 52 Q190 58 170 59 L66 60 Z",
  knifeCurved:
    "M6 52 Q6 46 14 46 L58 46 L58 64 L14 66 Q6 65 6 59 Z M58 40 L66 40 L66 72 L58 72 Z M66 42 Q132 22 192 56 Q172 58 156 52 Q118 44 66 62 Z",
  knifeWide:
    "M6 46 Q6 40 14 40 L56 41 L56 62 L14 63 Q6 62 6 56 Z M56 33 L64 33 L64 70 L56 70 Z M64 36 L150 33 Q192 38 197 52 Q190 70 150 70 L64 68 Z",
  karambit:
    "M42 52 L98 44 L100 66 L44 76 Z M88 30 Q176 16 192 80 Q176 52 140 48 Q112 46 90 58 Z M18 66 a22 22 0 1 0 44 0 a22 22 0 1 0 -44 0 Z M28 66 a12 12 0 1 1 24 0 a12 12 0 1 1 -24 0 Z",
  butterfly:
    "M4 40 L86 38 L86 52 L4 54 Z M4 56 L86 54 L86 68 L4 70 Z M86 42 L172 40 Q194 44 198 52 Q192 60 172 62 L86 64 Z",
  gloves:
    "M64 60 L64 32 Q64 26 72 26 Q80 26 80 32 L80 60 Z M82 60 L82 22 Q82 16 90 16 Q98 16 98 22 L98 60 Z M100 60 L100 20 Q100 14 108 14 Q116 14 116 20 L116 60 Z M118 60 L118 30 Q118 24 126 24 Q134 24 134 30 L134 60 Z M62 56 L136 56 L134 90 L64 90 Z M62 70 L36 52 Q30 46 36 40 Q42 36 48 42 L66 56 Z M60 88 L138 88 L140 98 L58 98 Z",
  sticker:
    "M60 12 H140 Q148 12 148 20 V80 Q148 88 140 88 H60 Q52 88 52 80 V20 Q52 12 60 12 Z",
  agent:
    "M82 34 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0 Z M54 96 Q54 62 100 58 Q146 62 146 96 Z",
  music:
    "M62 50 a38 38 0 1 0 76 0 a38 38 0 1 0 -76 0 Z M92 50 a8 8 0 1 1 16 0 a8 8 0 1 1 -16 0 Z",
  patch:
    "M100 8 L142 22 V54 Q142 80 100 94 Q58 80 58 54 V22 Z",
  graffiti:
    "M100 10 L112 30 L134 21 L128 44 L152 52 L128 62 L136 84 L112 76 L100 94 L88 76 L64 84 L72 62 L48 52 L72 44 L66 21 L88 30 Z",
};

// Небольшое увеличение мелких силуэтов: [масштаб, центр x, центр y]
const ZOOM: Partial<Record<SilKey, [number, number, number]>> = {
  pistol: [1.32, 108, 60],
  deagle: [1.22, 110, 60],
};

// Тонкие светлые линии-детали поверх силуэта
const DETAIL: Partial<Record<SilKey, string>> = {
  rifleA: "M70 46 H118 M130 47 H170 M128 51 H172",
  rifleB: "M52 47 H112 M126 48 H166",
  sniper: "M56 50 H126 M136 51 H190 M70 29 H124",
  pistol: "M70 43 H140",
  deagle: "M60 42 H150",
  smg: "M36 49 H136 M50 37 H116",
  knifeStraight: "M70 50 L178 49",
  knifeCurved: "M70 52 Q130 36 186 56",
  knifeWide: "M70 50 L180 52",
  karambit: "M92 54 Q150 28 184 70",
  butterfly: "M90 52 L180 51",
  gloves: "M72 66 V84 M90 62 V84 M108 62 V84 M126 66 V84 M62 78 H136",
  sticker: "M100 28 L108 48 L128 52 L108 58 L100 76 L92 58 L72 52 L92 48 Z",
  agent: "M84 30 H116 M100 62 V92",
  music: "M112 28 V58 M112 30 L126 36",
  patch: "M100 26 L106 44 L124 46 L110 56 L114 74 L100 64 L86 74 L90 56 L76 46 L94 44 Z",
  graffiti: "M100 28 L106 46 L124 50 L106 56 L100 74 L94 56 L76 50 L94 46 Z",
};

// ---------------------------------------------------------------------
//  Узор поверх предмета (выбирается из «look» предмета)
// ---------------------------------------------------------------------
function PatternDef({ id, kind, scale }: { id: string; kind: number; scale: number }) {
  const s = scale;
  switch (kind % 6) {
    case 0:
      return (
        <pattern id={id} width={10 * s} height={10 * s} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width={4 * s} height={10 * s} fill="#fff" opacity=".26" />
        </pattern>
      );
    case 1:
      return (
        <pattern id={id} width={9 * s} height={9 * s} patternUnits="userSpaceOnUse">
          <circle cx={4.5 * s} cy={4.5 * s} r={1.6 * s} fill="#fff" opacity=".32" />
        </pattern>
      );
    case 2:
      return (
        <pattern id={id} width={11 * s} height={11 * s} patternUnits="userSpaceOnUse">
          <path d={`M${11 * s} 0H0V${11 * s}`} stroke="#fff" strokeWidth=".9" fill="none" opacity=".28" />
        </pattern>
      );
    case 3:
      return (
        <pattern id={id} width={16 * s} height={12 * s} patternUnits="userSpaceOnUse">
          <path d={`M0 ${8 * s} L${8 * s} ${2 * s} L${16 * s} ${8 * s}`} stroke="#fff" strokeWidth="1.2" fill="none" opacity=".3" />
        </pattern>
      );
    case 4:
      return (
        <pattern id={id} width={20 * s} height={10 * s} patternUnits="userSpaceOnUse">
          <path d={`M0 ${5 * s} Q${5 * s} 0 ${10 * s} ${5 * s} T${20 * s} ${5 * s}`} stroke="#fff" strokeWidth="1.2" fill="none" opacity=".32" />
        </pattern>
      );
    default:
      return (
        <pattern id={id} width={14 * s} height={14 * s} patternUnits="userSpaceOnUse">
          <path d={`M${7 * s} ${2 * s} L${12 * s} ${12 * s} L${2 * s} ${12 * s} Z`} fill="#fff" opacity=".2" />
        </pattern>
      );
  }
}

export type ArtItem = {
  id?: string;
  caseId?: string;
  weapon: string;
  type: ItemType;
  c1: string;
  c2: string;
  look: number;
};

/** Картинка предмета (рисунок из кода; при желании — настоящий файл). */
export function SkinArt({ item, className }: { item: ArtItem; className?: string }) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [broken, setBroken] = useState(false);

  if (USE_IMAGE_FILES && item.id && item.caseId && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={className}
        src={`/images/items/${item.caseId}/${item.id}.png`}
        alt=""
        onError={() => setBroken(true)}
      />
    );
  }

  const key = silhouetteKey(item.weapon, item.type);
  const d = SIL[key];
  const detail = DETAIL[key];
  const scale = 0.8 + ((item.look >> 3) % 5) * 0.12;
  const tilt = key === "rifleA" || key === "rifleB" || key === "sniper" ? -4 : 0;
  const zoom = ZOOM[key];
  const place = zoom
    ? `translate(100 50) scale(${zoom[0]}) translate(${-zoom[1]} ${-zoom[2]})`
    : `rotate(${tilt} 100 50)`;

  return (
    <svg
      className={className}
      viewBox="0 0 200 100"
      role="img"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={`g${raw}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={item.c1} />
          <stop offset="1" stopColor={item.c2} />
        </linearGradient>
        <linearGradient id={`s${raw}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".5" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".28" />
        </linearGradient>
        <clipPath id={`c${raw}`}>
          <path d={d} />
        </clipPath>
        <PatternDef id={`p${raw}`} kind={item.look} scale={scale} />
      </defs>
      <g transform={place}>
        <path d={d} fill={`url(#g${raw})`} />
        <g clipPath={`url(#c${raw})`}>
          <rect width="200" height="100" fill={`url(#p${raw})`} />
          <rect width="200" height="100" fill={`url(#s${raw})`} />
        </g>
        <path d={d} fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth=".9" strokeLinejoin="round" />
        {detail && <path d={detail} fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1.3" strokeLinecap="round" />}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------
//  Эмблемы на обложках кейсов (поле 100 × 100)
// ---------------------------------------------------------------------
const EMBLEM_PATH: Record<Emblem, string> = {
  flame: "M50 6 C62 28 80 42 80 62 C80 80 66 94 50 94 C34 94 20 80 20 62 C20 42 38 28 50 6 Z",
  crystal: "M50 4 L86 36 L50 96 L14 36 Z",
  shield: "M50 4 L88 18 V50 C88 74 70 90 50 97 C30 90 12 74 12 50 V18 Z",
  crown: "M10 78 L16 26 L36 52 L50 18 L64 52 L84 26 L90 78 Z",
  hex: "M50 4 L90 27 V73 L50 96 L10 73 V27 Z",
  sparkle: "M50 2 L60 40 L98 50 L60 60 L50 98 L40 60 L2 50 L40 40 Z",
  orb: "M10 50 a40 40 0 1 0 80 0 a40 40 0 1 0 -80 0 Z",
  bolt: "M60 2 L18 56 H44 L36 98 L84 40 H56 Z",
};

/** Обложка кейса: объёмный ящик с лучом света и эмблемой. */
export function CaseArt({
  palette,
  emblem,
  className,
}: {
  palette: [string, string, string];
  emblem: Emblem;
  className?: string;
}) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [c1, c2, c3] = palette;
  return (
    <svg className={className} viewBox="0 0 120 132" role="img" aria-hidden="true">
      <defs>
        <radialGradient id={`gl${raw}`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor={c1} stopOpacity=".6" />
          <stop offset="1" stopColor={c1} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`bm${raw}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={c1} stopOpacity=".7" />
          <stop offset="1" stopColor={c1} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`tp${raw}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".85" />
          <stop offset=".35" stopColor={c1} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
        <linearGradient id={`lf${raw}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c2} />
          <stop offset="1" stopColor={c3} />
        </linearGradient>
        <linearGradient id={`rt${raw}`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c3} />
          <stop offset="1" stopColor={c2} stopOpacity=".55" />
        </linearGradient>
      </defs>

      <ellipse cx="60" cy="74" rx="56" ry="52" fill={`url(#gl${raw})`} />
      <polygon points="44,50 76,50 94,0 26,0" fill={`url(#bm${raw})`} />

      <polygon points="18,62 60,82 60,124 18,104" fill={`url(#lf${raw})`} />
      <polygon points="102,62 60,82 60,124 102,104" fill={`url(#rt${raw})`} />
      <polygon points="18,76 60,96 60,104 18,84" fill={c1} opacity=".5" />
      <polygon points="60,96 102,76 102,84 60,104" fill={c1} opacity=".3" />
      <polygon points="60,42 102,62 60,82 18,62" fill={`url(#tp${raw})`} />
      <polygon points="54,94 66,94 68,108 52,108" fill="#fff" opacity=".78" />
      <path d="M18 62 L60 82 L102 62 M60 82 V124" stroke="#fff" strokeOpacity=".55" strokeWidth="1" fill="none" />
      <path d="M18 62 L60 42 L102 62" stroke="#fff" strokeOpacity=".7" strokeWidth="1.2" fill="none" />

      <g transform="translate(60 26) scale(.34) translate(-50 -50)">
        <path d={EMBLEM_PATH[emblem]} fill={c1} opacity=".55" transform="scale(1.22) translate(-9 -9)" />
        <path d={EMBLEM_PATH[emblem]} fill="#fff" />
      </g>
      <circle cx="30" cy="30" r="1.6" fill="#fff" opacity=".8" />
      <circle cx="92" cy="22" r="1.2" fill="#fff" opacity=".7" />
      <circle cx="78" cy="10" r="1.4" fill={c1} />
      <circle cx="40" cy="8" r="1" fill={c1} />
    </svg>
  );
}

// ---------------------------------------------------------------------
//  Иконки интерфейса
// ---------------------------------------------------------------------
const ICONS = {
  home: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  cases: "M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8",
  skins: "M6 3h12l4 6-10 12L2 9z M2 9h20 M9 9l3 12 3-12 M9 9l3-6 3 6",
  upgrade: "M12 20V5 M5 12l7-7 7 7",
  earn: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 8v8 M8 12h8",
  inventory: "M5 8h14l-1 12H6z M9 8V6a3 3 0 0 1 6 0v2",
  profile: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M4 21c0-4 3.6-6 8-6s8 2 8 6",
  soundOn: "M4 9v6h4l5 4V5L8 9z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12",
  soundOff: "M4 9v6h4l5 4V5L8 9z M17 9.5l5 5 M22 9.5l-5 5",
  chevron: "M6 9l6 6 6-6",
  search: "M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M20 20l-4-4",
  close: "M6 6l12 12 M18 6L6 18",
  back: "M15 5l-7 7 7 7",
  coin: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M9 12l2 2 4-4",
  trash: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  gear: "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3a1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9a1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
