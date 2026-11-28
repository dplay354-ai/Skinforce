"use client";

import type { CSSProperties, RefObject } from "react";
import { wheelArc } from "../lib/data";

// =====================================================================
//  КОЛЕСО АПГРЕЙДА
//
//  Круг делится на две зоны: яркий неоновый сектор — победа, тёмный — поражение.
//  Выбранный шанс задаёт размер сектора, центрированного снизу на 6 часах.
//
//  Вращается СТРЕЛКА вокруг центра. Угол остановки выбирает игровая логика
//  (lib/data.ts → rollUpgrade) ВНУТРИ нужной зоны, поэтому картинка не может соврать.
// =====================================================================

export type WheelOutcome = "win" | "lose" | null;

type Props = {
  /** Выбранный игроком шанс в процентах (1–75). */
  chance: number;
  /** Угол стрелки в градусах (0 = вверх, по часовой стрелке). */
  angle: number;
  spinning: boolean;
  durationMs: number;
  outcome: WheelOutcome;
  needleRef: RefObject<HTMLDivElement | null>;
};

export default function UpgradeWheel({ chance, angle, spinning, durationMs, outcome, needleRef }: Props) {
  const { start, span } = wheelArc(chance);
  const style = { "--a": `${start}deg`, "--span": `${span}deg` } as CSSProperties;

  return (
    <div
      className={`wheel${outcome ? ` ${outcome}` : ""}${spinning ? " is-spinning" : ""}`}
      style={style}
      role="img"
      aria-label={`Колесо апгрейда, шанс успеха ${chance}%`}
    >
      <div className="wheel-bezel" />
      <div className="wheel-ticks" />
      <div className="wheel-disc">
        <div className="wheel-rings" />
        <div className="wheel-sector">
          <div className="wheel-glow" />
          <div className="wheel-edges" />
        </div>
      </div>
      <span className="wheel-label wheel-label-zero">0%</span>
      <span className="wheel-label wheel-label-left">50%</span>
      <span className="wheel-label wheel-label-right">50%</span>
      <span className="wheel-label wheel-label-hundred">100%</span>
      <div className="wheel-inner" />

      <div
        ref={needleRef}
        className="wheel-needle"
        style={{
          transform: `rotate(${angle}deg)`,
          transition: spinning ? `transform ${durationMs}ms cubic-bezier(0.08, 0.74, 0.1, 1)` : "none",
        }}
      >
        <span className="needle-arm" />
        <span className="needle-tip" />
      </div>

      <div className="wheel-hub">
        <b>SF</b>
        <small>SKINFORGE</small>
      </div>
    </div>
  );
}
