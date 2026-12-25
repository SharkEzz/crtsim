import { Media } from '../programs/media.js';
import { $, P, state } from './state.js';

/* what the buttons, the keys and the machine can ask of the page */
export function wake() {
  if (!state.awake) {
    state.awake = true;
    try {
      state.snd.start();
      $('bSnd').setAttribute('aria-pressed', true);
      state.snd.shot(state.snd.bSta, state.snd.gEv, 0.3 * P.aStat);
      state.pic = 0;
    } catch (e) {
      note('Sound could not start in this browser.');
      return;
    }
    note('');
  }
  if (state.snd.c && state.snd.c.state === 'suspended') state.snd.c.resume();
}
let nT;
export function note(t, ms) {
  clearTimeout(nT);
  const n = $('note');
  if (t) n.textContent = t;
  n.classList.toggle('off', !t);
  if (ms) nT = setTimeout(() => n.classList.add('off'), ms);
}
export function deg() {
  state.tube.degauss();
  state.snd.degauss();
}
export function pow(v) {
  if (v === state.tube.on) return;
  state.tube.power(v);
  state.snd.power(v);
  $('bPow').setAttribute('aria-pressed', v);
  if (v) {
    if (P.autoDeg) state.autoD = 0.22;
    if (!state.comp.prog) {
      state.comp.boot(P.fast);
      state.comp.hold = P.fast ? 100 : P.warm * 650;
    }
  }
}
/* put a picture, a video or the camera on the tube */
export function show_(m) {
  state.comp.brk();
  state.comp.do(() => state.comp.start(m));
}
export function media(f) {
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
      state.snd.media(v);
      v.play().catch(() => {
        v.muted = true;
        v.play();
      });
      show_(
        new Media(v, f.name, () => {
          v.pause();
          v.removeAttribute('src');
          done();
        }),
      );
      note('Space pauses, left and right skip, up and down change the fit. Esc leaves.', 6000);
    };
    v.onerror = () => {
      done();
      note('This browser cannot play that video.', 4000);
    };
  }
}
export async function take_(f) {
  if (!f) return;
  wake();
  if (/^(image|video)\//.test(f.type)) return media(f);
  if (f.size > 400000) return note('Text files up to 400 KB fit on disk A.', 4000);
  const t = await f.text();
  if (/\u0000/.test(t)) return note('Only text, pictures and videos can be loaded.', 4000);
  const p = state.comp.disk.path(f.name.replace(/\s+/g, '_'));
  state.comp.disk.put(p, t);
  state.snd.disk(5);
  note(`${p} is on disk A.`, 5000);
}
