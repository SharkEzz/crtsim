import type { Voice } from '#/machine/types.ts';
import type { Sound } from './sound.ts';

/* ───────────────────────── Music ───────────────────────── */
interface Note {
  /* channel A to D, start and length in seconds, voice, frequency, volume, MIDI key */
  c: string;
  t: number;
  d: number;
  w: Voice;
  f: number;
  v: number;
  k: number;
}
interface Tune {
  ev: Note[];
  end: number;
  lens: Record<string, number>;
}
interface Playing extends Tune {
  title: string;
  loop: boolean;
  /* next note, and when the tune started on the audio clock */
  i: number;
  t0: number | null;
}
const N: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 },
  /* frequency, length and level of the kick, snare and hi-hat */
  DRUMS: Record<string, [f: number, d: number, v: number]> = {
    k: [190, 0.13, 1.1],
    s: [1700, 0.15, 0.8],
    h: [7000, 0.05, 0.45],
  };
function mml(src: string): Tune {
  const ch: Record<string, string> = {};
  if (/^\s*[A-D]:/m.test(src)) {
    for (const l of src.split('\n')) {
      const m = l.match(/^\s*([A-D]):(.*)$/);
      if (m) ch[m[1]] = (ch[m[1]] || '') + ' ' + m[2];
    }
  } else ch.A = src;
  const out: Note[] = [];
  let tempo = 120,
    end = 0;
  const lens: Record<string, number> = {};
  for (const C in ch) {
    let s = ch[C].toLowerCase().replace(/\s|\|/g, '');
    for (let g = 0; g < 9 && s.includes('['); g++) {
      s = s.replace(/\[([^\[\]]*)\](\d*)/g, (_, b: string, n: string) =>
        b.repeat(Math.min(64, +n || 2)),
      );
      if (s.length > 65536) throw Error('Tune too long');
    }
    let o = 4,
      L = 8,
      v = 10,
      w: Voice = C === 'D' ? 'noise' : 'p25',
      t = 0;
    const R =
      /t(\d+)|l(\d+)|o(\d)|v(\d+)|@(\d+|tri|n)|([<>])|([a-g])([+#-]?)(\d*)(\.?)|([rksh])(\d*)(\.?)|(.)/g;
    let m: RegExpExecArray | null;
    while ((m = R.exec(s))) {
      const dur = (n: string, d: string) =>
        (240 / tempo / Math.min(128, Math.max(1, +n || L))) * (d ? 1.5 : 1);
      if (m[1]) tempo = Math.max(30, Math.min(400, +m[1]));
      else if (m[2]) L = Math.min(128, Math.max(1, +m[2]));
      else if (m[3]) o = Math.min(8, Math.max(0, +m[3]));
      else if (m[4]) v = Math.min(15, +m[4]);
      else if (m[5])
        w =
          m[5] === 'tri'
            ? 'tri'
            : m[5] === 'n'
              ? 'noise'
              : m[5] === '12' || m[5] === '50'
                ? `p${m[5]}`
                : 'p25';
      else if (m[6]) o = Math.min(8, Math.max(0, o + (m[6] === '>' ? 1 : -1)));
      else if (m[7]) {
        const d = dur(m[9], m[10]),
          k = (o + 1) * 12 + N[m[7]] + (m[8] ? (m[8] === '-' ? -1 : 1) : 0);
        out.push({ c: C, t, d: d * 0.94, w, f: 440 * Math.pow(2, (k - 69) / 12), v: v / 15, k });
        t += d;
      } else if (m[11]) {
        const d = dur(m[12], m[13]);
        if (m[11] !== 'r') {
          const D = DRUMS[m[11]];
          out.push({ c: C, t, d: D[1], w: 'noise', f: D[0], v: (v / 15) * D[2], k: 0 });
          if (m[11] === 'k') out.push({ c: C, t, d: 0.09, w: 'tri', f: 62, v: v / 15, k: 0 });
        }
        t += d;
      } else throw Error(`Bad note "${m[14]}"`);
      if (out.length > 20000) throw Error('Tune too long');
    }
    lens[C] = t;
    end = Math.max(end, t);
  }
  if (!out.length) throw Error('No notes');
  out.sort((a, b) => a.t - b.t);
  return { ev: out, end, lens };
}
export class Player {
  s: Sound;
  on: Playing | null = null;
  /* level meter of each channel */
  lv: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
  constructor(s: Sound) {
    this.s = s;
  }
  play(src: string | null, loop = false): void {
    this.stop();
    if (src === null) return;
    const m = mml(src);
    this.on = {
      ...m,
      loop,
      i: 0,
      t0: null,
      title: src.match(/^;\s*([^.\n]+)/)?.[1] || 'Untitled',
    };
  }
  stop(): void {
    this.on = null;
    this.s.hush();
  }
  tick(dt: number): void {
    for (const k in this.lv) this.lv[k] *= Math.exp(-dt * 7);
    const o = this.on,
      s = this.s;
    if (!o || !s.on || s.c.state !== 'running') return;
    const now = s.c.currentTime;
    if (o.t0 === null) {
      o.t0 = now + 0.06;
      o.i = 0;
    } else if (now - o.t0 > o.end + 1) {
      if (!o.loop) {
        this.on = null;
        return;
      }
      o.t0 = now + 0.06;
      o.i = 0;
    }
    const span = Math.max(0.05, o.end);
    while (true) {
      if (o.i >= o.ev.length) {
        if (o.t0 + span > now + 0.2) break;
        if (!o.loop) {
          if (now > o.t0 + span) this.on = null;
          break;
        }
        o.t0 += span;
        o.i = 0;
      }
      const e = o.ev[o.i];
      if (o.t0 + e.t > now + 0.2) break;
      s.note(e.w, e.f, o.t0 + e.t, e.d, e.v);
      this.lv[e.c] = Math.max(this.lv[e.c], e.v);
      o.i++;
    }
  }
}
