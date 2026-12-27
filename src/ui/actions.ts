import type { PixelProgram } from '#/machine/types.ts';
import type { Button } from '#/scene/tower.ts';
import { Media } from '#/programs/media.ts';
import { isApp, stem } from '#/os/installed.ts';
import { $, P, state } from './state.ts';

/* what the buttons, the keys and the machine can ask of the page */
export function wake(): void {
  if (!state.awake) {
    try {
      /* the hard disk is heard coming up to speed when the machine has only just started */
      state.snd.turns = !state.comp.on || state.comp.state === 'boot' ? 0 : 1;
      state.snd.air = +state.comp.on;
      state.snd.start();
      state.awake = true;
      $('bSnd').setAttribute('aria-pressed', 'true');
      state.snd.shot(state.snd.bSta, state.snd.gEv, 0.3 * P.aStat);
      state.pic = 0;
    } catch {
      note('Sound could not start in this browser.');
      return;
    }
    note('');
  }
  if (state.snd.on && state.snd.c.state === 'suspended') void state.snd.c.resume().catch(() => {});
}
let nT: ReturnType<typeof setTimeout>;
export function note(t: string, ms?: number): void {
  clearTimeout(nT);
  const n = $('note');
  if (t) n.textContent = t;
  n.classList.toggle('off', !t);
  if (ms) nT = setTimeout(() => n.classList.add('off'), ms);
}
export function deg(): void {
  state.tube.degauss();
  state.snd.degauss();
}
export function knock(): void {
  state.tube.tap();
  state.snd.knock();
}
export function pow(v: boolean): void {
  if (v === state.tube.on) return;
  state.tube.power(v);
  state.snd.power(v);
  $('bPow').setAttribute('aria-pressed', String(v));
  if (v) {
    if (P.autoDeg) state.autoD = 0.22;
  }
}
/* The switch of the computer. Without a signal the monitor stays lit, and black. */
export function pc(on: boolean): void {
  if (on === state.comp.on) return;
  state.comp.turn(on);
  state.snd.supply(on);
  if (on) note('');
  else asleep();
}
/* A finger goes down on a button of the tower, or up: the switch and TURBO answer at once, RESET
   when it is let go, unless the finger has left it. */
export function press(b: Button): void {
  const { comp, snd, tube } = state;
  tube.finger = b;
  if (b === 'power') return pc(!comp.on);
  snd.button(true);
  if (b === 'turbo') comp.turbo = !comp.turbo;
}
export function release(still: boolean): void {
  const { comp, snd, tube } = state,
    b = tube.finger;
  tube.finger = null;
  if (!b || b === 'power') return;
  snd.button(false);
  if (b === 'reset' && still) comp.reset();
}
export const asleep = (): void =>
  note('The computer is off. Its switch is on the tower, beside the monitor.', 7000);
/* put a picture, a video or the camera on the tube */
export function show_(m: PixelProgram): void {
  const { comp } = state;
  if (!comp.on) {
    m.end?.();
    return asleep();
  }
  /* leaving a game may lead back to the desktop */
  for (let n = 0; comp.prog && n < 5; n++) {
    comp.prog.keep?.();
    comp.quit();
  }
  comp.brk();
  comp.do(() => comp.start(m));
}
export function media(f: File): void {
  const url = URL.createObjectURL(f),
    done = () => URL.revokeObjectURL(url);
  if (f.type.startsWith('image/')) {
    const i = new Image();
    i.onload = () => {
      show_(new Media(i, f.name, done));
      note('Up and down change the fit. Esc leaves.', 5000);
    };
    i.onerror = () => {
      done();
      note('That picture could not be read.', 4000);
    };
    i.src = url;
  } else {
    const v = document.createElement('video');
    v.loop = true;
    v.playsInline = true;
    v.src = url;
    v.onloadeddata = () => {
      v.onloadeddata = null;
      const detach = state.snd.media(v);
      v.play().catch(() => {
        v.muted = true;
        void v.play().catch(() => {});
      });
      show_(
        new Media(v, f.name, () => {
          v.pause();
          detach();
          v.removeAttribute('src');
          v.load();
          done();
        }),
      );
      if (state.comp.on)
        note('Space pauses, left and right skip, up and down change the fit. Esc leaves.', 6000);
    };
    v.onerror = () => {
      done();
      note('This browser cannot play that video.', 4000);
    };
  }
}
export async function take_(f?: File | null): Promise<void> {
  if (!f) return;
  wake();
  if (/^(image|video)\//.test(f.type)) return media(f);
  if (f.size > 400000) return note('Text files up to 400 KB fit on disk C.', 4000);
  const t = (await f.text()).replace(/\r\n?/g, '\n');
  if (/\u0000/.test(t)) return note('Only text, pictures and videos can be loaded.', 4000);
  const { disk } = state.comp;
  if (isApp(t)) {
    /* among the commands, in place of an older one */
    const name = stem(f.name).replace(/\W/g, '').slice(0, 16).toUpperCase() || 'APP',
      ok = disk.put(`DOS/${name}.${disk.get(`DOS/${name}.COM`) === null ? 'EXE' : 'COM'}`, t);
    state.comp.h.disk(9);
    return note(
      `${name} is installed: type ${name}. It can do whatever this page can.` +
        (ok ? '' : ' Disk C is full: it will be lost when the page closes.'),
      7000,
    );
  }
  const p = disk.free(disk.path(f.name.replace(/\s+/g, '_')), t),
    ok = disk.put(p, t);
  state.comp.h.disk(5);
  note(ok ? `${p} is on disk C.` : `Disk C is full: ${p} will be lost when the page closes.`, 5000);
}
