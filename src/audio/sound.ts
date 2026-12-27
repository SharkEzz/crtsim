import type { Settings } from '#/config/settings.ts';
import { PIECE } from '#/machine/disk.ts';
import type { Stage, Voice } from '#/machine/types.ts';
import { call, lasts } from './modem.ts';
import type { TubeState } from '#/tube/tube.ts';

/* ───────────────────────── Sound ─────────────────────────
   Everything is synthesised. Impacts are modal: a bank of damped partials plus shaped noise.
   Continuous parts are tied to the tube: line rate -> whine, field rate -> deflection buzz,
   the rows of the picture -> picture buzz, snow -> hiss, arcs -> snaps. */
const rnd = ((s: number) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
})(1984);
type Mode = [freq: number, level: number, decay: number, start?: number];
/* damped partials; t0 and the decays in seconds */
function modes(o: Float32Array, sr: number, L: Mode[], t0 = 0, det = 0): void {
  for (const [f, a, d, s = 0] of L) {
    const w = (2 * Math.PI * f * (1 + det * (rnd() - 0.5))) / sr,
      i0 = Math.floor((t0 + s) * sr),
      k = Math.exp(-1 / (d * sr)),
      ph = rnd() * 0.6;
    let e = a;
    for (let i = i0; i < o.length && e > 1e-5; i++) {
      const n = i - i0;
      o[i] += Math.sin(w * n + ph) * e * Math.min(1, n / (sr * 0.00025));
      e *= k;
    }
  }
}
/* noise burst through a two-pole bandpass */
function burst(
  o: Float32Array,
  sr: number,
  t0: number,
  f: number,
  q: number,
  a: number,
  d: number,
  rise = 0.0002,
): void {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr,
    al = Math.sin(w) / (2 * q),
    b0 = al / (1 + al),
    a1 = (-2 * Math.cos(w)) / (1 + al),
    a2 = (1 - al) / (1 + al);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  const i0 = Math.floor(t0 * sr),
    n = Math.min(o.length - i0, Math.floor(sr * (d * 7 + rise)));
  const g = a * Math.sqrt(q) * 1.6;
  for (let i = 0; i < n; i++) {
    const t = i / sr,
      e = Math.min(1, t / rise) * Math.exp(-t / d),
      x = (rnd() * 2 - 1) * e;
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    o[i0 + i] += y * g;
  }
}
type Switch = (o: Float32Array, sr: number, big: boolean, up: boolean) => void;
const SW: Record<Settings['keys'], Switch> = {
  /* buckling spring: catch, spring ring, hammer on membrane, steel plate */
  spring: (o, sr, big, up) => {
    const g = up ? 0.5 : 1;
    burst(o, sr, 0, 5200, 1.4, 0.3 * g, 0.0011);
    if (!up) burst(o, sr, 0.0065, 3400, 1.1, 0.75, 0.0019);
    else burst(o, sr, 0.004, 4300, 1.2, 0.42, 0.0016);
    modes(
      o,
      sr,
      [
        [big ? 118 : 172, 0.34 * g, 0.016],
        [big ? 236 : 338, 0.22 * g, 0.011],
        [910, 0.1 * g, 0.008],
        [1730, 0.08 * g, 0.006],
      ],
      up ? 0.003 : 0.0072,
      0.1,
    );
    modes(
      o,
      sr,
      [
        [2870, 0.017, 0.05],
        [3790, 0.019, 0.06],
        [5130, 0.012, 0.042],
        [7240, 0.006, 0.03],
      ],
      0.001,
      0.06,
    );
  },
  clicky: (o, sr, big, up) => {
    const g = up ? 0.45 : 1;
    burst(o, sr, 0, 6400, 2.2, 0.55 * g, 0.0009);
    if (!up) burst(o, sr, 0.011, 2600, 1, 0.62, 0.0024);
    modes(
      o,
      sr,
      [
        [big ? 160 : 228, 0.24 * g, 0.012],
        [big ? 390 : 512, 0.15 * g, 0.008],
        [1460, 0.07 * g, 0.006],
      ],
      up ? 0.002 : 0.0112,
      0.12,
    );
    modes(
      o,
      sr,
      [
        [6100, 0.05 * g, 0.006],
        [8300, 0.03 * g, 0.005],
      ],
      0,
      0.05,
    );
  },
  tactile: (o, sr, big, up) => {
    const g = up ? 0.5 : 1;
    burst(o, sr, 0, 2300, 1, 0.34 * g, 0.002);
    burst(o, sr, up ? 0.002 : 0.009, 1250, 0.9, 0.8 * g, 0.0034);
    modes(
      o,
      sr,
      [
        [big ? 84 : 112, 0.52 * g, 0.024],
        [big ? 181 : 236, 0.34 * g, 0.017],
        [570, 0.16 * g, 0.012],
        [1120, 0.07 * g, 0.008],
      ],
      up ? 0.002 : 0.0092,
      0.1,
    );
  },
  dome: (o, sr, big, up) => {
    const g = up ? 0.38 : 1;
    burst(o, sr, 0, 900, 0.7, 0.34 * g, 0.006, 0.0012);
    burst(o, sr, 0.007, 1700, 0.8, 0.24 * g, 0.003);
    modes(
      o,
      sr,
      [
        [big ? 105 : 138, 0.36 * g, 0.014],
        [big ? 230 : 305, 0.18 * g, 0.01],
      ],
      0.006,
      0.12,
    );
  },
};
type Fill = (o: Float32Array, sr: number, channel: number) => void;
/* a harmonic: its sine part, or its sine and cosine parts */
type Harmonic = number | [sin: number, cos: number];
export class Sound {
  /* the current settings */
  P: () => Settings;
  /* everything below exists once start() has run, which `on` tells */
  on = false;
  mute = false;
  c!: AudioContext;
  st: TubeState | null = null;

