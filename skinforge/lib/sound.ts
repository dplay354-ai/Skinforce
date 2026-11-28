// =====================================================================
//  ЗВУКИ SKINFORGE
//  Никаких аудиофайлов: все звуки синтезируются прямо в браузере
//  (Web Audio API): стеклянные «колокольчики», мягкие щелчки, плавные
//  нарастания и небольшой «зал» (реверберация) для дорогого звучания.
//  Звук включается только после действия пользователя (клик).
// =====================================================================

type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let reverb: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let enabled = true;

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

function makeImpulse(c: AudioContext, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(c.sampleRate * seconds);
  const buffer = c.createBuffer(2, length, c.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

function ensure(): AudioContext | null {
  if (!enabled || typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor: AudioCtor | undefined =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 24;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.22;

      master = ctx.createGain();
      master.gain.value = 0.75;
      master.connect(compressor);
      compressor.connect(ctx.destination);

      const convolver = ctx.createConvolver();
      convolver.buffer = makeImpulse(ctx, 2.6, 3.0);
      reverb = ctx.createGain();
      reverb.gain.value = 0.5;
      reverb.connect(convolver);
      convolver.connect(master);

      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
//  Кирпичики: тон, колокольчик, шум
// ---------------------------------------------------------------------
type ToneOptions = {
  freq: number;
  at?: number;
  dur?: number;
  vol?: number;
  type?: OscillatorType;
  attack?: number;
  glide?: number;
  wet?: number;
  lowpass?: number;
  pan?: number;
};

function tone(o: ToneOptions): void {
  const c = ensure();
  if (!c || !master) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const dur = o.dur ?? 0.3;
  const vol = o.vol ?? 0.15;
  const attack = o.attack ?? 0.005;

  const osc = c.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.glide), t0 + dur);

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  let last: AudioNode = osc;
  if (o.lowpass) {
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = o.lowpass;
    last.connect(filter);
    last = filter;
  }
  last.connect(gain);

  let out: AudioNode = gain;
  if (o.pan && typeof c.createStereoPanner === "function") {
    const panner = c.createStereoPanner();
    panner.pan.value = o.pan;
    gain.connect(panner);
    out = panner;
  }
  out.connect(master);

  if (o.wet && reverb) {
    const send = c.createGain();
    send.gain.value = o.wet;
    out.connect(send);
    send.connect(reverb);
  }

  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** Стеклянный колокольчик: основной тон + несколько обертонов. */
function bell(freq: number, at = 0, vol = 0.14, dur = 1.3, wet = 0.55, pan = 0): void {
  tone({ freq, at, dur, vol, wet, pan });
  tone({ freq: freq * 2.01, at, dur: dur * 0.62, vol: vol * 0.42, wet, pan });
  tone({ freq: freq * 2.76, at, dur: dur * 0.36, vol: vol * 0.22, wet, pan });
  tone({ freq: freq * 5.4, at, dur: dur * 0.18, vol: vol * 0.1, wet, pan });
}

type NoiseOptions = {
  at?: number;
  dur?: number;
  vol?: number;
  type?: BiquadFilterType;
  freq?: number;
  glide?: number;
  q?: number;
  wet?: number;
  swell?: boolean;
};

function noise(o: NoiseOptions): void {
  const c = ensure();
  if (!c || !master || !noiseBuffer) return;
  const t0 = c.currentTime + (o.at ?? 0);
  const dur = o.dur ?? 0.2;
  const vol = o.vol ?? 0.08;

  const source = c.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;

  const filter = c.createBiquadFilter();
  filter.type = o.type ?? "bandpass";
  filter.Q.value = o.q ?? 0.9;
  filter.frequency.setValueAtTime(o.freq ?? 2000, t0);
  if (o.glide) filter.frequency.exponentialRampToValueAtTime(Math.max(40, o.glide), t0 + dur);

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  if (o.swell) {
    gain.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.8);
  } else {
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  if (o.wet && reverb) {
    const send = c.createGain();
    send.gain.value = o.wet;
    gain.connect(send);
    send.connect(reverb);
  }
  source.start(t0);
  source.stop(t0 + dur + 0.05);
}

// Ноты мажорного арпеджио (полутона от основной)
const ARP = [0, 4, 7, 12, 16, 19, 24];
const note = (base: number, semitones: number) => base * Math.pow(2, semitones / 12);

// ---------------------------------------------------------------------
//  ГОТОВЫЕ ЗВУКИ
// ---------------------------------------------------------------------
export const sfx = {
  /** Нажатие кнопки: мягкий стеклянный «тап». */
  click(): void {
    tone({ freq: 1900, glide: 1250, dur: 0.05, vol: 0.07, type: "triangle" });
    noise({ dur: 0.02, vol: 0.025, type: "highpass", freq: 6500 });
  },

  /** Переход между разделами. */
  nav(): void {
    tone({ freq: 520, glide: 820, dur: 0.09, vol: 0.06, type: "sine", wet: 0.2 });
    bell(1318, 0.03, 0.04, 0.3, 0.3);
  },

  /** Выбор предмета. */
  select(): void {
    bell(1175, 0, 0.08, 0.4, 0.35);
    bell(1568, 0.055, 0.065, 0.5, 0.35);
  },

  /** Переключатель звука. */
  toggle(on: boolean): void {
    if (on) {
      bell(880, 0, 0.09, 0.5, 0.35);
      bell(1318, 0.07, 0.09, 0.7, 0.35);
    } else {
      tone({ freq: 660, glide: 330, dur: 0.18, vol: 0.07, type: "sine" });
    }
  },

  /** Открывается окно. */
  modal(): void {
    tone({ freq: 440, glide: 940, dur: 0.18, vol: 0.05, wet: 0.25 });
    noise({ dur: 0.18, vol: 0.02, type: "bandpass", freq: 800, glide: 3200, wet: 0.2 });
  },

  /** Закрывается окно. */
  close(): void {
    tone({ freq: 880, glide: 460, dur: 0.14, vol: 0.05, wet: 0.2 });
  },

  /** Не хватает FC / нельзя. */
  error(): void {
    tone({ freq: 220, glide: 170, dur: 0.16, vol: 0.09, type: "triangle", lowpass: 900 });
    tone({ freq: 196, glide: 150, dur: 0.2, vol: 0.09, type: "triangle", lowpass: 900, at: 0.1 });
  },

  /** Старт открытия кейса: щелчок замка, глубокий «бум», блеск. */
  open(): void {
    noise({ dur: 0.03, vol: 0.07, type: "highpass", freq: 3500 });
    tone({ freq: 90, glide: 44, dur: 0.55, vol: 0.3, wet: 0.25 });
    bell(523, 0.05, 0.08, 0.9, 0.6);
    bell(784, 0.13, 0.07, 1.0, 0.6);
    bell(1047, 0.21, 0.06, 1.1, 0.6);
  },

  /** Мягкий шум вращения рулетки на всё время прокрутки. */
  whoosh(ms: number): void {
    const dur = ms / 1000;
    noise({ dur, vol: 0.05, type: "bandpass", freq: 500, glide: 1900, q: 0.7, wet: 0.2, swell: true });
    tone({ freq: 110, glide: 240, dur, vol: 0.035, type: "sine", attack: dur * 0.5, lowpass: 600 });
  },

  /** Тик, когда предмет проходит под указателем (progress 0..1). */
  tick(progress = 0): void {
    const p = Math.min(1, Math.max(0, progress));
    const base = 2400 - 1400 * p;
    tone({ freq: base, glide: base * 0.55, dur: 0.04, vol: 0.06 + 0.05 * p, type: "triangle" });
    noise({ dur: 0.012, vol: 0.035, type: "highpass", freq: 5200 });
  },

  /** Рулетка остановилась. */
  land(): void {
    tone({ freq: 160, glide: 58, dur: 0.34, vol: 0.28, wet: 0.2 });
    bell(880, 0, 0.1, 0.9, 0.5);
  },

  /** Раскрытие предмета: чем реже предмет, тем богаче звук (rank 0..6). */
  reveal(rank: number): void {
    const r = Math.min(6, Math.max(0, rank));
    const base = 392 * (r >= 6 ? 1.12 : 1);
    const count = 1 + r;
    for (let i = 0; i < count; i++) {
      bell(note(base, ARP[i]), i * 0.085, 0.1 + r * 0.008, 1.1 + r * 0.22, 0.6, (i % 2 ? 1 : -1) * 0.25);
    }
    if (r >= 4) noise({ dur: 0.9, vol: 0.04, type: "highpass", freq: 3000, glide: 9000, wet: 0.5, swell: true });
    if (r >= 5) {
      tone({ freq: 62, glide: 36, dur: 1.0, vol: 0.36, wet: 0.3 });
      noise({ dur: 0.35, vol: 0.09, type: "lowpass", freq: 900, glide: 120 });
    }
    if (r >= 6) {
      for (let j = 0; j < 7; j++) {
        bell(2093 * (1 + Math.random() * 0.9), 0.3 + j * 0.11, 0.045, 1.0, 0.7, Math.random() * 2 - 1);
      }
    }
  },

  /** Старт апгрейда: нарастающий синтезатор. */
  upgradeStart(ms = 5200): void {
    const dur = ms / 1000;
    tone({ freq: 130, glide: 520, dur: Math.min(dur, 2.4), vol: 0.05, type: "sawtooth", lowpass: 1600, attack: 0.4 });
    noise({ dur: Math.min(dur, 2.6), vol: 0.045, type: "bandpass", freq: 400, glide: 3000, q: 0.8, wet: 0.25, swell: true });
    tone({ freq: 70, glide: 48, dur: 0.4, vol: 0.2 });
    bell(660, 0.02, 0.06, 0.6, 0.5);
  },

  /** Успешный апгрейд. */
  win(): void {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(f, i * 0.07, 0.12, 1.5, 0.65, (i % 2 ? 1 : -1) * 0.3));
    tone({ freq: 131, glide: 196, dur: 0.9, vol: 0.12, type: "triangle", lowpass: 800, attack: 0.1 });
    noise({ dur: 0.7, vol: 0.035, type: "highpass", freq: 4000, glide: 10000, wet: 0.5, swell: true });
  },

  /** Неудачный апгрейд: мягкое падение, без резкости. */
  lose(): void {
    bell(392, 0, 0.11, 1.0, 0.55);
    bell(311, 0.14, 0.1, 1.1, 0.55);
    bell(233, 0.3, 0.09, 1.3, 0.6);
    tone({ freq: 110, glide: 52, dur: 0.6, vol: 0.2, wet: 0.2 });
    tone({ freq: 196, glide: 120, dur: 1.0, vol: 0.06, type: "triangle", lowpass: 700, attack: 0.08 });
  },

  /** Получение FC. */
  coin(): void {
    bell(1568, 0, 0.09, 0.55, 0.3);
    bell(2093, 0.07, 0.08, 0.7, 0.3);
    noise({ dur: 0.03, vol: 0.03, type: "highpass", freq: 7000, at: 0.07 });
  },

  /** Продажа предмета: «кассовый» звон. */
  sell(): void {
    noise({ dur: 0.04, vol: 0.06, type: "highpass", freq: 4500 });
    bell(1760, 0.02, 0.1, 0.8, 0.4);
    bell(2349, 0.1, 0.1, 1.0, 0.4);
    tone({ freq: 880, glide: 440, dur: 0.12, vol: 0.05, type: "triangle", at: 0.02 });
  },
};

// ---------------------------------------------------------------------
//  Наблюдатель за анимацией: вызывает onTick каждый раз, когда
//  значение пересекает очередную «отметку» (для синхронных тиков).
// ---------------------------------------------------------------------
export function watchTicks(
  read: () => number,
  step: number,
  durationMs: number,
  onTick: (progress: number) => void,
  minGapMs = 42
): () => void {
  const startedAt = performance.now();
  let lastIndex = Math.floor(read() / step);
  let lastTick = 0;
  let frame = 0;
  let alive = true;

  const loop = () => {
    if (!alive) return;
    const now = performance.now();
    const index = Math.floor(read() / step);
    if (index !== lastIndex) {
      lastIndex = index;
      if (now - lastTick >= minGapMs) {
        lastTick = now;
        onTick(Math.min(1, (now - startedAt) / durationMs));
      }
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return () => {
    alive = false;
    cancelAnimationFrame(frame);
  };
}
