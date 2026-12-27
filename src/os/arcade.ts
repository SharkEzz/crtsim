import type { PixelOs } from './os.ts';

/* ───────────────────────── What arcade games share ───────────────────────── */
/* the best scores, kept in this browser */
export const HS = {
  get(k: string): number {
    try {
      const n = Number(localStorage.getItem('crt.hi.' + k));
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (e) {
      return 0;
    }
  },
  set(k: string, v: number): void {
    try {
      if (Number.isFinite(v) && v > HS.get(k)) localStorage.setItem('crt.hi.' + k, String(v));
    } catch {}
  },
};
/* letters that steer, on QWERTY and AZERTY */
export const LETTERS: Record<string, string | undefined> = {
  w: 'ArrowUp',
  s: 'ArrowDown',
  a: 'ArrowLeft',
  d: 'ArrowRight',
  z: 'ArrowUp',
  q: 'ArrowLeft',
  ' ': 'Fire',
};
export const steer = (k: string) => {
  const l = k.toLowerCase();
  return Object.hasOwn(LETTERS, l) ? LETTERS[l]! : k;
};
/* The box a game begins and ends with, over what paint() draws. False when the person leaves. */
export async function ready(
  os: PixelOs,
  heading: string,
  info: string,
  paint: () => void,
): Promise<boolean> {
  const g = os.grid;
  /* what was pressed before the box was there is not for it */
  os.keys();
  os.clicked();
  while (await os.frame()) {
    paint();
    g.rect(70, 72, 180, 56, 0);
    g.rect(70, 72, 180, 1, 15);
    g.rect(70, 127, 180, 1, 15);
    g.text(160, 80, heading, 14, 2, 1);
    g.text(160, 102, info, 7, 1, 1);
    if (os.time % 1 < 0.7) g.text(160, 114, 'ENTER OR CLICK', 11, 1, 1);
    const K = os.keys();
    if (K.includes('Escape')) return false;
    if (os.clicked() || K.includes('Enter') || K.includes(' ')) {
      os.tone(660, 0.08);
      return true;
    }
  }
  return false;
}
