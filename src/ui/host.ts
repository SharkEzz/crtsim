import { META, isSetting } from '#/config/settings.ts';
import type { Host } from '#/machine/types.ts';
import { Media } from '#/programs/media.ts';
import { deg, note, pow, show_ } from './actions.ts';
import { ask, llm } from './llm.ts';
import { get, ring } from './net.ts';
import { E } from './panel.ts';
import { lend, preset, set } from './settings.ts';
import { $, P, all, state } from './state.ts';

declare global {
  interface Window {
    /* what tools/app.ts calls the application in the code it writes */
    ORISON_APP?: unknown;
  }
}
let wv: Float32Array<ArrayBuffer> | undefined,
  ringT = 0;
/* machine glue */
export const host: Host = {
  beep: (f, d) => state.snd.beep(f, d),
  /* a slower machine takes longer to read the same thing */
  disk(n, d) {
    const { comp, snd } = state;
    comp.work(d ?? 'c', d ? snd.floppy(n, d) : snd.disk(n / comp.pace));
  },
  relay: () => state.snd.relay(),
  signal: () => state.tube.resync(),
  get: (k) => (isSetting(k) ? P[k] : undefined),
  set: (k, v) => set(k, v),
  presets: all,
  preset,
  lend,
  degauss: () => deg(),
  burn() {
    state.tube.burnNow();
    if (P.burn < 0.3) set('burn', 0.6);
  },
  power: (v) => pow(v),
  note: (t, ms = 5000) => note(t, ms),
  async ring(t) {
    const { snd } = state;
    /* the note waits for someone to come back */
    note(t, document.hidden ? undefined : 5000);
    if (!snd.on) return;
    /* the sound is off while the page is hidden */
    if (snd.c.state === 'suspended') await snd.c.resume().catch(() => {});
    if (snd.c.state !== 'running') return;
    for (let k = 0; k < 6; k++) snd.beep(k % 2 ? 1320 : 1047, 0.14, k * 0.19);
    clearTimeout(ringT);
    ringT = window.setTimeout(() => {
      if (document.hidden) void snd.c.suspend().catch(() => {});
    }, 2500);
  },
  pointer: (v) => {
    state.ptr = v;
  },
  tone: (f, d, w = 'p50') => {
    if (state.snd.on) state.snd.note(w, f, state.snd.c.currentTime, d, 0.6);
  },
  music: (t, l) => state.pl.play(t, l),
  playing: () => !!state.pl.on,
  player: () => state.pl,
  wave() {
    if (!state.pl.on || !state.snd.on) return null;
    wv ??= new Float32Array(1024);
    state.snd.ana.getFloatTimeDomainData(wv);
    return wv;
  },
  stats: () => ({
    preset: state.cur,
    edited: Object.values(E).some((e) => e.r.classList.contains('mod')),
    tube: `${META.phos.opts[P.phos]}, ${META.mask.opts[P.mask].toLowerCase()}`,
    scan: `${state.comp.H} lines at ${(state.tube.F || P.field).toFixed(1)} Hz, beam ${state.tube.scanV > 0.01 ? 'rolling' : 'steady'}`,
    display: `${state.tube.hz.toFixed(0)} Hz, ${state.tube.p3 ? 'Display P3' : 'sRGB'}`,
    render: `${state.tube.w} x ${state.tube.h}`,
    load: `${(state.tube.st.avg * 100).toFixed(1)}% load`,
  }),
  pick(k) {
    const f = $('file');
    f.accept = k === 'text' ? '.txt,.bas,.bat,.mus,.icn,.exe,.md,.json,text/*' : 'image/*,video/*';
    f.value = '';
    const open = () => {
      try {
        f.click();
      } catch {}
    };
    open();
    note(
      k === 'text'
        ? 'Choose a text file. You can also drop one on the screen.'
        : 'Choose a picture or video. You can also drop one on the screen.',
      6000,
    );
  },
  async cam() {
    let s: MediaStream | undefined;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const v = document.createElement('video'),
        stream = s;
      v.muted = true;
      v.playsInline = true;
      v.srcObject = stream;
      await v.play();
      show_(
        new Media(v, 'Camera', () => {
          stream.getTracks().forEach((t) => t.stop());
          v.srcObject = null;
        }),
      );
      if (state.comp.on) note('Camera is live on the tube only. Esc turns it off.', 6000);
    } catch (e) {
      s?.getTracks().forEach((t) => t.stop());
      state.comp.err(
        (e as Error).name === 'NotFoundError'
          ? 'No camera found.'
          : 'The camera is not available here.',
      );
      state.comp.do(() => state.comp.idle());
    }
  },
  async save(n, t) {
    try {
      const d = await window.claude?.use?.('downloads');
      if (d) {
        await d.save({ filename: n, data: t });
        return;
      }
      if (window.claude) throw Error('no downloads here');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' }));
      a.download = n;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch {
      note('The file was not saved.', 4000);
    }
  },
  async copy(t) {
    try {
      await navigator.clipboard.writeText(t);
      return true;
    } catch {
      return false;
    }
  },
  evaluate(code) {
    /* a script of the page itself, which works from a file and wherever inline scripts do */
    const s = document.createElement('script');
    window.ORISON_APP = undefined;
    try {
      s.textContent = code;
      document.head.append(s);
      s.remove();
      return window.ORISON_APP;
    } finally {
      window.ORISON_APP = undefined;
    }
  },
  phone: (call) => state.snd.phone(call),
  modem: ring,
  fetch: get,
  llm,
  ask,
};
