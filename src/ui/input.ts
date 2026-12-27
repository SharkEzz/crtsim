import type { Point } from '#/machine/types.ts';
import { onCase } from '#/scene/shapes.ts';
import type { Control } from '#/scene/shapes.ts';
import type { View } from '#/tube/tube.ts';
import { asleep, deg, knock, note, pow, press, release, take_, wake } from './actions.ts';
import { host } from './host.ts';
import { clean, save, set } from './settings.ts';
import { $, P, state } from './state.ts';
import { hit, hold, lims, pick, reached, st, togZ, whole, xy, zoom } from './view.ts';

/* a press on the page that is not for the running program */
interface Drag {
  /* where it began, on which control, the view and the value of the control then */
  q: Point;
  h: Control | null;
  v: View;
  p0: number;
  moved: boolean;
  /* it moves the magnet */
  mag: boolean;
  /* it turns the camera around the set: where the pointer was last, and the angles so far */
  turn: { q: Point; yaw: number; pitch: number } | null;
}
/* degrees for each pixel */
const TURN = 0.2;
/* straight on is easy to find again */
const notch = (a: number) => (Math.abs(a) < 2 ? 0 : Math.round(a * 10) / 10);
const closest = (e: Event, s: string) => e.target instanceof Element && !!e.target.closest(s);

