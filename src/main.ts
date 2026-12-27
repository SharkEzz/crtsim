import { Player } from './audio/music.ts';
import { Sound } from './audio/sound.ts';
import { FAMILIES, LAYERS, OWNS, PRESETS } from './config/presets.ts';
import { isSetting } from './config/settings.ts';
import { Computer } from './machine/computer.ts';
import type { View } from './tube/tube.ts';
import { Tube } from './tube/tube.ts';
import { deg, knock, media, note, pc, take_ } from './ui/actions.ts';
import { host } from './ui/host.ts';
import { initInput } from './ui/input.ts';
import { build, initPanel, list, pan, showAll } from './ui/panel.ts';
import { MACROS } from './config/macros.ts';
import {
  assign,
  clean,
  layer,
  macro,
  pack,
  preset,
  set,
  shuffle,
  swap,
  unpack,
} from './ui/settings.ts';
import { $, P, all, calm, state, store } from './ui/state.ts';
import { fit, turned, zoom } from './ui/view.ts';

/* ───────────────────────── Page ───────────────────────── */
initInput();
initPanel();
/* main loop */
let refit = false,
  last = 0,
  frames = 0,
  slowN = 0,
  acc = 0,
  arcs = 0,
  cuts = 0;
function step(dt: number): void {
  if (refit) {
    refit = false;
    fit();
  }
  if (state.autoD > 0 && (state.autoD -= dt) <= 0) deg();
  const v = state.tube.view;
  if (v.s !== state.tv.s || v.x !== state.tv.x || v.y !== state.tv.y) {
    const k = 1 - Math.exp(-dt * 13);
    v.s *= Math.pow(state.tv.s / v.s, k);
    v.x += (state.tv.x - v.x) * k;
    v.y += (state.tv.y - v.y) * k;
    if (
      Math.abs(v.s / state.tv.s - 1) < 0.0004 &&
      Math.hypot(v.x - state.tv.x, v.y - state.tv.y) < state.tv.s * 0.3
    )
      Object.assign(v, state.tv);
  }
  const cam = state.tube;
  if (cam.yaw !== P.camYaw || cam.pitch !== P.camPitch) {
    const k = 1 - Math.exp(-dt * 13);
    cam.yaw += (P.camYaw - cam.yaw) * k;
    cam.pitch += (P.camPitch - cam.pitch) * k;
    if (Math.hypot(P.camYaw - cam.yaw, P.camPitch - cam.pitch) < 0.02) turned();
  }
  /* nobody could turn it on again: its switch goes with the things of the room */
  if (!state.comp.on && !+P.decor) pc(true);
  state.pl.tick(dt);
  state.tube.audR = P.sbar > 0 && state.snd.on ? state.snd.heard(state.tube.aud) : 0;
  const ch = state.comp.tick(Math.min(dt, 0.1), +P.baud);
  state.tube.frame(dt, ch);
  if (state.tube.arcs !== arcs) {
    arcs = state.tube.arcs;
    state.snd.arc(state.tube.arcA);
  }
  if (state.tube.cuts !== cuts) {
    cuts = state.tube.cuts;
    state.snd.cut();
  }
  if (state.tube.rolled) state.snd.tick_();
  if (ch) state.pic = state.pic || 1;
  state.snd.update(false, state.tube.st);
  acc += dt;
  if (state.pic !== 2 && state.snd.on && P.aBuzz > 0 && !state.snd.mute && acc > 0.085) {
    state.snd.picture(state.tube.rows, P.field);
    state.pic = 2;
    acc = 0;
  } else if (ch && acc > 0.085) state.pic = 0;
}
function loop(t: number): void {
  if (state.stop) return;
  requestAnimationFrame(loop);
  const raw = (t - last) / 1000;
  last = t;
  if (raw <= 0 || raw > 1) return;
  const D = state.tube.dts;
  D.push(raw);
  if (D.length > 90) D.shift();
  frames++;
  if (frames % 30 === 0 && D.length > 40) {
    const s = [...D].sort((a, b) => a - b);
    const m = s[s.length >> 1];
    state.tube.hz = Math.abs(state.tube.hz * m - 1) < 0.01 ? state.tube.hz * 0.9 + 0.1 / m : 1 / m;
    if (P.auto && document.visibilityState === 'visible') {
      if (m > 0.0245) slowN++;
      else slowN = 0;
      if (slowN > 3 && state.tube.scale > 0.45) {
        state.tube.scale *= 0.85;
        slowN = 0;
        fit();
      }
    }
    if (P.stats)
      $('stat').textContent =
        `${state.tube.hz.toFixed(1)} Hz display, ${(state.tube.F || P.field).toFixed(1)} Hz tube\n${state.tube.w} × ${state.tube.h} px, ${state.tube.p3 ? 'Display P3' : 'sRGB'}\nrolling beam ${state.tube.scanV > 0.01 ? Math.round(state.tube.scanV * 100) + '%' : 'off'}, sag ${(state.tube.st.avg * 100).toFixed(1)}% load`;
  }
  step(Math.min(raw, 0.1));
}
/* for the console and the tests */
const handle = () => ({
  P,
  host,
  pl: state.pl,
  media,
  take_,
  set,
  preset,
  layer,
  knock,
  pc,
  shuffle,
  swap,
  pack,
  unpack,
  /* a slider that moves several settings: 'age' or 'signal', from 0 to 1 */
  macro(id: string, x: number): boolean {
    const m = MACROS.find((m) => m.id === id);
    if (m) macro(m, x);
    return !!m;
  },
  tube: state.tube,
  comp: state.comp,
  snd: state.snd,
  step,
  zoom,
  PRESETS,
  LAYERS,
  OWNS,
  get layers() {
    return state.layers;
  },
  get tv() {
    return state.tv;
  },
  halt() {
    state.stop = true;
  },
  view(v: Partial<View>) {
    state.tube.mode = 'free';
    state.tv = { ...state.tube.view, ...v };
    state.tube.view = { ...state.tv };
    turned();
  },
});
declare global {
  var CRT: ReturnType<typeof handle>;
}
try {
  const sv = store.get<{
    cur: string;
    layers?: Record<string, unknown>;
    P?: Record<string, unknown>;
  } | null>('crt.set', null);
  if (sv?.P) {
    for (const k in sv.P) {
      const v = clean(k, sv.P[k]);
      if (v !== undefined && isSetting(k)) assign(P, k, v);
    }
    if (Object.hasOwn(all(), sv.cur)) {
      state.cur = sv.cur;
      for (const f of FAMILIES) {
        const n = sv.layers?.[f];
        if (typeof n === 'string' && Object.hasOwn(LAYERS[f], n)) state.layers[f] = n;
      }
    }
  }
  state.comp = new Computer(host);
  state.comp.setMode(P.mode);
  state.snd = new Sound(() => P);
  state.pl = new Player(state.snd);
  state.tube = new Tube($('gl'), state.comp, P);
  state.tube.still = calm;
  build();
  list();
  showAll();
  /* a link that carries settings: they are taken once, then the address is put back, so that
     reloading the page keeps what was changed since */
  const linked = () => {
    if (unpack(location.hash)) history.replaceState(null, '', location.href.split('#')[0]);
  };
  linked();
  addEventListener('hashchange', () => {
    state.tube.fade();
    linked();
  });
  $('stat').hidden = !P.stats;
  if (matchMedia('(max-width:900px)').matches) pan(false);
  const ro = new ResizeObserver(() => {
    refit = true;
  });
  fit();
  ro.observe($('stage'));
  $('bZoom').textContent = 'Zoom in';
  $('gl').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.stop = true;
    state.pl.stop();
    if (state.snd.on) void state.snd.c.suspend().catch(() => {});
    note('The graphics driver reset. Reload the page to continue.');
  });
  document.fonts
    .load('600 76px "Barlow Semi Condensed"')
    .then(() => state.tube.reprint())
    .catch(() => {});
  state.comp.boot(P.fast);
  state.tube.on = true;
  state.tube.pt = 0;
  state.comp.hold = 300;
  window.CRT = handle();
  requestAnimationFrame((t) => {
    last = t;
    requestAnimationFrame(loop);
  });
} catch (e) {
  note((e as Error).message);
  console.error(e);
}
