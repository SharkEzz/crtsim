import type { Stage } from '#/machine/types.ts';

/* ───────────────────────── A telephone call ─────────────────────────
   What the speaker of a modem lets out while it calls: tone, digits, ringing, then the two modems
   that learn the line from each other. Each stage is made on its own, so that the ringing can last
   as long as nobody answers. */
const DTMF = ['941 1336', '697 1209', '697 1336', '697 1477', '770 1209', '770 1336', '770 1477'];
DTMF.push('852 1209', '852 1336', '852 1477');
const TONE = 0.7,
  DIGIT = 0.09,
  GAP = 0.055;

/* how long a stage lasts, in seconds */
export function lasts(s: Stage, digits: string, bps: number): number {
  if (s === 'dial') return TONE + digits.length * (DIGIT + GAP) + 0.25;
  if (s === 'ring') return 1.5;
  if (s === 'busy') return 2;
  return bps > 9600 ? 4.2 : bps > 1200 ? 2.6 : 2;
}
/* fills o with one of them; r is the sample rate */
export function call(o: Float32Array, r: number, s: Stage, digits: string, bps: number): void {
  /* two tones at most, with soft ends so that they do not click */
  const tone = (
    from: number,
    sec: number,
    L: number[],
    a: number,
    wobble?: (t: number) => number,
  ) => {
    const i0 = Math.floor(from * r),
      n = Math.min(o.length - i0, Math.floor(sec * r)),
      ph = L.map(() => 0);
    for (let i = 0; i < n; i++) {
      const e = Math.min(1, i / (r * 0.004), (n - i) / (r * 0.004)) * a,
        k = wobble ? wobble(i / r) : 1;
      L.forEach((f, j) => {
        ph[j] += (2 * Math.PI * f * k) / r;
        o[i0 + i] += Math.sin(ph[j]) * e;
      });
    }
  };
  /* Data once it is scrambled: noise that fills the band of the telephone, here around a carrier
     whose phase jumps at every symbol. */
  const data = (from: number, sec: number, f: number, baud: number, a: number, steps: number) => {
    const i0 = Math.floor(from * r),
      n = Math.min(o.length - i0, Math.floor(sec * r)),
      len = r / baud;
    let ph = 0,
      was = 0,
      amp = 1,
      last = 1;
    for (let i = 0, next = 0; i < n; i++) {
      if (i >= next) {
        next += len;
        was = ph;
        last = amp;
        ph = (Math.floor(Math.random() * steps) / steps) * 2 * Math.PI;
        /* a fast line also plays on the level */
        amp = steps > 8 ? 0.45 + Math.random() * 0.75 : 1;
      }
      const w = (2 * Math.PI * f * i) / r,
        k = Math.min(1, (1 - (next - i) / len) * 2),
        e = Math.min(1, i / (r * 0.01), (n - i) / (r * 0.01)) * a;
      o[i0 + i] += (Math.sin(w + was) * last * (1 - k) + Math.sin(w + ph) * amp * k) * e;
    }
  };
  if (s === 'dial') {
    tone(0, TONE - 0.08, [350, 440], 0.22);
    [...digits].forEach((d, i) =>
      tone(TONE + i * (DIGIT + GAP), DIGIT, DTMF[+d].split(' ').map(Number), 0.3),
    );
  } else if (s === 'ring') tone(0.1, 0.9, [440, 480], 0.16);
  else if (s === 'busy') for (let k = 0; k < 2; k++) tone(k, 0.5, [480, 620], 0.2);
  else if (bps <= 1200) {
    /* the other end answers, then each keeps to its half of the band */
    tone(0.1, 0.8, [2225], 0.3);
    tone(0.95, 0.35, [1200, 2225], 0.2);
    data(1.25, 0.7, 1200, 600, 0.22, 4);
    data(1.35, 0.6, 2400, 600, 0.2, 4);
  } else if (bps <= 2400) {
    tone(0.1, 0.9, [2100], 0.3);
    tone(1.05, 0.3, [2250], 0.24);
    data(1.4, 1.1, 1200, 600, 0.22, 8);
    data(1.55, 0.95, 2400, 600, 0.2, 8);
  } else {
    /* answer tone, turned over now and then to silence the echo cancellers of the exchange */
    for (let k = 0; k < 2; k++) tone(0.05 + k * 0.4, 0.38, [2100], 0.28);
    /* what each can do, in small quick tones */
    tone(0.9, 0.3, [1080], 0.26, (t) => ((((t * 300) | 0) * 7) % 3 ? 1.09 : 0.91));
    tone(1.15, 0.25, [1750], 0.22, (t) => ((((t * 300) | 0) * 5) % 3 ? 1.06 : 0.94));
    /* the line is probed: the two low notes everybody remembers */
    for (const [t, f] of [
      [1.45, 1],
      [1.75, 0.82],
    ])
      for (const h of [150, 300, 450, 900, 1350, 2100]) tone(t, 0.26, [h * f], 0.09);
    data(2.08, 0.42, 1800, 1200, 0.2, 2);
    /* then full speed, louder and louder until the speaker is cut */
    data(2.5, 0.7, 1920, 2400, 0.24, 16);
    data(3.05, 1.1, 1800, 3200, 0.34, 64);
  }
}
