import type { Settings } from '#/config/settings.ts';
import SHAPES from './shapes.json' with { type: 'json' };

/* The three cases. shapes.json holds what the models (blender/boitiers.py), the drawing, the
   mouse and the framing must agree on, in tube units, with the front of the case at z = 0. */
export type Control = 'pow' | 'deg' | 'bright' | 'contrast';
type Label = [text: string, x: number, y: number, size: number, align: 'left' | 'center'];
export interface Shape {
  /* middle, half width and half height of the front */
  box: [cx: number, cy: number, w: number, h: number];
  /* from the front to the back, without what sticks out behind */
  depth: number;
  /* what stands on top and has to be in the frame: a handle */
  above?: number;
  /* height of the desk */
  floor: number;
  /* the opening for the tube: half width, half height, radius of the corners */
  outline: [w: number, h: number, r: number];
  /* a round one has a radius, the others a half width and a half height */
  controls: { [K in Control]?: number[] };
  led: number[];
  /* the part of the front that carries print, and what it says */
  plate: [x0: number, y0: number, x1: number, y1: number];
  labels: Label[];
}
export type ShapeName = Settings['shape'];
export const CASES = SHAPES as unknown as Record<ShapeName, Shape>;
/* the flat drawing only knows the monitor */
export const caseOf = (P: Settings): Shape => CASES[P.view3d ? P.shape : 'monitor'];

/* the control at this point of the front, with a little room around it */
export function controlAt(P: Settings, x: number, y: number): Control | null {
  const { controls } = caseOf(P);
  for (const k of Object.keys(controls) as Control[]) {
    const [cx, cy, w, h] = controls[k]!;
    if (
      h === undefined
        ? Math.hypot(x - cx, y - cy) < w * 1.25 + 0.018
        : Math.abs(x - cx) < w + 0.015 && Math.abs(y - cy) < h + 0.02
    )
      return k;
  }
  return null;
}
/* on the front of the case, but not on the glass or the bezel around it */
export function onCase(P: Settings, x: number, y: number): boolean {
  const { box, outline } = caseOf(P);
  return (
    Math.abs(x - box[0]) < box[2] &&
    Math.abs(y - box[1]) < box[3] &&
    !(Math.abs(x) < outline[0] && Math.abs(y) < outline[1])
  );
}
