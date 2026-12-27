import type { Preset } from './presets.ts';
import type { IdOf, NumMeta, Settings } from './settings.ts';
import { DEF, META } from './settings.ts';

/* ───────────────────────── Macros ─────────────────────────
   A macro is one slider that moves several settings along a curve. It stores nothing: where
   it stands is read back from the settings, as the nearest point of that curve. */
type Key = IdOf<number>;
/* a setting, its value at the good end, at the bad end, and how late it sets in (a power) */
type Leg = readonly [Key, number, number, number?];
const meta = (k: Key) => META[k] as NumMeta;
const put = (o: Preset, k: Key, v: number): void => {
  const { step, min, max } = meta(k);
  o[k] = Math.min(max, Math.max(min, +(Math.round(v / step) * step).toFixed(4)));
};

/* From the factory to the last day. A set that was looked after stands at KEPT, where every
   setting has its default. Faults that are not wear (a stuck gun, a crack) are left alone. */
const KEPT = 0.15;
const AGE: readonly Leg[] = [
  ['dust', 0, 0.9],
  ['smudge', 0, 0.6],
  ['scratch', 0, 0.6],
  ['yellow', 0, 0.9],
  ['convX', 0, 0.5],
  ['convY', 0, 0.3],
  ['pin', 0, 0.15],
  ['rot', 0, -0.5],
  ['flick', 0, 0.5, 2],
  ['age', 0, 0.95],
  ['wear', 0, 0.85],
  ['burn', 0, 0.5, 1.6],
  ['gunB', 1, 0.4, 2],
  ['gunG', 1, 0.8, 2.5],
  ['bright', 0, 0.1],
  ['g2', 0, 0.3, 1.6],
  ['ion', 0, 0.4, 3],
  ['swim', 0, 0.4, 2.5],
  ['linV', 0, 0.4, 2.5],
  ['retrace', 0, 0.35, 3],
  ['cut', 0, 0.2, 4],
  ['arc', 0, 0.25, 4],
  ['aHum', 0.25, 0.85],
  ['aStat', 0.2, 0.9],
];
function age(x: number): Preset {
  const o: Preset = {};
  for (const [k, a, b, p = 1.3] of AGE) {
    const d = DEF[k];
    put(o, k, x < KEPT ? a + (d - a) * (x / KEPT) : d + (b - d) * ((x - KEPT) / (1 - KEPT)) ** p);
  }
  return o;
}

/* What can go wrong depends on where the picture comes from: a cable hums, an aerial ghosts,
   a tape drops out. The connection and the tape settings in use say which. */
const SIGNAL = {
  rgb: [
    ['noise', 0, 0.2, 1.2],
    ['hum', 0, 0.4, 1.2],
    ['jitter', 0, 0.1, 1.2],
  ],
  cable: [
    ['noise', 0.005, 0.3],
    ['hum', 0, 0.35],
    ['jitter', 0, 0.08],
    ['ghost', 0, 0.3, 2],
    ['herr', 0, 0.25, 2],
  ],
  aerial: [
    ['noise', 0.02, 0.6],
    ['ghost', 0, 0.7],
    ['herr', 0, 0.45, 2],
    ['hum', 0.02, 0.35],
    ['jitter', 0, 0.15, 2],
    ['flag', 0, 0.5, 2],
    ['cochan', 0, 0.4, 3],
    ['aHiss', 0.4, 0.9, 1],
  ],
  tape: [
    ['noise', 0.03, 0.16],
    ['tape', 0.1, 1],
    ['head', 0.3, 1, 1],
    ['drop', 0, 0.85],
    ['track', 0, 0.9, 3],
    ['jitter', 0, 0.06, 2],
    ['flag', 0, 0.5, 2],
    ['aHiss', 0.5, 0.9, 1],
  ],
} satisfies Record<string, readonly Leg[]>;
const source = (P: Settings): keyof typeof SIGNAL =>
  P.conn === 'rgb'
    ? 'rgb'
    : P.tape > 0 ||
        P.track > 0 ||
        P.head > 0 ||
        P.drop > 0 ||
        P.gen > 0 ||
        P.guard > 0 ||
        P.vcr !== 'play' ||
        P.aTape > 0
      ? 'tape'
      : P.conn === 'rf'
        ? 'aerial'
        : 'cable';
function signal(x: number, P: Settings): Preset {
  const o: Preset = {};
  for (const [k, a, b, p = 1.6] of SIGNAL[source(P)] as readonly Leg[])
    put(o, k, a + (b - a) * (1 - x) ** p);
  return o;
}

export interface Macro {
  id: string;
  label: string;
  note: string;
  /* the settings at this position of the slider, from 0 to 1 */
  at(x: number, P: Settings): Preset;
}
export const MACROS: readonly Macro[] = [
  {
    id: 'age',
    label: 'Age',
    note: 'From the factory, on the left, to its last day. Moves dust, wear, drift and the like.',
    at: age,
  },
  {
    id: 'signal',
    label: 'Signal quality',
    note: 'From barely there, on the left, to perfect. What degrades depends on the connection.',
    at: signal,
  },
];
export const MACRO_KEYS = new Set<string>([
  ...AGE.map(([k]) => k),
  ...Object.values(SIGNAL).flatMap((L) => L.map(([k]) => k)),
  'conn',
  'gen',
  'guard',
  'vcr',
  'aTape',
]);
/* where the slider stands for these settings: the nearest point of the curve */
export function where(m: Macro, P: Settings): number {
  const snap = (k: Key, v: number) => {
    const { step, min, max } = meta(k);
    return Math.min(max, Math.max(min, +(Math.round(v / step) * step).toFixed(4)));
  };
  let best = 0,
    least = Infinity;
  if (m.id === 'age') {
    for (let i = 0; i <= 100; i++) {
      const x = i / 100;
      let d = 0;
      for (const [k, a, b, p = 1.3] of AGE) {
        const { min, max } = meta(k),
          df = DEF[k],
          v = x < KEPT ? a + (df - a) * (x / KEPT) : df + (b - df) * ((x - KEPT) / (1 - KEPT)) ** p,
          q = snap(k, v);
        d += ((q - P[k]) / (max - min)) ** 2;
      }
      if (d < least) {
        least = d;
        best = x;
      }
    }
    return best;
  }
  const legs = SIGNAL[source(P)] as readonly Leg[];
  for (let i = 0; i <= 100; i++) {
    const x = i / 100;
    let d = 0;
    for (const [k, a, b, p = 1.6] of legs) {
      const { min, max } = meta(k),
        q = snap(k, a + (b - a) * (1 - x) ** p);
      d += ((q - P[k]) / (max - min)) ** 2;
    }
    if (d < least) {
      least = d;
      best = x;
    }
  }
  return best;
}