  /* recorded once: keys (down, up, big down, big up), then the rest */
  keyB: Partial<Record<'d' | 'u' | 'D' | 'U', AudioBuffer[]>> = {};
  noise!: AudioBuffer;
  bRel!: AudioBuffer;
  bSwi!: AudioBuffer;
  bThu!: AudioBuffer;
  bSta!: AudioBuffer;
  bArc!: AudioBuffer[];
  bDeg!: AudioBuffer;
  bStp!: AudioBuffer;
  bSpn!: AudioBuffer;
  /* the arm of the hard disk: short moves first, then longer ones */
  bArm!: AudioBuffer[];
  /* when it will be done with what it was asked, in context time */
  arm = 0;
  /* a button of the mouse, pressed and let go */
  bMse!: { d: AudioBuffer; u: AudioBuffer };
  /* the switch type and the mains frequency they were made for */
  kt: Settings['keys'] | undefined;
  mf = 0;

  /* output chain */
  lim!: DynamicsCompressorNode;
  tilt!: BiquadFilterNode;
  tilt2!: BiquadFilterNode;
  master!: GainNode;
  room!: GainNode;
  bus!: GainNode;
  cab!: BiquadFilterNode;
  box!: GainNode;
  /* continuous sources, and the gain of each */
  hum!: OscillatorNode;
  gHum!: GainNode;
  def!: OscillatorNode;
  gDef!: GainNode;
  fly!: OscillatorNode;
  fly2!: OscillatorNode;
  gFly!: GainNode;
  flyAM!: GainNode;
  gHis!: GainNode;
  gCor!: GainNode;
  gFan!: GainNode;
  /* the platters of the hard disk: how fast they turn, from 0 to 1, whether there is current, and
     when that was last looked at */
  gHdd!: GainNode;
  hdd!: OscillatorNode;
  hddW!: OscillatorNode;
  hddA!: BiquadFilterNode;
  gHddW!: GainNode;
  turns = 1;
  /* the fan, likewise */
  air = 1;
  fan!: OscillatorNode;
  fed = true;
  seen = 0;
  gRain!: GainNode;
  gTap!: GainNode;
  gClk!: GainNode;
  /* picture buzz: filter, loop playing now, playback rate */
  gBuz!: GainNode;
  bz!: BiquadFilterNode;
  slot: { s: AudioBufferSourceNode; g: GainNode; t: number } | null = null;
  br = 0;
  /* sound chip */
  gMus!: GainNode;
  waves!: Record<string, PeriodicWave>;
  ana!: AnalyserNode;
  out!: AnalyserNode;
  live = new Set<AudioScheduledSourceNode>();
  /* video, direct and through the small speaker */
  gMed!: GainNode;
  mDry: GainNode | undefined;
  mWet: GainNode | undefined;
  routed = new WeakSet<HTMLMediaElement>();
  /* one-shots */
  gKey!: GainNode;
  gSpk!: GainNode;
  gDsk!: GainNode;
  gArm!: GainNode;
  gEv!: GainNode;
  /* the telephone call that is heard */
  line: AudioBufferSourceNode | null = null;
  /* last value sent to each parameter */
  sent = new WeakMap<AudioParam, number>();