/* input */
export function initInput(): void {
  const kb = $('kbd');
  let drag: Drag | null = null;
  st.addEventListener('contextmenu', (e) => {
    if (state.ptr) e.preventDefault();
  });
  st.addEventListener('pointerdown', (e) => {
    if (closest(e, '#bar')) return;
    wake();
    const m = pick(e),
      /* asks for the camera, whatever is under the pointer, unless a program has its own */
      aside = !state.ptr && (e.shiftKey || e.button === 1);
    {
      if (m.inside && !state.magOn && state.tube.on && !aside) {
        /* the mouse is only heard when it is that of the computer, not when it moves the view */
        if (state.ptr || state.comp.prog || state.comp.job) {
          clicked = e.button === 2 ? 2 : 1;
          state.snd.click(false, clicked === 2);
        }
        state.comp.mouse(m.u, m.v, e.button === 2 ? 2 : 1);
        if (state.ptr) {
          e.preventDefault();
          kb.focus({ preventScroll: true });
          st.setPointerCapture(e.pointerId);
          mdn = e.button === 2 ? 2 : 1;
          return;
        }
      }
    }
    if (e.pointerType === 'mouse') e.preventDefault();
    kb.focus({ preventScroll: true });
    if (e.button !== 0 && !(e.button === 1 && aside)) return;
    const q = xy(e),
      t = state.tube.toTube(...q),
      h = e.button === 0 ? hit(t) : null,
      b = h || aside || e.button !== 0 ? null : reached(q);
    if (b && b !== 'case') {
      st.setPointerCapture(e.pointerId);
      return press(b);
    }
    drag = {
      q,
      h,
      moved: false,
      v: { ...state.tv },
      p0: h === 'bright' || h === 'contrast' ? P[h] : 0,
      mag: state.magOn && !h,
      /* the glass belongs to the program that runs, the rest is always free */
      turn:
        !h &&
        !state.magOn &&
        (aside || (whole() && !(m.inside && (state.comp.prog || state.comp.job))))
          ? { q, yaw: P.camYaw, pitch: P.camPitch }
          : null,
    };
    st.setPointerCapture(e.pointerId);
    if (h === 'pow') pow(!state.tube.on);
    else if (h === 'deg') deg();
  });
  st.addEventListener('pointermove', (e) => {
    const m = pick(e);
    if ((m.inside && !drag?.turn) || mdn)
      state.comp.mouse(
        m.u,
        m.v,
        mdn ||
          (e.buttons & 1 && (!drag || (!drag.h && !drag.mag && !drag.turn && whole())) ? 1 : 0),
      );
    if (mdn || state.tube.finger) return;
    const q = xy(e),
      t = state.tube.toTube(...q);
    st.style.cursor =
      drag?.turn && drag.moved
        ? 'grabbing'
        : state.ptr && m.inside && !state.magOn
          ? 'none'
          : hit(t) || /^(power|turbo|reset)$/.test(reached(q) ?? '')
            ? 'pointer'
            : state.magOn
              ? 'crosshair'
              : !whole() || !m.inside
                ? 'grab'
                : 'text';
    if (state.magOn && Math.abs(t[0]) < 1.7 && Math.abs(t[1]) < 1.35) {
      state.tube.mag = [t[0], t[1], 0.34];
      const r = state.tube.res;
      r[0] += (t[0] - r[0]) * 0.12;
      r[1] += (t[1] - r[1]) * 0.12;
      r[2] = Math.min(0.2, r[2] + 0.004);
    } else state.tube.mag = [0, 0, 0];
    if (!drag) return;
    const dx = q[0] - drag.q[0],
      dy = q[1] - drag.q[1];
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    if (drag.turn) {
      const a = drag.turn;
      a.yaw = Number(clean('camYaw', a.yaw - (q[0] - a.q[0]) * TURN));
      a.pitch = Number(clean('camPitch', a.pitch + (q[1] - a.q[1]) * TURN));
      a.q = q;
      set('camYaw', notch(a.yaw), true);
      set('camPitch', notch(a.pitch), true);
    } else if (drag.h === 'bright' || drag.h === 'contrast')
      set(drag.h, drag.p0 + (dx - dy) * 0.006);
    else if (!drag.h && !drag.mag && !whole()) {
      state.tube.mode = 'free';
      const at = state.tube.toTube(...drag.q, { ...drag.v, s: state.tv.s }, P.camYaw, P.camPitch);
      hold(q, at);
      lims();
    }
  });
  let mdn = 0,
    /* the button that was heard going down */
    clicked = 0;
  const up = (e: PointerEvent) => {
    if (clicked) state.snd.click(true, clicked === 2);
    clicked = 0;
    if (state.tube.finger) release(e.type === 'pointerup' && reached(xy(e)) === state.tube.finger);
    if (mdn) {
      const m = pick(e);
      state.comp.mouse(m.u, m.v, 0);
      mdn = 0;
    } else state.comp.ms.b = 0;
    /* a click on the plastic, away from the controls and the glass, is a knock on the case */
    if (drag && !drag.moved && !drag.h && !drag.mag && e.type === 'pointerup') {
      const [x, y] = state.tube.toTube(...drag.q);
      if (onCase(P, x, y)) knock();
      /* the tower stands on its own feet: the picture does not shake */
      if (reached(drag.q)) state.snd.knock();
    }
    if (drag?.turn && drag.moved) save();
    drag = null;
  };
  st.addEventListener('pointerup', up);
  st.addEventListener('pointercancel', up);
  st.addEventListener('lostpointercapture', up);
  st.addEventListener('pointerleave', () => {
    state.tube.mag = [0, 0, 0];
  });
  st.addEventListener('dblclick', (e) => {
    if (state.ptr && pick(e).inside) return;
    if (closest(e, '#bar') || hit(state.tube.toTube(...xy(e)))) return;
    if ((reached(xy(e)) ?? 'case') === 'case') togZ();
  });
  /* between the monitor and the desk the wheel goes in one step, once it has turned enough */
  let pulled = 0,
    wheeled = 0;
  st.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const { prog } = state.comp;
      /* Ctrl, or the wheel beside the glass, still moves closer */
      if (prog?.wheel && state.tube.on && !e.ctrlKey && pick(e).inside)
        return prog.wheel((e.deltaY * [1, 25, 400][e.deltaMode]) / 33);
      const q = xy(e),
        k = Math.exp(
          Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 18 : 1))) *
            (e.ctrlKey ? 0.012 : 0.0032),
        ),
        /* what is under the pointer stays there */
        at = state.tube.toTube(...q, state.tv, P.camYaw, P.camPitch),
        { mode } = state.tube,
        out = e.deltaY > 0;
      if (mode === 'desk' || (mode === 'monitor' && out)) {
        if (e.timeStamp - wheeled > 400 || out !== pulled > 0) pulled = 0;
        wheeled = e.timeStamp;
        pulled += e.deltaY * [1, 33, 400][e.deltaMode] * (e.ctrlKey ? 8 : 1);
        if (Math.abs(pulled) < 90 || (mode === 'desk') === out || !+P.decor) return;
        pulled = 0;
        return zoom(out ? 'desk' : 'monitor');
      }
      state.tube.mode = 'free';
      state.tv.s *= k;
      const f = state.tube.fit('monitor');
      state.tv.s = Math.min(f.s, Math.max(1 / (105 * 46), state.tv.s));
      hold(q, at);
      lims();
    },
    { passive: false },
  );
  const held = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key),
    heldByCode = new Map<string, string>();
  const inPanel = (e: Event) => closest(e, '#panel,#bar'),
    big = (k: string) =>
      /^(Space|Enter|NumpadEnter|Backspace|ShiftLeft|ShiftRight|Tab|CapsLock)$/.test(k);
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        return togZ();
      }
      if (inPanel(e) || e.metaKey) return;
      if (
        e.key === 'Tab' &&
        !(document.activeElement === kb && !e.shiftKey && (state.comp.prog?.key || state.comp.line))
      )
        return;
      wake();
      if (document.activeElement !== kb) kb.focus({ preventScroll: true });
      if (!e.repeat) state.snd.key(e.code || 'KeyA', false, big(e.code));
      if (!state.comp.on && !e.repeat) asleep();
      const hk = held(e);
      state.comp.held.add(hk);
      if (e.code) heldByCode.set(e.code, hk);
      if (e.ctrlKey && e.altKey && e.key === 'Delete') {
        e.preventDefault();
        return state.comp.key('Reset');
      }
      const L = e.key.toLowerCase();
      if (
        e.ctrlKey &&
        !e.altKey &&
        /^[a-z]$/.test(L) &&
        /* the page gives what is pasted by itself */
        L !== 'v' &&
        state.comp.prog?.ctrl?.includes(L)
      ) {
        e.preventDefault();
        return state.comp.key('^' + L.toUpperCase());
      }
      if (e.ctrlKey && L === 'c') {
        e.preventDefault();
        return state.comp.key('Break');
      }
      if (e.ctrlKey && L === 's') {
        e.preventDefault();
        return state.comp.key('Save');
      }
      if (e.isComposing || e.key === 'Dead') return;
      if (
        [
          'Enter',
          'Backspace',
          'Delete',
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Home',
          'End',
          'Escape',
          'PageUp',
          'PageDown',
          'Tab',
        ].includes(e.key) ||
        (state.comp.prog?.fkeys && /^F([13-9]|10)$/.test(e.key))
      ) {
        e.preventDefault();
        state.comp.key(e.key);
      }
    },
    true,
  );
  addEventListener(
    'keyup',
    (e) => {
      const byCode = e.code ? heldByCode.get(e.code) : undefined;
      if (byCode !== undefined) {
        state.comp.held.delete(byCode);
        heldByCode.delete(e.code);
      }
      state.comp.held.delete(held(e));
      if (!inPanel(e) && !e.metaKey && e.key !== 'Tab' && e.key !== 'F2')
        state.snd.key(e.code || 'KeyA', true, big(e.code));
    },
    true,
  );
  /* a key let go elsewhere is never reported */
  addEventListener('blur', () => {
    state.comp.held.clear();
    heldByCode.clear();
  });
  /* a leading space lets touch keyboards report a delete */
  const arm = () => {
    kb.value = ' ';
    kb.setSelectionRange(1, 1);
  };
  kb.addEventListener('focus', arm);
  const take = () => {
    const v = kb.value;
    if (v === '') state.comp.key('Backspace');
    else state.comp.text(v[0] === ' ' ? v.slice(1) : v);
    arm();
  };
  kb.addEventListener('input', (e) => {
    if (!e.isComposing) take();
  });
  kb.addEventListener('compositionend', () =>
    setTimeout(() => {
      if (kb.value !== ' ') take();
    }, 0),
  );
  /* buttons; after a click the machine gets the keyboard back, but a finger would call up a
     keyboard on the screen, and someone who tabs to a button wants to stay there */
  $('bar').addEventListener('click', (e) => {
    if (e.detail && (e as PointerEvent).pointerType !== 'touch') kb.focus({ preventScroll: true });
  });
  $('bLd').onclick = () => {
    wake();
    host.pick('media');
  };
  $('file').onchange = () => {
    void take_($('file').files?.[0]);
    kb.focus({ preventScroll: true });
  };
  st.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    void take_(e.dataTransfer?.files[0]);
  });
  $('bPow').onclick = () => {
    wake();
    pow(!state.tube.on);
  };
  $('bDeg').onclick = () => {
    wake();
    deg();
  };
  $('bZoom').onclick = togZ;
  $('bMag').onclick = () => {
    state.magOn = !state.magOn;
    $('bMag').setAttribute('aria-pressed', String(state.magOn));
    if (!state.magOn) state.tube.mag = [0, 0, 0];
    note(
      state.magOn
        ? 'Move over the glass to pull the beam. The colour stain stays until you degauss.'
        : '',
      5000,
    );
  };
  $('bSnd').onclick = () => {
    if (!state.awake) return wake();
    state.snd.mute = !state.snd.mute;
    $('bSnd').setAttribute('aria-pressed', String(!state.snd.mute));
  };
  document.addEventListener('visibilitychange', () => {
    if (!state.snd.on) return;
    void (document.hidden ? state.snd.c.suspend() : state.snd.c.resume()).catch(() => {});
  });
}
