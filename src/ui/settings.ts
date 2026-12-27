import type { Family, Preset } from '#/config/presets.ts';
import type { Macro } from '#/config/macros.ts';
import { MACRO_KEYS } from '#/config/macros.ts';
import { FAMILIES, KEEP, LAYERS, OWNS, PRESETS } from '#/config/presets.ts';
import type { Meta, NumMeta, SettingId, SettingValue } from '#/config/settings.ts';
import { DEF, META, isSetting } from '#/config/settings.ts';
import type { Loan } from '#/machine/types.ts';
import { MARKS } from '#/tube/tube.ts';
import { list, show, showAll, showMacros } from './panel.ts';
import { $, P, all, base, layered, state, store } from './state.ts';
import { aim, fit } from './view.ts';

/* value <-> slider position */
export const pos = (m: NumMeta, v: number) =>
    m.log ? Math.log(v / m.min) / Math.log(m.max / m.min) : (v - m.min) / (m.max - m.min),
  val = (m: NumMeta, x: number) => {
    let v = m.log ? m.min * Math.pow(m.max / m.min, x) : m.min + x * (m.max - m.min);
    const s = m.log ? (v >= 100 ? 5 : v >= 10 ? 0.5 : v >= 2 ? 0.1 : m.step) : m.step;
    v = Math.round(v / s) * s;
    return Math.min(m.max, Math.max(m.min, +v.toFixed(4)));
  };
export const fmt = (v: number) => String(+v.toFixed(3));
/* what a setting may hold, made from anything: a JSON file, a slider, SET in BASIC */
export function clean(id: string, v: unknown): SettingValue | undefined {
  if (!isSetting(id)) return;
  const m: Meta = META[id];
  if (m.kind === 'check') {
    if (typeof v === 'number') return v !== 0;
    if (v === true || v === 'true' || v === 'on' || v === '1') return true;
    if (v === false || v === 'false' || v === 'off' || v === '0') return false;
    return;
  }
  if (m.kind === 'sel') {
    const s = String(v);
    return Object.hasOwn(m.opts, s) ? (s as SettingValue) : undefined;
  }
  const n = parseFloat(String(v).replace(',', '.'));
  return isFinite(n) ? Math.min(m.max, Math.max(m.min, n)) : undefined;
}
/* writes a value that clean() has accepted for this very setting */
export function assign<K extends SettingId>(to: Preset, id: K, v: SettingValue): void {
  to[id] = v as Preset[K];
}
export function set(id: string, x: unknown, quiet = false): boolean {
  const v = clean(id, x);
  if (v === undefined || !isSetting(id)) return false;
  const old = P[id];
  assign(P, id, v);
  show(id);
  if (old !== v) {
    after(id);
    if (MACRO_KEYS.has(id)) showMacros();
  }
  if (!quiet) save();
  return true;
}
function after(id: SettingId): void {
  /* nothing is built yet when saved settings are read */
  if (!state.tube) return;
  if (MARKS.has(id)) state.tube.marksDirty = true;
  if (id === 'mode') {
    state.comp.setMode(P.mode);
    state.pic = 0;
    /* the monitor finds its lock again, and a relay picks the new scan rate */
    state.tube.resync();
    if (state.snd.on) state.snd.relay();
  }
  if (id === 'field' || id === 'aBuzz') state.pic = 0;
  if (id === 'camYaw' || id === 'camPitch' || id === 'decor') aim();
  /* another case is framed another way */
  if (id === 'shape') fit();
  if (id === 'res' || id === 'auto') {
    state.tube.scale = 1;
    fit();
  }
  if (id === 'stats') $('stat').hidden = !P.stats;
}
/* The settings that applications have changed: what they were, what the application made of
   them, and which one did. The preset goes with them when one of them picked another. */
