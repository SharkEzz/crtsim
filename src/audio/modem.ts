import type { Stage } from '#/machine/types.ts';

/* ───────────────────────── A telephone call ─────────────────────────
   What the speaker of a modem lets out while it calls: tone, digits, ringing, then the two modems
   that learn the line from each other. The stages, their tones and their speeds are those of the
   recommendations V.8bis, V.8, V.34 and V.90; only the longest are cut short. Each is made on its
   own, so that the ringing can last as long as nobody answers. */
const DTMF = ['941 1336', '697 1209', '697 1336', '697 1477', '770 1209', '770 1336', '770 1477'];
DTMF.push('852 1209', '852 1336', '852 1477');
const TONE = 0.7,
  DIGIT = 0.09,
  GAP = 0.055;

/* what is heard once somebody has picked up: all of it, or the few seconds that sum it up */
export const talk = (bps: number, full: boolean): Stage[] =>
  !full
    ? ['quick']
    : bps > 9600
      ? ['greet', 'answer', 'probe', 'echo', 'exchange', 'speed']
      : ['slow'];
/* how long a stage lasts, in seconds */
export function lasts(s: Stage, digits: string, bps: number): number {
  if (s === 'dial') return TONE + digits.length * (DIGIT + GAP) + 0.25;
  if (s === 'quick') return bps > 9600 ? 4.2 : bps > 1200 ? 2.6 : 2;
  return {
    ring: 1.5,
    busy: 2,
    greet: 2.6,
    answer: 3.3,
    probe: 2.9,
    echo: 2.7,
    exchange: 2.4,
    speed: 3.6,
    slow: 5.6,
  }[s];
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
      /* a comb of tones that all start together would be a clap */
      ph = L.map((_, j) => (L.length > 6 ? (Math.PI * j * j) / L.length : 0));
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
  /* bits, one tone for each of the two */
  const bits = (from: number, sec: number, f0: number, f1: number, baud: number, a: number) => {
    const n = Math.ceil(sec * baud),
      B = Array.from({ length: n + 1 }, () => Math.random() < 0.5);
    tone(from, sec, [f0], a, (t) => (B[Math.floor(t * baud)] ? f1 / f0 : 1));
  };
  /* a tone whose phase is turned over every so often, and whose level breathes */
  const flip = (from: number, sec: number, f: number, every: number, a: number, breath = 0) => {
    const i0 = Math.floor(from * r),
      n = Math.min(o.length - i0, Math.floor(sec * r));
    for (let i = 0; i < n; i++) {
      const t = i / r,
        e = Math.min(1, t / 0.004, (n - i) / (r * 0.004)) * a;
      o[i0 + i] +=
        Math.sin(2 * Math.PI * f * t) *
        (Math.floor(t / every) & 1 ? -1 : 1) *
        (1 + breath * Math.sin(2 * Math.PI * 15 * t)) *
        e;
    }
  };
  if (s === 'greet') {
    /* V.8bis: two tones and a short one say "can you do better?", a higher pair answers, then each lists what it knows at 300 bits per second */
    tone(0.15, 0.4, [1375, 2002], 0.15);
    tone(0.55, 0.1, [400], 0.26);
    tone(0.85, 0.4, [1529, 2225], 0.19);
    tone(1.25, 0.1, [1900], 0.3);
    bits(1.45, 0.5, 1180, 980, 300, 0.28);
    bits(2.05, 0.45, 1850, 1650, 300, 0.18);
  } else if (s === 'answer') {
    /* V.8: the answer tone, turned over every 450 ms to silence the echo suppressors of the
       network; the caller talks over it, the other end repeats what they share */
    flip(0.1, 1.95, 2100, 0.45, 0.24, 0.2);
    bits(1.05, 1.35, 1180, 980, 300, 0.26);
    bits(2.1, 0.9, 1850, 1650, 300, 0.18);
    bits(2.85, 0.35, 1180, 980, 300, 0.26);
  } else if (s === 'probe') {
    /* V.34, phase 2: each says what it is, times the echo with a tone turned over once, then sends
       a comb of tones to hear what the line does to them: the two famous bongs */
    data(0.05, 0.22, 1200, 600, 0.24, 2);
    data(0.09, 0.22, 2400, 600, 0.16, 2);
    tone(0.09, 0.2, [1800], 0.08);
    flip(0.33, 0.5, 1200, 0.25, 0.22);
    flip(0.4, 0.5, 2400, 0.3, 0.15);
    const comb = Array.from({ length: 25 }, (_, i) => 150 * (i + 1)).filter(
      (f) => ![900, 1200, 1800, 2400].includes(f),
    );
    for (const [t, a] of [
      [0.95, 0.045],
      [1.85, 0.032],
    ]) {
      tone(t, 0.16, comb, a * 1.6);
      tone(t + 0.16, 0.5, comb, a * 0.8);
    }
    flip(1.62, 0.2, 2400, 0.1, 0.15);
    data(2.58, 0.26, 1200, 600, 0.24, 2);
    data(2.6, 0.24, 2400, 600, 0.16, 2);
  } else if (s === 'echo') {
    /* phase 3: two pure tones, a few chirps, then noise alone on the line, each in turn, for the
       echo cancellers and the equalisers to settle on */
    tone(0.05, 0.12, [320, 1920, 3520], 0.12);
    tone(0.17, 0.05, [320, 1920, 3520], 0.12, () => 1.02);
    data(0.22, 0.1, 1920, 800, 0.24, 6);
    data(0.32, 0.95, 1920, 3200, 0.25, 4);
    tone(1.36, 0.12, [220, 1820, 3420], 0.09);
    data(1.52, 0.1, 1820, 800, 0.18, 6);
    data(1.62, 1.0, 1820, 3200, 0.19, 16);
  } else if (s === 'exchange') {
    /* V.90: the far end is digital. It sends every level the exchange knows, in short patterns
       that buzz, to learn what becomes of each */
    const len = r / 8000;
    for (let k = 0; k < 12; k++) {
      const i0 = Math.floor((0.05 + k * 0.17) * r),
        n = Math.floor(0.165 * r),
        P = Array.from({ length: 36 + (k % 3) * 12 }, () => (Math.random() < 0.5 ? -1 : 1)),
        a = 0.08 + 0.02 * ((k * 5) % 9);
      let low = 0;
      for (let i = 0; i < n && i0 + i < o.length; i++) {
        low += (P[Math.floor(i / len) % P.length] * a - low) * Math.min(1, 5.2 / len);
        o[i0 + i] += low;
      }
    }
    data(2.1, 0.28, 1920, 3200, 0.22, 4);
  } else if (s === 'speed') {
    /* phase 4: both at once, over the whole band, until the speaker is cut */
    data(0.03, 1.1, 1920, 3200, 0.17, 4);
    data(0.45, 3.1, 1820, 3200, 0.17, 64);
    data(1.2, 2.35, 1920, 3429, 0.2, 64);
  } else if (s === 'slow') {
    /* V.22: a long answer tone, a carrier, then each keeps to its half of the band */
    tone(0.2, 2.6, [bps > 1200 ? 2100 : 2225], 0.28);
    tone(2.9, 0.75, [2250, 1800], 0.13);
    data(3.4, 2.1, 1200, 600, 0.22, bps > 1200 ? 8 : 4);
    if (bps > 1200) flip(3.75, 0.1, 2400, 1 / 1200, 0.2);
    data(3.9, 1.65, 2400, 600, 0.19, bps > 1200 ? 8 : 4);
  } else if (s === 'dial') {
    tone(0, TONE - 0.08, [350, 440], 0.22);
    [...digits].forEach((d, i) => {
      if (d >= '0' && d <= '9')
        tone(TONE + i * (DIGIT + GAP), DIGIT, DTMF[+d].split(' ').map(Number), 0.3);
    });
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
