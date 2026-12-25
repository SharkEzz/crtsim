import { PRESETS } from '../config/presets.js';
import { DEF } from '../config/settings.js';

/* ───────────────────────── State shared by the page ───────────────────────── */
export const $ = (i) => document.getElementById(i),
  store = {
    get(k, d) {
      try {
        return JSON.parse(localStorage.getItem(k)) ?? d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
  };
/* current settings, by id */
export const P = { ...DEF };
/* everything several modules reassign; an import cannot be */
export const state = {
  tube: undefined,
  snd: undefined,
  comp: undefined,
  pl: undefined /* the machine, set by main.js */,
  user: store.get('crt.user', {}),
  cur: 'Colour monitor, well kept' /* saved presets, current preset */,
  tv: undefined /* the view the camera is heading for */,
  ptr: false /* the running program shows its own pointer */,
  awake: false /* sound has been started */,
  magOn: false,
  autoD: 0 /* seconds before the automatic degauss */,
  pic: 0 /* picture sound: 0 idle, 1 changed, 2 sent */,
  stop: false,
};
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const all = () => ({ ...PRESETS, ...state.user });
export const base = () => ({ ...DEF, ...all()[state.cur] });