const lent = new Map<SettingId, { was: SettingValue; now: SettingValue; by: object }>();
let guest: { by: object; now: string; cur: string; layers: typeof state.layers } | null = null;
let sT: ReturnType<typeof setTimeout> | undefined;
const flushSave = () => {
  const own: Preset = { ...P };
  for (const [k, l] of lent) if (P[k] === l.now) assign(own, k, l.was);
  const { cur, layers } = guest && state.cur === guest.now ? guest : state;
  store.set('crt.set', { cur, layers, P: own });
};
addEventListener('pagehide', () => {
  if (sT !== undefined) {
    clearTimeout(sT);
    sT = undefined;
    flushSave();
  }
});
/* a page closed while an application runs must open again as the person left it */
export const save = () => {
  clearTimeout(sT);
  sT = setTimeout(() => {
    sT = undefined;
    flushSave();
  }, 250);
};
export function lend(): Loan {
  const by = {},
    watched = <T>(f: () => T): T => {
      const old = { ...P },
        r = f();
      for (const k of Object.keys(P) as SettingId[])
        if (P[k] !== old[k]) lent.set(k, { was: lent.get(k)?.was ?? old[k], now: P[k], by });
      return r;
    };
  return {
    set: (id, v) => watched(() => set(id, v)),
    preset(n) {
      if (!Object.hasOwn(all(), n)) return;
      const { cur, layers } = guest ?? state;
      guest = { by, now: n, cur, layers: { ...layers } };
      watched(() => preset(n));
    },
    burn() {
      state.tube.burnNow();
      if (P.burn < 0.3) watched(() => set('burn', 0.6));
    },
    end() {
      const next: Preset = {};
      let any = false;
      for (const [k, l] of lent) {
        if (l.by !== by) continue;
        if (P[k] === l.now) assign(next, k, l.was);
        lent.delete(k);
        any = true;
      }
      if (guest?.by === by) {
        if (state.cur === guest.now) {
          state.cur = guest.cur;
          state.layers = guest.layers;
        }
        guest = null;
        any = true;
      }
      if (!any) return;
      apply(next);
      list();
      showAll();
      save();
    },
  };
}
/* applies values that are already settings of the right kind */
function apply(next: Preset): void {
  for (const k of Object.keys(next)) {
    if (!isSetting(k)) continue;
    const v = clean(k, next[k]);
    if (v === undefined) continue;
    const o = P[k];
    assign(P, k, v);
    if (o !== v) after(k);
  }
}
export function preset(n: string): void {
  const A = all();
  if (!Object.hasOwn(A, n)) return;
  const a = A[n];
  state.cur = n;
  state.layers = {};
  const next = { ...DEF, ...a };
  for (const k of KEEP) assign(next, k, P[k]);
  apply(next);
  list();
  showAll();
  save();
}
/* A layer changes the settings of its family and nothing else. Without a name, the family goes
   back to what the preset says. */
export function layer(f: Family, n: string): boolean {
  if (n && !Object.hasOwn(LAYERS[f], n)) return false;
  if (n) state.layers[f] = n;
  else delete state.layers[f];
  const to = base(),
    next: Preset = n ? layered(f, n) : {};
  if (!n) for (const k of OWNS[f]) assign(next, k, to[k]);
  apply(next);
  list();
  showAll();
  save();
  return true;
}
/* one slider that moves several settings at once */
export function macro(m: Macro, x: number): void {
  const next = m.at(Math.min(1, Math.max(0, x)), P);
  apply(next);
  for (const k of Object.keys(next)) if (isSetting(k)) show(k);
  showMacros();
  save();
}
/* a tube, a signal, a condition and a room, each drawn at random */
export function shuffle(): void {
  const next: Preset = {};
  for (const f of FAMILIES) {
    const names = Object.keys(LAYERS[f]),
      n = names[Math.floor(Math.random() * names.length)];
    state.layers[f] = n;
    Object.assign(next, layered(f, n));
  }
  apply(next);
  list();
  showAll();
  save();
}
/* Two sets of settings to go back and forth between. The second starts as a copy of the
   first; personal choices, such as the volume, belong to neither. */
interface Slot {
  cur: string;
  layers: typeof state.layers;
  P: Preset;
}
let other: Slot | null = null,
  second = false;
export function swap(): boolean {
  const mine: Slot = { cur: state.cur, layers: { ...state.layers }, P: { ...P } },
    to = other ?? mine;
  other = mine;
  if (all()[to.cur]) state.cur = to.cur;
  state.layers = { ...to.layers };
  const next = { ...to.P };
  for (const k of KEEP) assign(next, k, P[k]);
  apply(next);
  list();
  showAll();
  save();
  return (second = !second);
}
/* The settings as the end of a link, and back. A link holds what differs from the defaults
   and the name of the preset they started from. */
export const pack = (): string =>
  btoa(
    String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ n: state.cur, s: diff() }))),
  )
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export function unpack(hash: string): boolean {
  const m = /^#?s=([\w-]{1,20000})$/.exec(hash);
  if (!m) return false;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')),
      j: unknown = JSON.parse(
        new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))),
      );
    if (typeof j !== 'object' || !j || !('s' in j) || typeof j.s !== 'object' || !j.s) return false;
    const next: Preset = { ...DEF },
      s = j.s as Record<string, unknown>;
    for (const k of Object.keys(s)) {
      const v = clean(k, s[k]);
      if (v !== undefined && isSetting(k)) assign(next, k, v);
    }
    for (const k of KEEP) assign(next, k, P[k]);
    const n = 'n' in j ? j.n : '';
    state.cur =
      typeof n === 'string' && Object.hasOwn(PRESETS, n) ? n : 'Colour monitor, well kept';
    state.layers = {};
    apply(next);
    list();
    showAll();
    save();
    return true;
  } catch {
    return false;
  }
}
/* what differs from the defaults, which is all a preset has to hold */
export const diff = (): Preset => {
  const o: Preset = {};
  for (const k of Object.keys(P) as SettingId[])
    if (!KEEP.includes(k) && P[k] !== DEF[k]) assign(o, k, P[k]);
  return o;
};
