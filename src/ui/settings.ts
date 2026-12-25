import type { Family, Preset } from '#/config/presets.ts';
import { KEEP, LAYERS, OWNS } from '#/config/presets.ts';
import type { Meta, NumMeta, SettingId, SettingValue } from '#/config/settings.ts';
import { DEF, META, isSetting } from '#/config/settings.ts';
import { CASEP } from '#/tube/tube.ts';
import { list, show, showAll } from './panel.ts';
import { $, P, all, base, layered, state, store } from './state.ts';
import { fit } from './view.ts';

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
  if (old !== v) after(id);
  if (!quiet) save();
  return true;
}
function after(id: SettingId): void {
  /* nothing is built yet when saved settings are read */
  if (!state.tube) return;
  if (CASEP.has(id)) state.tube.caseDirty = true;
  if (id === 'caseCol') state.tube.decal();
  if (id === 'mode') {
    state.comp.setMode(P.mode);
    state.pic = 0;
  }
  if (id === 'res' || id === 'auto') {
    state.tube.scale = 1;
    fit();
  }
  if (id === 'stats') $('stat').hidden = !P.stats;
}
let sT: ReturnType<typeof setTimeout>;
export const save = () => {
  clearTimeout(sT);
  sT = setTimeout(() => store.set('crt.set', { cur: state.cur, layers: state.layers, P }), 250);
};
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
  const a = all()[n];
  if (!a) return;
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
  if (n && !(n in LAYERS[f])) return false;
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
/* what differs from the defaults, which is all a preset has to hold */
export const diff = (): Preset => {
  const o: Preset = {};
  for (const k of Object.keys(P) as SettingId[])
    if (!KEEP.includes(k) && P[k] !== DEF[k]) assign(o, k, P[k]);
  return o;
};
