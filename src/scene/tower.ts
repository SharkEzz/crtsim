import type { Settings } from '#/config/settings.ts';
import { caseOf } from './shapes.ts';
import type { Shape } from './shapes.ts';
import TOWER from './tower.json' with { type: 'json' };

/* The computer itself, beside the monitor. tower.json holds what its model (blender/decor.py),
   its print, its lights and the mouse must agree on: from the middle of its foot, with its front
   at z = 0. */
export type Button = keyof typeof TOWER.buttons;
/* what shows on its front, and does not change from one picture to the next: whether it is on,
   at full speed, and the button that is held down */
export interface Front {
  on: boolean;
  turbo: boolean;
  held: Button | null;
}

/* What stands to one side of the case is placed for the monitor, 1.66 to each side of its middle,
   and follows the edge of another one. */
export const beside = (x: number, { box }: Shape): number =>
  x < -1.5 ? x + box[0] - box[2] + 1.66 : x > 1.5 ? x + box[0] + box[2] - 1.66 : x + box[0];

/* The case and what goes with it, for the widest view: the tower on one side, the modem on the
   other. Null in an empty room. */
export function around(P: Settings): { x: [number, number]; top: number } | null {
  if (!+P.decor) return null;
  const now = caseOf(P),
    { box, floor, above = 0 } = now;
  return {
    x: [beside(TOWER.place.x, now) - TOWER.size[0] - 0.15, beside(3.1, now)],
    top: Math.max(box[1] + box[3] + above, floor + TOWER.size[1]),
  };
}

/* What a ray meets on the front of the tower: one of its buttons, with a little room around it,
   the rest of it, or nothing. */
export function towerAt(P: Settings, from: number[], ray: number[]): Button | 'case' | null {
  if (!+P.decor) return null;
  const now = caseOf(P),
    { place, size, buttons } = TOWER,
    a = (place.turn * Math.PI) / 180,
    [c, s] = [Math.cos(a), Math.sin(a)],
    /* as the tower sees it, from the middle of its foot */
    turned = (x: number, y: number, z: number) => [c * x - s * z, y, s * x + c * z],
    o = turned(from[0] - beside(place.x, now), from[1] - now.floor, from[2] - place.z),
    d = turned(ray[0], ray[1], ray[2]);
  if (d[2] > -1e-3) return null;
  const t = -o[2] / d[2],
    x = o[0] + d[0] * t,
    y = o[1] + d[1] * t;
  if (t < 0 || Math.abs(x) > size[0] || y < 0 || y > size[1]) return null;
  /* reject hits behind the monitor case */
  const [cx, cy, bw, bh] = now.box,
    lo = [cx - bw, cy - bh, -now.depth],
    hi = [cx + bw, cy + bh, 0];
  let tn = -Infinity,
    tf = Infinity;
  for (let i = 0; i < 3; i++) {
    const di = Math.abs(ray[i]) < 1e-8 ? 1e-8 : ray[i],
      a = (lo[i] - from[i]) / di,
      b = (hi[i] - from[i]) / di;
    tn = Math.max(tn, Math.min(a, b));
    tf = Math.min(tf, Math.max(a, b));
  }
  if (tf > Math.max(tn, 0) && Math.max(tn, 0) < t) return null;
  for (const k of Object.keys(buttons) as Button[]) {
    const [bx, by, w, h] = buttons[k];
    if (Math.abs(x - bx) < w + 0.02 && Math.abs(y - by) < h + 0.025) return k;
  }
  return 'case';
}
