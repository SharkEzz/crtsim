import type { Point } from '#/machine/types.ts';
import { caseOf, controlAt } from '#/scene/shapes.ts';
import { towerAt } from '#/scene/tower.ts';
import type { Tube } from '#/tube/tube.ts';
import { $, P, calm, state } from './state.ts';

/* view */
export const st = $('stage');
export function fit(): void {
  const r = $('stage').getBoundingClientRect();
  state.tube.resize(
    Math.max(50, r.width),
    Math.max(50, r.height),
    Math.min(devicePixelRatio || 1, 3),
  );
  if (state.tube.mode !== 'free') {
    state.tv = state.tube.fit();
    state.tube.view = { ...state.tv };
  } else lims();
  if (calm) turned();
}
/* puts the camera where the settings say, at once */
export function turned(): void {
  state.tube.yaw = P.camYaw;
  state.tube.pitch = P.camPitch;
}
/* the settings of the camera or the room have changed: the framing follows, unless the view was
   placed by hand */
export function aim(): void {
  if (state.tube.mode === 'desk' && !+P.decor) state.tube.mode = 'monitor';
  if (state.tube.mode !== 'free') state.tv = state.tube.fit();
  if (!calm) return;
  state.tube.view = { ...state.tv };
  turned();
}
/* moves the view so that the point p of the tube is under the point q of the page */
export function hold(q: Point, p: Point): void {
  for (let i = 0; i < 4; i++) {
    const [x, y] = state.tube.toTube(...q, state.tv, P.camYaw, P.camPitch);
    if (!Number.isFinite(x) || !Number.isFinite(y)) break;
    state.tv.x += p[0] - x;
    state.tv.y += p[1] - y;
  }
}
export function zoom(m: Tube['mode']): void {
  state.tube.mode = m;
  state.tv = state.tube.fit(m);
  if (calm) state.tube.view = { ...state.tv };
  label();
}
/* the monitor or more is in the frame: a drag turns the camera instead of moving the view */
export const whole = (): boolean => state.tube.mode === 'monitor' || state.tube.mode === 'desk';
const label = () => {
  $('bZoom').textContent = whole() ? 'Zoom in' : 'Zoom out';
};
/* Closer and closer, then all the way back: the desk, the monitor, the glass. An empty room has
   no more to show than the monitor. */
export function togZ(): void {
  const { mode } = state.tube;
  zoom(mode === 'desk' ? 'monitor' : mode === 'monitor' ? 'glass' : +P.decor ? 'desk' : 'monitor');
}
export const lims = () => {
  const f = state.tube.fit('monitor');
  state.tv.s = Math.min(f.s, Math.max(1 / (105 * 46), state.tv.s));
  if (state.tv.s >= f.s * 0.999) {
    state.tube.mode = 'monitor';
    state.tv = f;
  }
  const [cx, cy, w, h] = caseOf(P).box;
  state.tv.x = Math.max(cx - w - 0.04, Math.min(cx + w + 0.04, state.tv.x));
  state.tv.y = Math.max(cy - h - 0.26, Math.min(cy + h + 0.1, state.tv.y));
  label();
};
export const xy = (e: MouseEvent): Point => {
  const r = st.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
/* the control on the case at this point */
export const hit = ([x, y]: Point) => controlAt(P, x, y);
/* the same for the front of the computer, beside it */
export const reached = (q: Point) => {
  const { at, d } = state.tube.ray(...q);
  return towerAt(P, at, d);
};
/* pointer -> faceplate -> deflection -> picture, the same path the shader takes */
export function pick(e: MouseEvent): { u: number; v: number; inside: boolean } {
  const [X, Y] = state.tube.toTube(...xy(e)),
    cx = P.curveX,
    cy = P.curveY,
    sf = (x: number, y: number): Point => {
      const z = 0.5 * (cx * x * x * 0.56 + cy * y * y),
        a = x * (1 + z * 0.3),
        b = y * (1 + z * 0.3);
      return [
        a * (1 + 0.16 * (cx * cx * a * a * 0.56 + cy * b * b * 0.5)),
        b * (1 + 0.16 * (cy * cy * b * b + cx * a * a * 0.5)),
      ];
    },
    A = 1.33333,
    r = sf(X, Y);
  let x = (r[0] * A) / sf(A, 0)[0],
    y = r[1] / sf(0, 1)[1];
  const inside = Math.abs(x) < A && Math.abs(y) < 1;
  x -= P.hpos;
  y -= P.vpos;
  const a = (P.rot * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  [x, y] = [c * x + s * y, -s * x + c * y];
  x *= 1 + P.trap * y * 0.5 + P.pin * 0.18 * (y * y - 0.5);
  y *= 1 + P.pin * 0.14 * (x * x * 0.56 - 0.5);
  x += P.linH * 0.16 * (x * x * 0.56 - 0.5) + P.skew * 0.18 * y;
  y += P.linV * 0.2 * (y * y - 0.5) + P.bow * 0.13 * (x * x * 0.56 - 0.5);
  const u = (x / (A * P.hsize)) * 0.5 + 0.5,
    v = 0.5 - (y / P.vsize) * 0.5;
  return { u: Math.max(0, Math.min(0.999, u)), v: Math.max(0, Math.min(0.999, v)), inside };
}
