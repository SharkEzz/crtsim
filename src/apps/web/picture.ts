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
  a.width = a.height = 0;
  let now = new Float32Array((w + 2) * 3),
    next = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    /* one row to the right, the next to the left: no slanted trails */
    const d = y & 1 ? -1 : 1,
      step = d * 3;
    for (let n = 0, x = d > 0 ? 0 : w - 1; n < w; n++, x += d) {
      const o = (y * w + x) * 4,
        e = (x + 1) * 3,
        r = data[o] + now[e],
        v = data[o + 1] + now[e + 1],
        b = data[o + 2] + now[e + 2];
      let best = 1e9,
        k = 0;
      for (let i = 0; i < 48; i += 3) {
        const dr = r - FLAT[i],
          dv = v - FLAT[i + 1],
          db = b - FLAT[i + 2],
          m = dr * dr * 0.3 + dv * dv * 0.55 + db * db * 0.15;
        if (m < best) {
          best = m;
          k = i;
        }
      }
      const q0 = FLAT[k],
        q1 = FLAT[k + 1],
        q2 = FLAT[k + 2],
        t0 = Math.max(-160, Math.min(160, r - q0)) / 16,
        t1 = Math.max(-160, Math.min(160, v - q1)) / 16,
        t2 = Math.max(-160, Math.min(160, b - q2)) / 16,
        ep = e + step,
        em = e - step;
      px[o] = q0;
      px[o + 1] = q1;
      px[o + 2] = q2;
      px[o + 3] = 255;
      now[ep] += t0 * 7;
      now[ep + 1] += t1 * 7;
      now[ep + 2] += t2 * 7;
      next[em] += t0 * 3;
      next[em + 1] += t1 * 3;
      next[em + 2] += t2 * 3;
      next[e] += t0 * 5;
      next[e + 1] += t1 * 5;
      next[e + 2] += t2 * 5;
      next[ep] += t0;
      next[ep + 1] += t1;
      next[ep + 2] += t2;
    }
    [now, next] = [next, now];
    next.fill(0);
  }
  return { px, W: w, H: h, ch };
}
const RASTER = /^image\/(png|jpe?g|gif|webp|bmp|avif|x-icon|vnd\.microsoft\.icon)$/i;
/* the picture in these bytes; it fails when they are not one */
export async function decode(body: ArrayBuffer, type: string): Promise<HTMLImageElement> {
  if (type && !RASTER.test(type)) throw Error('not a raster picture');
  const url = URL.createObjectURL(new Blob([body], { type })),
    img = new Image();
  img.src = url;
  try {
    await img.decode();
    if (img.naturalWidth * img.naturalHeight > 16_777_216) throw Error('picture too large');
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
  icon
    .split(/[|\n]/)
    .slice(0, 12)
    .forEach((r, y) =>
      [...r].slice(0, 16).forEach((c, x) => {
        const k = ICC[c];
        if (!k) return;
        g.fillStyle = `rgb(${k.join()})`;
        g.fillRect(x, y, 1, 1);
      }),
    );
  return a;
}
