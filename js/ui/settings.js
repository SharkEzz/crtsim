import { KEEP } from '../config/presets.js';
import { DEF, META } from '../config/settings.js';
import { CASEP } from '../tube/tube.js';
import { list, show, showAll } from './panel.js';
import { $, P, all, state, store } from './state.js';
import { fit } from './view.js';

/* value <-> slider position */
export const pos = (m, v) =>
    m.log ? Math.log(v / m.min) / Math.log(m.max / m.min) : (v - m.min) / (m.max - m.min),
  val = (m, x) => {
    let v = m.log ? m.min * Math.pow(m.max / m.min, x) : m.min + x * (m.max - m.min);
    const s = m.log ? (v >= 100 ? 5 : v >= 10 ? 0.5 : v >= 2 ? 0.1 : m.step) : m.step;
    v = Math.round(v / s) * s;
    return Math.min(m.max, Math.max(m.min, +v.toFixed(4)));
  };
export const fmt = (v) => String(+(+v).toFixed(3));
export function clean(id, v) {
  const m = META[id];
  if (!m) return;
  if (m.kind === 'check') {
    if (v === true || v === 'true' || v === 'on' || v === '1') return true;
    if (v === false || v === 'false' || v === 'off' || v === '0') return false;
    return;
  }
  if (m.kind === 'sel') {
    v = String(v);
    return v in m.opts ? v : undefined;
  }
  v = parseFloat(String(v).replace(',', '.'));
  return isFinite(v) ? Math.min(m.max, Math.max(m.min, v)) : undefined;
}
export function set(id, v, quiet) {
  v = clean(id, v);
  if (v === undefined) return false;
  const old = P[id];
  P[id] = v;
  show(id);
  if (old !== v) after(id);
  if (!quiet) save();
  return true;
}
function after(id) {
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
let sT;
export const save = () => {
  clearTimeout(sT);
  sT = setTimeout(() => store.set('crt.set', { cur: state.cur, P }), 250);
};
export function preset(n) {
  const a = all()[n];
  if (!a) return;
  state.cur = n;
  const keep = {};
  for (const k of KEEP) keep[k] = P[k];
  const next = { ...DEF, ...a, ...keep };
  for (const k in next) {
    const v = clean(k, next[k]);
    if (v === undefined) continue;
    const o = P[k];
    P[k] = v;
    if (o !== v) after(k);
  }
  list();
  showAll();
  save();
}
export const diff = () => {
  const o = {};
  for (const k in P) if (!KEEP.includes(k) && P[k] !== DEF[k]) o[k] = P[k];
  return o;
};
