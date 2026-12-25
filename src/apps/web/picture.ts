import { ICC } from '#/desktop/gfx.ts';
import type { Surface } from '#/desktop/gfx.ts';
import { PAL } from '#/machine/video.ts';

/* ───────────────────────── Pictures, in sixteen colours ───────────────────────── */
const FLAT = PAL.flat();
/* the error of each dot goes to those that come after it */
export function dither(img: CanvasImageSource, w: number, h: number, ch: number): Surface {
  const a = document.createElement('canvas');
  a.width = w;
  a.height = h;
  const g = a.getContext('2d', { willReadFrequently: true })!;
  /* pages are white, and count on it behind their drawings */
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  const { data } = g.getImageData(0, 0, w, h),
    px = new Uint8Array(w * h * 4);
  let now = new Float32Array((w + 2) * 3),
    next = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    /* one row to the right, the next to the left: no slanted trails */
    const d = y & 1 ? -1 : 1;
    for (let n = 0, x = d > 0 ? 0 : w - 1; n < w; n++, x += d) {
      const o = (y * w + x) * 4,
        e = (x + 1) * 3,
        r = data[o] + now[e],
        v = data[o + 1] + now[e + 1],
        b = data[o + 2] + now[e + 2];
      let best = 1e9,
        k = 0;
      for (let i = 0; i < 48; i += 3) {
        const m =
          (r - FLAT[i]) ** 2 * 0.3 + (v - FLAT[i + 1]) ** 2 * 0.55 + (b - FLAT[i + 2]) ** 2 * 0.15;
        if (m < best) {
          best = m;
          k = i;
        }
      }
      [r, v, b].forEach((c, i) => {
        const q = FLAT[k + i],
          /* a colour out of reach must not pile up its error forever */
          t = Math.max(-160, Math.min(160, c - q)) / 16;
        px[o + i] = q;
        px[o + 3] = 255;
        now[e + d * 3 + i] += t * 7;
        next[e - d * 3 + i] += t * 3;
        next[e + i] += t * 5;
        next[e + d * 3 + i] += t;
      });
    }
    [now, next] = [next, now];
    next.fill(0);
  }
  return { px, W: w, H: h, ch };
}
/* the picture in these bytes; it fails when they are not one */
export async function decode(body: ArrayBuffer, type: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([body], { type })),
    img = new Image();
  img.src = url;
  try {
    await img.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  return img;
}
/* an icon, as ICONS draws them */
export function drawn(icon: string): HTMLCanvasElement {
  const a = document.createElement('canvas');
  a.width = 16;
  a.height = 12;
  /* kept out of the graphics card: read back from there, its first rows came out wrong */
  const g = a.getContext('2d', { willReadFrequently: true })!;
  g.fillRect(0, 0, 16, 12);
  icon.split(/[|\n]/).forEach((r, y) =>
    [...r].forEach((c, x) => {
      const k = ICC[c];
      if (!k) return;
      g.fillStyle = `rgb(${k.join()})`;
      g.fillRect(x, y, 1, 1);
    }),
  );
  return a;
}