  constructor(P: () => Settings) {
    this.P = P;
  }
  buf(sec: number, fn: Fill, ch = 1): AudioBuffer {
    const b = this.c.createBuffer(ch, Math.ceil(sec * this.c.sampleRate), this.c.sampleRate);
    for (let k = 0; k < ch; k++) fn(b.getChannelData(k), this.c.sampleRate, k);
    return b;
  }
  gain(v: number, to?: AudioNode | AudioParam): GainNode {
    const g = this.c.createGain();
    g.gain.value = v;
    if (to instanceof AudioParam) g.connect(to);
    else if (to) g.connect(to);
    return g;
  }
  filt(t: BiquadFilterType, f: number, q: number, to?: AudioNode): BiquadFilterNode {
    const b = this.c.createBiquadFilter();
    b.type = t;
    b.frequency.value = f;
    b.Q.value = q;
    if (to) b.connect(to);
    return b;
  }
  start(): this {
    const c = (this.c = new AudioContext({ latencyHint: 'interactive' }));
    this.lim = c.createDynamicsCompressor();
    this.lim.threshold.value = -7;
    this.lim.knee.value = 5;
    this.lim.ratio.value = 12;
    this.lim.attack.value = 0.0015;
    this.lim.release.value = 0.09;
    this.tilt = this.filt('highshelf', 2200, 0.7, this.lim);
    this.tilt2 = this.filt('lowshelf', 260, 0.7, this.tilt);
    this.master = this.gain(0, this.tilt2);
    this.lim.connect(c.destination);
    /* small furnished room */
    const ir = this.buf(
      0.34,
      (o, r, k) => {
        let lp = 0;
        for (let i = 0; i < o.length; i++) {
          const t = i / r;
          const a = 0.55 - 0.42 * Math.min(1, t / 0.2);
          lp += (rnd() * 2 - 1 - lp) * a;
          o[i] = lp * Math.exp(-t / 0.058) * (t < 0.004 ? 0 : 1) * 0.5;
        }
        for (const [t, g] of k
          ? [
              [0.0053, 0.5],
              [0.0117, 0.33],
              [0.0191, 0.22],
            ]
          : [
              [0.0047, 0.5],
              [0.0131, 0.3],
              [0.0173, 0.25],
            ])
          o[Math.floor(t * r)] += g;
      },
      2,
    );
    const cv = c.createConvolver();
    cv.normalize = false;
    cv.buffer = ir;
    this.room = this.gain(0.3, cv);
    cv.connect(this.master);
    this.bus = this.gain(1, this.master);
    this.bus.connect(this.room);
    /* cabinet: small plastic box in front of the coils */
    this.cab = this.filt('peaking', 310, 1.1, this.bus);
    this.cab.gain.value = 5;
    const c2 = this.filt('peaking', 1250, 1.6, this.cab);
    c2.gain.value = 3;
    this.box = this.gain(0.17, c2);
    const wave = (H: Harmonic[]) => {
      const r = new Float32Array(H.length + 1),
        m = new Float32Array(H.length + 1);
      H.forEach((v, i) => {
        m[i + 1] = Array.isArray(v) ? v[0] : v;
        r[i + 1] = Array.isArray(v) ? v[1] : 0;
      });
      return c.createPeriodicWave(r, m, { disableNormalization: true });
    };
    /* mains: core hum is at twice the mains frequency, with odd asymmetry */
    this.hum = c.createOscillator();
    this.hum.setPeriodicWave(
      wave([
        0.1,
        0.42,
        0.03,
        [0.2, 0.08],
        0.015,
        [0.13, -0.05],
        0.01,
        0.07,
        0.004,
        0.045,
        0,
        0.03,
        0,
        0.02,
        0,
        0.012,
      ]),
    );
    this.gHum = this.gain(0, this.box);
    this.hum.connect(this.gHum);
    /* vertical deflection: sawtooth with sharp retrace */
    this.def = c.createOscillator();
    const dh: number[] = [];
    for (let n = 1; n < 64; n++) dh.push((0.34 / Math.pow(n, 0.82)) * (n < 3 ? 0.35 : 1));
    this.def.setPeriodicWave(wave(dh));
    this.gDef = this.gain(0);
    this.def.connect(this.gDef);
    this.gDef.connect(this.filt('highpass', 150, 0.7, this.filt('lowpass', 3800, 0.7, this.box)));
    /* flyback: line-rate whine, slightly modulated by field rate and load */
    this.fly = c.createOscillator();
    this.fly.type = 'sine';
    this.fly2 = c.createOscillator();
    this.fly2.type = 'sine';
    this.gFly = this.gain(0, this.bus);
    this.fly.connect(this.gFly);
    const g2 = this.gain(0.07, this.gFly);
    this.fly2.connect(g2);
    this.flyAM = this.gain(0, this.gFly.gain);
    this.def.connect(this.flyAM);
    /* noise */
    this.noise = this.buf(3.1, (o) => {
      for (let i = 0; i < o.length; i++) o[i] = rnd() * 2 - 1;
    });
    const loop = (b: AudioBuffer, r = 1) => {
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.playbackRate.value = r;
      s.start();
      return s;
    };
    this.gHis = this.gain(0, this.box);
    loop(this.noise).connect(
      this.filt('highpass', 500, 0.5, this.filt('lowpass', 7800, 0.6, this.gHis)),
    );
    /* breath of ionised air near the anode */
    this.gCor = this.gain(0, this.bus);
    const cr = this.buf(2.7, (o, r) => {
      for (let k = 0; k < 900; k++) {
        const i = Math.floor(rnd() * (o.length - 60)),
          a = Math.pow(rnd(), 5) * 0.9;
        for (let j = 0; j < 44; j++) o[i + j] += (rnd() * 2 - 1) * a * Math.exp(-j / 9);
      }
    });
    loop(cr).connect(this.filt('highpass', 3200, 0.7, this.gCor));
    /* fan */
    this.gFan = this.gain(0, this.bus);
    const fn = this.filt('lowpass', 640, 0.6, this.gFan);
    loop(this.noise, 0.55).connect(fn);
    loop(this.noise, 0.83).connect(this.filt('bandpass', 1900, 0.8, this.gain(0.12, this.gFan)));
    const fo = (this.fan = c.createOscillator());
    fo.setPeriodicWave(wave([0.03, 0.05, 0.02, 0.014, 0.03, 0.01, 0.012]));
    fo.frequency.value = 47;
    fo.connect(this.gFan);
    fo.start();
    /* Hard disk: 4500 turns a minute. The spindle and its worn ball bearings, the motor, which
       sings at 24 times that, and the air that the platters drag along. */
    this.gHdd = this.gain(0, this.filt('lowpass', 5200, 0.6, this.bus));
    this.hdd = c.createOscillator();
    this.hdd.setPeriodicWave(
      wave([0.16, 0.1, 0.03, 0.075, 0.03, 0.045, 0.012, 0.03, 0.02, 0.008, 0.016, 0.01]),
    );
    this.hdd.connect(this.gHdd);
    this.gHddW = this.gain(0, this.gHdd);
    this.hddW = c.createOscillator();
    this.hddW.setPeriodicWave(wave([1, 0.32, 0.05, 0.12]));
    this.hddW.connect(this.gHddW);
    /* the bearings are not quite round: it swells and fades, slowly */
    const wow = c.createOscillator();
    wow.frequency.value = 0.37;
    wow.connect(this.gain(0.012, this.gHddW.gain));
    wow.start();
    this.hddA = this.filt('bandpass', 950, 0.7, this.gain(0.42, this.gHdd));
    loop(this.noise, 0.71).connect(this.hddA);
    this.hdd.start();
    this.hddW.start();
    this.seen = c.currentTime;
    /* picture buzz: two slots, crossfaded */
    this.gBuz = this.gain(0, this.box);
    this.bz = this.filt('highpass', 190, 0.6, this.filt('lowpass', 5200, 0.6, this.gBuz));
    this.slot = null;
    /* rain on glass: a bed of fine drops and nearer taps */
    this.gRain = this.gain(0, this.bus);
    loop(this.noise, 0.9).connect(this.filt('bandpass', 5200, 0.35, this.gain(0.1, this.gRain)));
    loop(this.noise, 0.37).connect(this.filt('lowpass', 420, 0.5, this.gain(0.3, this.gRain)));
    loop(
      this.buf(
        5.3,
        (o, r) => {
          for (let k = 0; k < 520; k++)
            burst(
              o,
              r,
              rnd() * 5.2,
              1400 + rnd() * 4200,
              2.5 + rnd() * 4,
              0.05 + 0.3 * Math.pow(rnd(), 4),
              0.0016 + rnd() * 0.003,
            );
          for (let k = 0; k < 34; k++) {
            const t = rnd() * 5.1;
            burst(o, r, t, 620 + rnd() * 500, 5, 0.22 * rnd(), 0.006);
            modes(o, r, [[1700 + rnd() * 900, 0.04, 0.01]], t);
          }
        },
        2,
      ),
    ).connect(this.gRain);
    /* tape transport: head drum at 25 Hz, capstan, belt */
    this.gTap = this.gain(0, this.box);
    const tp = c.createOscillator();
    tp.setPeriodicWave(
      wave([0.1, 0.16, 0.05, 0.1, 0.03, 0.06, 0.02, 0.05, 0.02, 0.03, 0.01, 0.03]),
    );
    tp.frequency.value = 25;
    tp.connect(this.gTap);
    tp.start();
    loop(this.noise, 0.7).connect(this.filt('bandpass', 2600, 0.9, this.gain(0.22, this.gTap)));
    loop(this.noise, 0.31).connect(this.filt('bandpass', 330, 1.5, this.gain(0.35, this.gTap)));
    this.gClk = this.gain(0, this.bus);
    const tk = this.buf(2, (o, r) => {
      for (const [t, f, a] of [
        [0.02, 3100, 0.5],
        [1.02, 2500, 0.42],
      ]) {
        burst(o, r, t, f, 2.2, a, 0.0016);
        burst(o, r, t + 0.019, f * 0.8, 2, a * 0.35, 0.0014);
        modes(
          o,
          r,
          [
            [1220, a * 0.12, 0.012],
            [2870, a * 0.09, 0.02],
          ],
          t,
          0.02,
        );
      }
    });
    loop(tk).connect(this.gClk);
    /* sound chip: pulse, triangle and noise voices into the same tired speaker */
    this.gMus = this.gain(
      0,
      this.filt('lowpass', 7200, 0.6, this.filt('highpass', 90, 0.7, this.bus)),
    );
    this.waves = {};
    for (const [n, d] of [
      ['p50', 0.5],
      ['p25', 0.25],
      ['p12', 0.125],
    ] as const) {
      const h: number[] = [];
      for (let k = 1; k < 40; k++) h.push((2 / (k * Math.PI)) * Math.sin(Math.PI * k * d));
      this.waves[n] = wave(h);
    }
    this.ana = c.createAnalyser();
    this.ana.fftSize = 1024;
    this.gMus.connect(this.ana);
    this.gMed = this.gain(0, this.bus);
    /* everything the computer plays, for the sound bars in the picture */
    this.out = c.createAnalyser();
    this.out.fftSize = 2048;
    this.gMus.connect(this.out);
    this.gMed.connect(this.out);
    /* one-shots */
    this.gKey = this.gain(0.6, this.bus);
    this.gSpk = this.gain(0.3);
    this.gSpk.connect(this.out);
    this.gSpk.connect(
      this.filt(
        'highpass',
        420,
        0.8,
        this.filt('peaking', 2100, 1.4, this.filt('lowpass', 5200, 0.7, this.bus)),
      ),
    );
    this.gDsk = this.gain(0.4, this.filt('lowpass', 4200, 0.7, this.cab));
    this.gArm = this.gain(0.4, this.filt('lowpass', 6500, 0.7, this.cab));
    this.gEv = this.gain(1, this.bus);
    this.hum.start();
    this.def.start();
    this.fly.start();
    this.fly2.start();
    this.make();
    this.on = true;
    this.update(true);
    this.master.gain.setTargetAtTime(this.P().vol * 1.25, c.currentTime, 0.08);
    return this;
  }
  make(): void {
    /* relay: contact slap, armature bounce, frame */
    this.bRel = this.buf(0.18, (o, r) => {
      burst(o, r, 0.001, 3600, 1.2, 0.8, 0.0012);
      burst(o, r, 0.0085, 2700, 1.2, 0.42, 0.0014);
      burst(o, r, 0.014, 3100, 1.2, 0.18, 0.001);
      modes(
        o,
        r,
        [
          [420, 0.3, 0.012],
          [980, 0.22, 0.009],
          [2240, 0.12, 0.006],
        ],
        0.001,
      );
    });
    /* rocker switch */
    this.bSwi = this.buf(0.25, (o, r) => {
      burst(o, r, 0.001, 1900, 0.9, 0.7, 0.002);
      burst(o, r, 0.021, 2500, 1, 0.9, 0.0018);
      modes(
        o,
        r,
        [
          [148, 0.5, 0.02],
          [318, 0.3, 0.014],
          [760, 0.16, 0.01],
        ],
        0.021,
      );
    });
    /* inrush: the transformer and chassis jump */
    this.bThu = this.buf(1.1, (o, r) => {
      modes(
        o,
        r,
        [
          [47, 0.75, 0.085],
          [71, 0.42, 0.07],
          [128, 0.3, 0.06],
          [205, 0.16, 0.05],
        ],
        0.004,
      );
      for (let i = 0; i < o.length; i++) {
        const t = i / r;
        o[i] +=
          0.22 *
          Math.exp(-t / 0.1) *
          Math.sign(Math.sin(2 * Math.PI * 50 * t)) *
          Math.abs(Math.sin(2 * Math.PI * 50 * t)) ** 0.5 *
          Math.min(1, t * 300);
      }
    });
    /* static charging or collapsing on the glass */
    this.bSta = this.buf(1.7, (o, r) => {
      for (let k = 0; k < 1500; k++) {
        const t = 0.02 + Math.pow(rnd(), 1.7) * 1.5,
          i = Math.floor(t * r),
          a = Math.pow(rnd(), 3.2) * 0.55 * Math.exp(-t * 1.3) * Math.min(1, 0.12 + t / 0.22);
        const L = 20 + rnd() * 50;
        for (let j = 0; j < L && i + j < o.length; j++)
          o[i + j] += (rnd() * 2 - 1) * a * Math.exp(-j / (L * 0.25));
      }
      let p = 0;
      for (let i = 0; i < o.length; i++) {
        const x = o[i];
        o[i] = x - p * 0.86;
        p = x;
      }
    });
    /* arc: spark gap, then the chassis answers */
    this.bArc = [0, 1, 2, 3].map(() =>
      this.buf(0.5, (o, r) => {
        let t = 0;
        const n = 1 + Math.floor(rnd() * 4);
        for (let k = 0; k < n; k++) {
          o[Math.floor((0.001 + t) * r)] += 1.2;
          burst(o, r, 0.001 + t, 5200 + rnd() * 2400, 0.6, 1.1 * Math.exp(-k * 0.7), 0.0011);
          burst(o, r, 0.0015 + t, 1500, 0.6, 0.5 * Math.exp(-k * 0.7), 0.005);
          t += 0.006 + rnd() * 0.045;
        }
        modes(
          o,
          r,
          [
            [96, 0.22, 0.05],
            [260, 0.14, 0.03],
          ],
          0.001,
          0.2,
        );
      }),
    );
    this.setMains();
    /* floppy: head steps and spindle */
    this.bStp = this.buf(0.09, (o, r) => {
      burst(o, r, 0.0005, 1500, 1.4, 0.5, 0.0025);
      modes(
        o,
        r,
        [
          [188, 0.42, 0.011],
          [402, 0.26, 0.009],
          [1130, 0.09, 0.006],
        ],
        0.0005,
        0.03,
      );
    });
    this.bSpn = this.buf(1.6, (o, r) => {
      let lp = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / r,
          e = Math.min(1, t / 0.18) * Math.min(1, (1.6 - t) / 0.35);
        lp += (rnd() * 2 - 1 - lp) * 0.09;
        o[i] =
          e *
          (lp * 0.42 * (1 + 0.4 * Math.sin(2 * Math.PI * 5 * t)) +
            0.05 * Math.sin(2 * Math.PI * 150 * t) +
            0.03 * Math.sin(2 * Math.PI * 300 * t + 0.6));
      }
    });
    /* hard disk: the coil throws the arm, then stops it a few milliseconds later, and the whole
       casting answers both times */
    this.bArm = Array.from({ length: 12 }, (_, k) =>
      this.buf(0.075, (o, r) => {
        const go = 0.0022 + k * 0.00115,
          hit = (t: number, a: number) => {
            burst(o, r, t, 2700 + rnd() * 900, 0.9, 0.5 * a, 0.0009);
            modes(
              o,
              r,
              [
                [172, 0.26 * a * (0.5 + k / 14), 0.011],
                [455, 0.34 * a, 0.0065],
                [1080, 0.3 * a, 0.0048],
                [1840, 0.2 * a, 0.0036],
                [3350, 0.09 * a, 0.0022],
              ],
              t,
              0.05,
            );
          };
        hit(0.0004, 0.7);
        burst(o, r, 0.0006, 1250, 3, 0.16, go * 0.6);
        hit(0.0004 + go, 1);
        /* it settles over the track */
        hit(0.0004 + go + 0.0031, 0.22);
      }),
    );
    this.makeKeys();
    /* The mouse: a small snap switch in a hollow shell that lies on the desk. The blade snaps
       over, then the button lands on it; let go, it only springs back. */
    this.bMse = {
      d: this.buf(0.07, (o, r) => {
        burst(o, r, 0.0005, 3900, 1.3, 0.6, 0.0009);
        burst(o, r, 0.0026, 2300, 1.1, 0.34, 0.0014);
        modes(
          o,
          r,
          [
            [235, 0.16, 0.009],
            [790, 0.2, 0.0065],
            [1640, 0.14, 0.0045],
            [3350, 0.1, 0.003],
          ],
          0.0006,
        );
      }),
      u: this.buf(0.05, (o, r) => {
        burst(o, r, 0.0005, 4700, 1.5, 0.42, 0.0007);
        modes(
          o,
          r,
          [
            [930, 0.1, 0.005],
            [2100, 0.09, 0.0035],
            [3900, 0.07, 0.0025],
          ],
          0.0006,
        );
      }),
    };
  }
  setMains(): void {
    const f = +this.P().mains;
    this.mf = f;
    /* degauss: coil current at mains rate dying through a PTC; mask and shield ring along */
    this.bDeg = this.buf(2.4, (o, r) => {
      const M = [
        [164, 0.2, 0.55],
        [227, 0.26, 0.42],
        [311, 0.17, 0.5],
        [468, 0.13, 0.33],
        [643, 0.09, 0.28],
        [905, 0.06, 0.22],
        [1390, 0.035, 0.16],
      ].map((m) => [m[0], m[1], m[2], rnd() * 6]);
      for (let i = 0; i < o.length; i++) {
        const t = i / r,
          e = Math.exp(-t / 0.3) * Math.min(1, t * 500),
          w = 2 * Math.PI * 2 * f * t;
        let h =
          Math.sin(w) * 0.62 +
          Math.sin(2 * w + 0.4) * 0.3 +
          Math.sin(3 * w + 1) * 0.2 +
          Math.sin(4 * w) * 0.12 +
          Math.sin(6 * w + 0.7) * 0.08 +
          Math.sin(9 * w) * 0.04;
        h = Math.tanh(h * (1 + 2.2 * e)) * 0.62 * e;
        let m = 0;
        for (const q of M)
          m +=
            q[1] * Math.exp(-t / q[2]) * Math.sin(2 * Math.PI * q[0] * (1 + 0.004 * e) * t + q[3]);
        o[i] = h + m * (0.45 + 0.55 * Math.sin(w) * Math.min(1, e * 3)) * Math.min(1, t * 200);
      }
      modes(
        o,
        r,
        [
          [58, 0.75, 0.07],
          [92, 0.4, 0.055],
        ],
        0.002,
      );
      burst(o, r, 0.001, 2400, 1, 0.6, 0.0016);
      burst(o, r, 1.55, 3000, 1.2, 0.22, 0.0012);
    });
  }
  makeKeys(): void {
    const k = this.P().keys;
    if (this.kt === k) return;
    this.kt = k;
    const f = SW[k] || SW.spring;
    const mk = (big: boolean, up: boolean) =>
      this.buf(0.3, (o, r) => {
        f(o, r, big, up);
        if (big && !up) {
          burst(o, r, 0.013, 1500, 1, 0.2, 0.003);
          modes(
            o,
            r,
            [
              [640, 0.06, 0.02],
              [1310, 0.04, 0.016],
            ],
            0.012,
            0.1,
          );
        }
      });
    this.keyB = {
      d: [...Array(9)].map(() => mk(false, false)),
      u: [...Array(6)].map(() => mk(false, true)),
      D: [0, 1, 2].map(() => mk(true, false)),
      U: [0, 1, 2].map(() => mk(true, true)),
    };
  }
  shot(
    b: AudioBuffer | undefined,
    to: AudioNode,
    g = 1,
    rate = 1,
    pan = 0,
    at = 0,
  ): AudioBufferSourceNode | undefined {
    if (!this.on || !b) return;
    const c = this.c,
      s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    let n: AudioNode = this.gain(g);
    s.connect(n);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      n.connect(p);
      n = p;
    }
    n.connect(to);
    s.start(c.currentTime + at);
    s.onended = () => {
      n.disconnect();
    };
    return s;
  }
  key(code: string, up: boolean, big: boolean): void {
    const B = this.keyB[up ? (big ? 'U' : 'u') : big ? 'D' : 'd'];
    if (!B) return;
    let h = 0;
    for (const q of code) h = (h * 31 + q.charCodeAt(0)) | 0;
    h = Math.abs(h);
    this.shot(
      B[h % B.length],
      this.gKey,
      0.62 + 0.25 * Math.random(),
      0.965 + (h % 7) * 0.011 + Math.random() * 0.014,
      (((h >> 3) % 11) - 5) * 0.055,
    );
  }
  /* a button of the mouse, which lies to the right of the keyboard */
  click(up: boolean, right: boolean): void {
    this.shot(
      this.bMse?.[up ? 'u' : 'd'],
      this.gKey,
      0.55 + 0.12 * Math.random(),
      (right ? 0.93 : 1) + 0.03 * Math.random(),
      0.3,
    );
  }
  /* wait: seconds from now */
  /* a stage of a telephone call, through the small speaker; the one before stops */
  phone(p: { stage: Stage; digits: string; bps: number } | null): void {
    try {
      this.line?.stop();
    } catch {}
    this.line = null;
    if (!p || !this.on) return;
    const s = this.c.createBufferSource();
    s.buffer = this.buf(lasts(p.stage, p.digits, p.bps), (o, r) =>
      call(o, r, p.stage, p.digits, p.bps),
    );
    /* an exchange lets nothing through above that */
    const f = this.filt('lowpass', 3400, 0.8, this.gSpk);
    s.connect(f);
    s.onended = () => {
      f.disconnect();
      if (this.line === s) this.line = null;
    };
    s.start();
    this.line = s;
  }
  beep(f: number, d: number, wait = 0): void {
    if (!this.on) return;
    d = Math.max(0.002, d);
    const c = this.c,
      t = c.currentTime + 0.005 + wait,
      o = c.createOscillator(),
      g = this.gain(0, this.gSpk);
    o.type = 'square';
    o.frequency.value = Math.max(10, Math.min(c.sampleRate * 0.48, f));
    o.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.001);
    g.gain.setValueAtTime(0.42, t + d);
    g.gain.linearRampToValueAtTime(0, t + d + 0.002);
    o.onended = () => g.disconnect();
    o.start(t);
    o.stop(t + d + 0.01);
  }
  /* The arm of the hard disk goes back and forth: runs of short dry knocks, never regular, for
     so many pieces of files. What is asked meanwhile comes after, for there is only one arm.
     Gives the seconds until it is done. */
  disk(n: number): number {
    const sec = n * PIECE;
    if (!this.on || !this.fed) return sec;
    const now = this.c.currentTime,
      /* what is heard comes a little after what is played */
      late = this.c.outputLatency || 0;
    let t = Math.max(0.01, this.arm - now);
    /* it is far behind already */
    if (t > 1.5) return t + late;
    const end = t + sec;
    while (t < end - 0.05) {
      /* one long move to where the piece is, then many near it */
      this.shot(this.bArm[7 + ((Math.random() * 5) | 0)], this.gArm, 0.9, 1, 0, t);
      t += 0.018 + Math.random() * 0.012;
      const m = 2 + Math.floor(Math.random() ** 1.5 * 11);
      for (let j = 0; j < m && t < end - 0.02; j++) {
        const far = Math.random() < 0.2;
        this.shot(
          this.bArm[far ? 5 + ((Math.random() * 6) | 0) : (Math.random() * 5) | 0],
          this.gArm,
          (far ? 0.75 : 0.42) + 0.25 * Math.random(),
          0.97 + 0.06 * Math.random(),
          0,
          t,
        );
        /* the platter has to come round again: up to 13 ms */
        t += 0.007 + Math.random() * 0.0133 + (Math.random() < 0.12 ? 0.03 : 0);
      }
      t += 0.02 + Math.random() ** 2 * 0.16;
    }
    this.arm = now + end;
    return end + late;
  }
  /* a diskette drive; the small one is lighter. Gives the seconds until its motor stops. */
  floppy(n: number, d: 'a' | 'b'): number {
    if (!this.on) return 1.2;
    const k = d === 'b' ? 1.32 : 1,
      g = d === 'b' ? 0.7 : 1;
    this.shot(this.bSpn, this.gDsk, 0.3 * g, k);
    let t = 0.22;
    for (let i = 0; i < n; i++) {
      const m = 1 + Math.floor(Math.random() * 7);
      for (let j = 0; j < m; j++) {
        this.shot(
          this.bStp,
          this.gDsk,
          (0.55 + 0.2 * Math.random()) * g,
          (0.96 + 0.08 * Math.random()) * k,
          0,
          t,
        );
        t += 0.012 / k;
      }
      t += 0.05 + Math.random() * 0.12;
    }
    return Math.max(t, 1.5 / k);
  }
  /* The switch of the computer: a big rocker, the power supply, then the fan and the hard disk,
     which take seconds to reach their speed, and to stop. */
  supply(on: boolean): void {
    if (on === this.fed) return;
    this.fed = on;
    const a = this.P().aPow;
    this.shot(this.bSwi, this.gEv, 0.7 * a, 0.82, -0.3);
    this.shot(this.bThu, this.gEv, (on ? 0.3 : 0.12) * a, 1.5, -0.3, 0.03);
    /* the arm is let go, or falls back to where it rests */
    this.shot(this.bArm?.[11], this.gArm, on ? 0.6 : 1.1, on ? 0.9 : 0.72, 0, 0.05);
  }
  /* a button of the computer: a spring, and a contact behind the plastic */
  button(down: boolean): void {
    const a = this.P().aPow;
    this.shot(this.bSwi, this.gEv, (down ? 0.34 : 0.2) * a, down ? 1.6 : 2.05, -0.3);
  }
  relay(): void {
    this.shot(this.bRel, this.gEv, 0.5 * this.P().aPow);
  }
  power(on: boolean): void {
    const p = this.P(),
      a = p.aPow;
    this.shot(this.bSwi, this.gEv, 0.55 * a);
    if (on) {
      this.shot(this.bThu, this.gEv, 0.75 * a, 1, 0, 0.03);
      this.shot(this.bRel, this.gEv, 0.45 * a, 1, 0, 0.16);
      this.shot(this.bSta, this.gEv, 1.1 * p.aStat * (0.4 + a * 0.6), 1, 0, 0.35 + p.warm * 0.12);
    } else {
      this.shot(this.bRel, this.gEv, 0.6 * a, 0.92, 0, 0.02);
      this.shot(this.bThu, this.gEv, 0.22 * a, 1.3, 0, 0.02);
      this.shot(this.bSta, this.gEv, 1.3 * p.aStat * (0.4 + a * 0.6), 1.15, 0, 0.03);
    }
  }
  degauss(k = 1): void {
    this.shot(this.bDeg, this.gEv, 0.85 * this.P().aDeg * k);
  }
  arc(k: number): void {
    if (this.on)
      this.shot(
        this.bArc[(Math.random() * 4) | 0],
        this.gEv,
        (0.25 + 0.75 * k) * this.P().aStat,
        0.85 + 0.3 * Math.random(),
      );
  }
  cut(): void {
    if (this.on) {
      this.shot(this.bStp, this.gEv, 0.35 * this.P().aStat + 0.05, 1.5);
      this.shot(this.bArc[0], this.gEv, 0.1 * this.P().aStat, 1.4);
    }
  }
  /* a knuckle on the plastic */
  knock(): void {
    if (this.on) {
      this.shot(this.bStp, this.gEv, 0.5, 0.45);
      this.shot(this.bStp, this.gEv, 0.2, 1.1);
    }
  }
  /* t in context time */
  note(v: Voice, f: number, t: number, d: number, vol = 0.5): void {
    if (!this.on || vol <= 0 || d <= 0 || !Number.isFinite(f)) return;
    const c = this.c,
      nyq = c.sampleRate * 0.48;
    f = Math.max(10, Math.min(nyq, f));
    t = Math.max(t, c.currentTime + 0.002);
    const g = this.gain(0, this.gMus),
      e = g.gain;
    let s: AudioBufferSourceNode | OscillatorNode;
    if (v === 'noise') {
      s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      s.playbackRate.value = Math.min(4, f / 1000);
      const q = this.filt(
        f < 700 ? 'lowpass' : 'highpass',
        Math.min(nyq, f < 700 ? f * 2.2 : f * 2),
        0.8,
        g,
      );
      s.connect(q);
      vol *= 0.75;
    } else {
      s = c.createOscillator();
      if (v === 'tri') {
        s.type = 'triangle';
        vol *= 0.95;
      } else s.setPeriodicWave(this.waves[v] || this.waves.p25);
      s.frequency.value = f;
      s.connect(g);
    }
    vol *= 0.19;
    const atk = Math.min(0.004, d * 0.25),
      rel = Math.min(0.012, d * 0.4);
    e.setValueAtTime(0, t);
    e.linearRampToValueAtTime(vol, t + atk);
    if (v === 'noise') e.exponentialRampToValueAtTime(0.0004, t + Math.max(d, atk + 0.002));
    else {
      const hold = Math.max(t + atk, t + d - rel);
      if (hold > t + atk + 0.008) e.setTargetAtTime(vol * 0.55, t + atk, 0.07);
      e.linearRampToValueAtTime(vol * 0.5, hold);
      e.linearRampToValueAtTime(0, t + d);
    }
    if (s instanceof AudioBufferSourceNode) s.start(t, Math.random() * 2);
    else s.start(t);
    s.stop(t + d + 0.02);
    this.live.add(s);
    s.onended = () => {
      g.disconnect();
      this.live.delete(s);
    };
  }
  hush(): void {
    for (const s of this.live)
      try {
        s.stop();
      } catch {}
  }
  /* route a video element: a blend of direct sound and a 5-inch speaker */
  media(el: HTMLMediaElement): () => void {
    if (!this.on || this.routed.has(el)) return () => {};
    this.routed.add(el);
    const s = this.c.createMediaElementSource(el);
    if (!this.mDry || !this.mWet) {
      this.mDry = this.gain(0.3, this.gMed);
      this.mWet = this.gain(0.7);
      this.mWet.connect(
        this.filt(
          'highpass',
          260,
          0.8,
          this.filt('peaking', 1700, 1.1, this.filt('lowpass', 4300, 0.8, this.gMed)),
        ),
      );
    }
    s.connect(this.mDry);
    s.connect(this.mWet);
    return () => {
      try {
        s.disconnect();
      } catch {}
    };
  }
  tick_(): void {
    this.shot(this.bStp, this.gEv, 0.05, 2.2);
  }
  /* the last 2048 samples of what the computer plays, or nothing while the sound is off */
  heard(into: Float32Array<ArrayBuffer>): number {
    if (!this.on) return 0;
    this.out.getFloatTimeDomainData(into);
    return this.c.sampleRate;
  }
  /* one field of the picture, as a voltage, looped at the field rate */
  picture(rows: Float32Array, field: number): void {
    if (!this.on) return;
    const c = this.c,
      sr = c.sampleRate,
      L = Math.max(64, Math.round(sr / field)),
      b = c.createBuffer(1, L, sr),
      o = b.getChannelData(0),
      n = rows.length;
    let av = 0;
    for (let i = 0; i < L; i++) {
      const t = i / L / 0.925;
      const v =
        t < 1 ? rows[Math.min(n - 1, (t * n) | 0)] : -0.35 + ((((t - 1) * 180) | 0) % 2 ? 0.16 : 0);
      o[i] = v;
      av += v;
    }
    av /= L;
    let e = 0;
    for (let i = 0; i < L; i++) {
      o[i] -= av;
      e += o[i] * o[i];
    }
    const k = 0.3 / Math.sqrt(e / L + 0.006);
    for (let i = 0; i < L; i++) o[i] = Math.tanh(o[i] * k * 1.6) * 0.6;
    const s = c.createBufferSource();
    s.buffer = b;
    s.loop = true;
    const rate = this.br || 1;
    s.playbackRate.value = rate;
    const g = this.gain(0, this.bz),
      t = c.currentTime,
      dur = L / sr;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.05);
    s.connect(g);
    const ph = this.slot ? ((((t - this.slot.t) * rate) % dur) + dur) % dur : 0;
    s.start(t, ph);
    if (this.slot) {
      const q = this.slot;
      q.g.gain.setValueAtTime(1, t);
      q.g.gain.linearRampToValueAtTime(0, t + 0.05);
      q.s.stop(t + 0.07);
      q.s.onended = () => q.g.disconnect();
    }
    this.slot = { s, g, t: t - ph / rate };
  }
  /* follows the live state of the tube; without one, the last it was given */
  update(now: boolean, tube?: TubeState): void {
    if (!this.on || (!now && this.c.state !== 'running')) return;
    const st = (this.st = tube ??
      this.st ?? { hv: 0, beam: 0, avg: 0.1, noise: 0, roll: 0, slow: 1, pow: 0, arc: 0 });
    const p = this.P(),
      t = this.c.currentTime,
      k = now ? 0.001 : 0.05;
    const S = (a: AudioParam, v: number) => {
      if (Math.abs((this.sent.get(a) ?? 1e9) - v) > 1e-5) {
        this.sent.set(a, v);
        a.setTargetAtTime(v, t, k);
      }
    };
    if (+p.mains !== this.mf) this.setMains();
    if (p.keys !== this.kt) this.makeKeys();
    S(this.master.gain, this.mute ? 0 : p.vol * 1.25);
    S(this.room.gain, p.aRoom * 0.8);
    const sl = Math.max(1, st.slow);
    S(this.hum.frequency, this.mf);
    S(this.gHum.gain, p.aHum * 0.3 * st.pow * (1 + 0.5 * st.avg));
    const f = p.field;
    S(this.def.frequency, Math.max(8, f / sl));
    S(this.gDef.gain, p.aDefl * 0.3 * st.hv * (1 - 0.92 * p.collapse));
    const lf = Math.min(
      this.c.sampleRate * 0.47,
      Math.max(
        30,
        (f * 262.25 * Math.pow(2, p.whineT / 1200) * (0.9 + 0.1 * st.hv) * (1 - 0.004 * st.avg)) /
          sl,
      ),
    );
    S(this.fly.frequency, lf);
    S(this.fly2.frequency, lf / 2);
    const lv = p.aWhine * p.aWhine * 0.15 * st.hv * (1 + 0.35 * st.avg);
    S(this.gFly.gain, lv * (sl > 1 ? 0.7 : 1));
    S(this.flyAM.gain, lv * 0.5);
    S(this.gHis.gain, p.aHiss * 0.2 * Math.min(1, st.noise * 1.4) * st.beam);
    S(this.gCor.gain, p.aStat * (0.035 + 0.35 * p.arc) * st.hv * st.hv);
    const was = this.turns,
      gone = t - this.seen,
      to = (v: number, up: number, down: number) =>
        Math.max(0, Math.min(1, v + gone * (this.fed ? up : -down)));
    this.air = to(this.air, 0.9, 0.35);
    this.turns = to(was, 0.21, 0.15);
    S(this.fan.frequency, 47 * (0.15 + 0.85 * this.air));
    S(this.gFan.gain, p.aFan * 0.26 * this.air ** 1.5);
    this.seen = t;
    /* the torque falls as it gets there; below, it rubs against the air */
    const w = this.fed ? 1 - (1 - this.turns) ** 1.7 : this.turns ** 1.3;
    S(this.hdd.frequency, 75 * w);
    S(this.hddW.frequency, 1800 * w);
    S(this.hddA.frequency, 120 + 830 * w);
    S(this.gHddW.gain, 0.045 * w);
    /* it is in the case of the fan: a scene without one is a scene without a computer */
    S(this.gHdd.gain, p.aHdd * 0.13 * w ** 1.4 * Math.min(1, p.aFan * 10));
    S(this.gArm.gain, p.aHdd * 0.5);
    this.br = Math.max(0.02, (1 - st.roll / f) / sl);
    if (this.slot) S(this.slot.s.playbackRate, this.br);
    S(
      this.gBuz.gain,
      p.aBuzz * 0.22 * st.beam * (p.conn === 'rf' ? 1.8 : p.conn === 'rgb' ? 0.8 : 1.2),
    );
    S(this.gRain.gain, p.aRain * 0.55);
    S(this.gTap.gain, p.aTape * 0.9 * st.pow);
    S(this.gClk.gain, p.aClock * 0.3);
    S(this.gMus.gain, p.aMus);
    S(this.tilt.gain, p.tone * 9);
    S(this.tilt2.gain, -p.tone * 5);
    S(this.gMed.gain, p.aMed * (st.pow ? 1 : 0));
    if (this.mWet && this.mDry) {
      S(this.mWet.gain, p.medFx * 1.5);
      S(this.mDry.gain, 1 - p.medFx);
    }
    S(this.gKey.gain, p.aKey * 1.05);
    S(this.gSpk.gain, p.aBeep * 0.5);
    S(this.gDsk.gain, p.aDisk * 0.5);
  }
}
