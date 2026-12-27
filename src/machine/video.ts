import type { Settings } from '#/config/settings.ts';
import type { Rgb } from './types.ts';

export const PAL: readonly Rgb[] = [
  [0, 0, 0],
  [0.1, 0.24, 0.95],
  [0.1, 0.82, 0.3],
  [0.15, 0.85, 0.9],
  [0.95, 0.22, 0.18],
  [0.86, 0.25, 0.85],
  [0.92, 0.62, 0.15],
  [0.74, 0.74, 0.74],
  [0.4, 0.4, 0.42],
  [0.45, 0.6, 1],
  [0.45, 1, 0.5],
  [0.5, 1, 1],
  [1, 0.5, 0.42],
  [1, 0.55, 1],
  [1, 0.95, 0.35],
  [1, 1, 1],
].map(([r, g, b]) => [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]);
/* what a modem can do, in bits per second; one of them is ahead of its time */
export const LINES = [1200, 2400, 56000];
/* columns, rows, character height */
export const MODES: Record<Settings['mode'], { c: number; r: number; ch: number }> = {
  cga80: { c: 80, r: 25, ch: 8 },
  cga40: { c: 40, r: 25, ch: 8 },
  hi80: { c: 80, r: 25, ch: 16 },
  tv40: { c: 40, r: 30, ch: 8 },
  vga: { c: 80, r: 30, ch: 16 },
};
