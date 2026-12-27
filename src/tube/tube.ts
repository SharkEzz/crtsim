import { dice, falling, rising } from './power.ts';
import type { SettingId, Settings } from '#/config/settings.ts';
import type { Computer } from '#/machine/computer.ts';
import { GL8 } from '#/machine/font.ts';
import { Solid, reach } from '#/scene/scene.ts';
import type { Shot } from '#/scene/scene.ts';
import { caseOf } from '#/scene/shapes.ts';
import { around } from '#/scene/tower.ts';
import type { Button } from '#/scene/tower.ts';
import BOK from './shaders/bok.glsl' with { type: 'text' };
import CAM from './shaders/cam.glsl' with { type: 'text' };
import COC from './shaders/coc.glsl' with { type: 'text' };
import COMMON from './shaders/common.glsl' with { type: 'text' };
import DEC from './shaders/dec.glsl' with { type: 'text' };
import DOWN from './shaders/down.glsl' with { type: 'text' };
import ENC from './shaders/enc.glsl' with { type: 'text' };
import FINAL from './shaders/final.glsl' with { type: 'text' };
import FOCUS from './shaders/focus.glsl' with { type: 'text' };
import GLASS from './shaders/glass.glsl' with { type: 'text' };
import HAL from './shaders/hal.glsl' with { type: 'text' };
import MARKS_GLSL from './shaders/marks.glsl' with { type: 'text' };
import MET from './shaders/met.glsl' with { type: 'text' };
import MTR from './shaders/mtr.glsl' with { type: 'text' };
import OLD from './shaders/old.glsl' with { type: 'text' };
import PHOS from './shaders/phos.glsl' with { type: 'text' };
import PYR from './shaders/pyr.glsl' with { type: 'text' };
import ROOM_GLSL from './shaders/room.glsl' with { type: 'text' };
import SPOT from './shaders/spot.glsl' with { type: 'text' };
import TIL from './shaders/til.glsl' with { type: 'text' };
import VERTEX from './shaders/vertex.glsl' with { type: 'text' };

/* ───────────────────────── Tube engine ───────────────────────── */
type Vec2 = [x: number, y: number];
type Vec3 = [x: number, y: number, z: number];
type Tex = WebGLTexture & { w: number; h: number };
type Fbo = WebGLFramebuffer & { w: number; h: number };
/* centre, and tube units per CSS pixel */
export interface View {
  x: number;
  y: number;
  s: number;
}
/* the same, per rendered pixel */
interface PixelView {
  c: Vec2;
  s: number;
}
export interface TubeState {
  /* high voltage, beam current, 0 to 1 */
  hv: number;
  beam: number;
  /* average load, snow, vertical roll speed, slow motion, mains on, arc */
  avg: number;
  noise: number;
  roll: number;
  slow: number;
  pow: number;
  arc: number;
}
type Uniform = number | number[] | Tex;
interface Pass {
  p: WebGLProgram;
  u: [name: string, type: GLenum, at: WebGLUniformLocation | null, unit: number][];
}

/* ───────────────────────── Shaders ─────────────────────────
   Signal chain, all in linear-light half float:
   ENC   source pixels  -> composite voltage (or RGB passthrough), noise, ghosts
   DEC   voltage        -> RGB drive, sync faults, gun gamma  -> beam current
   SPOT  horizontal beam spot (centre focus + corner focus)
   PHOS  deflection, scanlines, rolling beam in time, phosphor decay, shadow mask
   DOWN  light-scatter pyramid (halation, bloom, bezel reflections)
   HAL   halation ring, at a quarter of the size
   MARKS what lies on the glass: dust, scratches, grease, cracks (cached)
   FINAL the picture as it leaves the glass, flat, before any camera
   3D    the scene: that picture on its faceplate, the case, the desk and the wall, by Three.js
   MTR   the scene at an eighth of its size, for the light meter
   MET   light meter and focus: one pixel holding both
   COC   the scene at half its size, with how blurred each point is
   TIL   how far the blur of what is in front reaches, by tiles
   BOK   the lens: what is behind the focus and what is in front of it, blurred
   CAM   camera: lens, exposure, sensor response, display encoding
   Tube units: screen half-height = 1, half-width = 4/3. One unit = 105 mm (14" tube). */
const PASSES = [
  'enc',
  'dec',
  'spot',
  'phos',
  'down',
  'hal',
  'mrk',
  'fin',
  'mtr',
  'met',
  'coc',
  'til',
  'bok',
  'cam',
  'old',
] as const;
type PassName = (typeof PASSES)[number];

/* half the height the camera of scene.ts sees, one unit away; half the width of the screen */
const TANF = 0.20833,
  A = 4 / 3,
  RAD = Math.PI / 180;
const SIGW = 1280,
  TINT: Partial<Record<Settings['phos'], [fast: Vec3, slow: Vec3]>> = {
    /* Display P3 linear: fast emission, afterglow */
    green: [
      [0.07, 1, 0.17],
      [0.05, 0.92, 0.2],
    ],
    amber: [
      [1.12, 0.5, 0.03],
      [1.05, 0.4, 0.015],
    ],
    white: [
      [0.86, 0.97, 1.14],
      [0.92, 1, 0.78],
    ],
    p7: [
      [0.4, 0.62, 1.4],
      [0.72, 1.0, 0.12],
    ],
    p11: [
      [0.1, 0.3, 1.5],
      [0.08, 0.22, 1.1],
    ],
    p31: [
      [0.16, 1, 0.42],
      [0.12, 0.8, 0.34],
    ],
    p39: [
      [0.16, 1, 0.1],
      [0.22, 1, 0.06],
    ],
    p45: [
      [0.8, 0.98, 1.3],
      [0.8, 0.95, 1.2],
    ],
    paper: [
      [1.05, 0.96, 0.8],
      [1, 0.92, 0.74],
    ],
    orange: [
      [1.3, 0.24, 0.02],
      [1.2, 0.18, 0.01],
    ],
  };
const ROOM: Record<Settings['roomC'], Vec3> = {
    neutral: [1, 1, 1],
    warm: [1.22, 0.95, 0.66],
    cool: [0.82, 0.97, 1.25],
    moon: [0.42, 0.62, 1.25],
    red: [1.5, 0.16, 0.1],
    neon: [1.25, 0.35, 1.15],
  },
  LEDS: Record<Settings['led'], Vec3> = {
    green: [0.12, 1, 0.22],
    red: [1.1, 0.06, 0.03],
    amber: [1.1, 0.45, 0.03],
    blue: [0.08, 0.3, 1.3],
    off: [0, 0, 0],
  };
/* white point of the colour phosphors, relative to 6500 K */
const kelvin = (T: number) => {
  const f = (t: number) => {
      t /= 100;
      const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332),
        g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755),
        b = t >= 66 ? 255 : 138.52 * Math.log(t - 10) - 305.04;
      return [r, g, b].map((v) => Math.pow(Math.max(1, Math.min(255, v)) / 255, 2.2));
    },
    a = f(T),
    b = f(6500);
  const q = a.map((v, i) => v / b[i]),
    m = q[0] * 0.23 + q[1] * 0.7 + q[2] * 0.07;
  return q.map((v) => v / m);
};
/* The light of the red, green and blue phosphors, as columns, in linear Display P3. P22 is by
   eye; the others come from the published chromaticities, scaled to the same white. */
type M3 = number[];
const inv = ([a, b, c, d, e, f, g, h, i]: M3): M3 => {
    const A = e * i - f * h,
      B = f * g - d * i,
      C = d * h - e * g,
      det = a * A + b * B + c * C;
    return [
      A,
      c * h - b * i,
      b * f - c * e,
      B,
      a * i - c * g,
      c * d - a * f,
      C,
      b * g - a * h,
      a * e - b * d,
    ].map((v) => v / det);
  },
  /* rows by columns, both row-major */
  mul = (m: M3, n: M3): M3 =>
    [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map((c) => m[r * 3] * n[c] + m[r * 3 + 1] * n[3 + c] + m[r * 3 + 2] * n[6 + c]),
    ),
  /* from the x and y of red, green and blue to XYZ, white at D65 */
  xyz = (p: number[]): M3 => {
    const X = (x: number, y: number) => [x / y, 1, (1 - x - y) / y],
      c = [X(p[0], p[1]), X(p[2], p[3]), X(p[4], p[5])],
      m = [0, 1, 2].flatMap((r) => c.map((v) => v[r])),
      w = X(0.3127, 0.329),
      n = inv(m),
      s = [0, 1, 2].map((r) => n[r * 3] * w[0] + n[r * 3 + 1] * w[1] + n[r * 3 + 2] * w[2]);
    return m.map((v, i) => v * s[i % 3]);
  },
  P22 = [0.9, 0.055, 0.02, 0.17, 0.95, 0.1, 0.03, 0.05, 1.04],
  toP3 = inv(xyz([0.68, 0.32, 0.265, 0.69, 0.15, 0.06])),
  phosphors = (p: number[]): M3 => {
    const m = mul(toP3, xyz(p)),
      white = [1.1, 1.055, 1.16];
    /* column-major, as P22 is */
    return [0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => m[r * 3 + c] * white[r]));
  },
  PRIM: Record<Settings['prim'], M3> = {
    p22: P22,
    ntsc: phosphors([0.67, 0.33, 0.21, 0.71, 0.14, 0.08]),
    ebu: phosphors([0.64, 0.33, 0.29, 0.6, 0.15, 0.06]),
    smptec: phosphors([0.63, 0.34, 0.31, 0.595, 0.155, 0.07]),
  };
const hsl = (h: number): Vec3 => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.pow(0.52 - 0.48 * Math.max(-1, Math.min(k - 3, 9 - k, 1)), 2.2);
  };
  return [f(0), f(8), f(4)];
};
const sst = (a: number, b: number, x: number) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export class Tube {
  cv: HTMLCanvasElement;
  comp: Computer;
  P: Settings;
  gl: WebGL2RenderingContext;
  p3 = false;
  vao: WebGLVertexArrayObject;
  pr: Record<PassName, Pass>;

  /* fixed textures */
  tNoise!: Tex;
  /* what the computer has just played, as a strip */
  tAud: Tex;
  aud = new Float32Array(2048);
  /* samples a second in aud, or 0 before any sound; main.ts fills both once the sound is on */
  audR = 0;
  tBurn: Tex;
  /* signal: source, composite, decoded, spots at the centre and in the corners */
  tSrc: Tex | undefined;
  tEnc: Tex | undefined;
  tDec: Tex | undefined;
  tS0: Tex | undefined;
  tS1: Tex | undefined;
  fEnc: Fbo | undefined;
  fDec: Fbo | undefined;
  fSpot: Fbo | undefined;
  /* screen size: phosphor and afterglow (two each, swapped), light, blur pyramid, marks on the glass */
  S!: [Tex, Tex];
  Af!: [Tex, Tex];
  L!: Tex;
  pyr!: Tex;
  lv = 0;
  mk!: Tex;
  ax!: Tex;
  /* halation ring */
  hal!: Tex;
  fHal!: Fbo;
  /* the picture as it leaves the glass, and the small copy of the scene for the light meter */
  scn!: Tex;
  mtr!: Tex;
  lvM = 0;
  fPh!: Fbo[];
  fPy!: Fbo[];
  fMk!: Fbo;
  fScn!: Fbo;
  /* the scene, before the camera */
  s3!: Tex;
  fS3!: Fbo;
  /* how far each point of it is; at half its size with its blur, the reach of what is in front
     (two, for two steps), and what the lens blurs behind and in front of the focus */
  dep!: Tex;
  half!: Tex;
  fHalf!: Fbo;
  til!: [Tex, Tex];
  fTil!: [Fbo, Fbo];
  bok!: [Tex, Tex];
  fBok!: Fbo;
  /* the largest blur, in pixels at half the size: also the side of a tile */
  most = 8;
  solid: Solid | null = null;
  fMtr!: Fbo;
  /* light meter: two single pixels, swapped */
  met: [Tex, Tex];
  fMet: [Fbo, Fbo];
  mflip: 0 | 1 = 0;
  scr: Tex[] = [];
  sf: Fbo[] = [];

  /* CSS size and rendered size */
  cw = 0;
  ch = 0;
  w = 0;
  h = 0;
  scale = 1;
  view: View = { x: 0, y: 0, s: 0.004 };
  /* where the camera stands, in degrees, on its way to where the settings put it, and where it
     stood when the last picture was drawn */
  yaw = 0;
  pitch = 0;
  stood: Vec2 = [0, 0];
  pview: PixelView | null = null;
  mode: 'desk' | 'monitor' | 'glass' | 'free' = 'monitor';
  /* the button of the tower that is held down */
  finger: Button | null = null;
  marksDirty = true;
  flip: 0 | 1 = 0;

  /* clocks: fields drawn, seconds, display rate, field rate, recent frame times */
  fields = 0;
  time = 0;
  hz = 60;
  F = 0;
  dts: number[] = [];
  scanV = 0;
  /* vertical hold: position, and whether it just went round */
  roll = 0;
  rolled = false;

  st: TubeState = { hv: 0, beam: 0, avg: 0.05, noise: 0, roll: 0, slow: 1, pow: 0, arc: 0 };
  on = false;
  /* seconds since the switch, and the levels when it went off */
  pt = 99;
  off0 = { hv: 0, beam: 0 };
  /* how warm the cathodes still were at the last switch-on, whether a picture has shown since, and
     what makes this start unlike the others */
  left = 0;
  lit = false;
  seed = 0;
  ledV = 0;
  /* the lights of the modem, then those of the tower: how bright each is */
  dotV: number[] = [];
  degT = 99;
  /* arcs: count, strength, height, seconds since the last */
  arcs = 0;
  arcA = 0;
  arcV = 0.5;
  arcLast = 9;
  /* loose connection: count, seconds left, level, seconds a tap has bought */
  cuts = 0;
  cut = 0;
  cutV = 1;
  good = 0;
  /* seconds since the case was last knocked, and since the signal last changed its timing */
  tapT = 9;
  syncT = 9;
  /* the person asked for less motion: the camera stays on its tripod */
  still = false;
  /* a fade from the picture of before: that picture, what is left of it (1 to 0), its length
     in seconds, and what the camera pass was last given, to take the picture again */
  old: Tex | null = null;
  fOld: Fbo | null = null;
  xf = 0;
  xfT = 0.4;
  camU: Record<string, Uniform> | null = null;
  /* burn-in as it stands, 0 to 255, and the seconds of picture not yet added to it */
  burnD = new Float32Array(640 * 200);
  burnT = 0;
  /* magnet, and what it leaves behind: x, y, strength */
  mag: Vec3 = [0, 0, 0];
  res: Vec3 = [0, 0, 0];

  /* the source picture: uploaded, brightness of each line, average colour */
  srcOk = false;
  /* the picture changed while the tape was paused */
  held = false;
  rows = new Float32Array(200);
  srcAvg: Vec3 = [0, 0, 0];

  constructor(cv: HTMLCanvasElement, comp: Computer, P: Settings) {
    this.cv = cv;
    this.comp = comp;
    this.P = P;
    const gl = cv.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw Error('This page needs WebGL 2, which this browser has not made available.');
    this.gl = gl;
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    )
      throw Error(
        'This graphics driver cannot draw to floating-point textures, which the phosphor simulation needs.',
      );
    try {
      if (matchMedia('(color-gamut:p3)').matches && 'drawingBufferColorSpace' in gl) {
        gl.drawingBufferColorSpace = 'display-p3';
        this.p3 = gl.drawingBufferColorSpace === 'display-p3';
      }
    } catch {}
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DITHER);
    const head = this.p3
      ? COMMON
      : COMMON.replace('#version 300 es\n', '#version 300 es\n#define SRGB\n');
    const sources: Record<PassName, string> = {
      enc: COMMON + ENC,
      dec: COMMON + DEC,
      spot: COMMON + SPOT,
      phos: COMMON + GLASS + PHOS,
      down: COMMON + DOWN,
      hal: COMMON + HAL,
      mrk: COMMON + GLASS + ROOM_GLSL + MARKS_GLSL,
      fin: COMMON + GLASS + PYR + FINAL,
      mtr: COMMON + MTR,
      met: COMMON + FOCUS + MET,
      coc: COMMON + FOCUS + COC,
      til: COMMON + TIL,
      bok: COMMON + BOK,
      cam: head + PYR + FOCUS + CAM,
      old: COMMON + OLD,
    };
    this.pr = Object.fromEntries(PASSES.map((k) => [k, this.prog(sources[k], k)])) as Record<
      PassName,
      Pass
    >;
    this.noise();
    this.tBurn = this.tex(640, 200, gl.R8, gl.LINEAR);
    this.burnDefault();
    this.tAud = this.tex(2048, 1, gl.R16F, gl.LINEAR);
    this.met = [this.tex(1, 1, gl.RGBA16F, gl.NEAREST), this.tex(1, 1, gl.RGBA16F, gl.NEAREST)];
    this.fMet = [this.fbo([this.met[0]]), this.fbo([this.met[1]])];
    for (const f of this.fMet) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }
  prog(fs: string, name: string): Pass {
    const gl = this.gl,
      p = gl.createProgram(),
      shaders: WebGLShader[] = [];
    for (const [t, s] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const h = gl.createShader(t)!;
      gl.shaderSource(h, s);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw Error('Shader ' + name + ': ' + gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
      shaders.push(h);
    }
    gl.linkProgram(p);
    for (const h of shaders) {
      gl.detachShader(p, h);
      gl.deleteShader(h);
    }
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw Error('Link ' + name + ': ' + gl.getProgramInfoLog(p));
    const u: Pass['u'] = [],
      n: number = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    let unit = 0;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i)!,
        l = gl.getUniformLocation(p, a.name);
      u.push([a.name, a.type, l, a.type === gl.SAMPLER_2D ? unit++ : 0]);
    }
    return { p, u };
  }
  tex(w: number, h: number, f: GLenum, flt: GLenum, lv = 1): Tex {
    const gl = this.gl,
      t = Object.assign(gl.createTexture(), { w, h });
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, lv, f, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, lv > 1 ? gl.LINEAR_MIPMAP_LINEAR : flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, flt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  fbo(ts: Tex[], lv = 0): Fbo {
    const gl = this.gl,
      f = Object.assign(gl.createFramebuffer(), {
        w: Math.max(1, ts[0].w >> lv),
        h: Math.max(1, ts[0].h >> lv),
      });
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    ts.forEach((t, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, lv),
    );
    gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return f;
  }
  noise(): void {
    const gl = this.gl,
      n = 256,
      d = new Uint8Array(n * n * 4),
      val = (per: number, sd: number) => {
        const r = ((s: number) => () => {
            s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0;
            return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
          })(sd),
          g = Float32Array.from({ length: per * per }, r),
          o = new Float32Array(n * n);
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++) {
            const X = (x / n) * per,
              Y = (y / n) * per,
              i = X | 0,
              j = Y | 0;
            let u = X - i,
              v = Y - j;
            u = u * u * (3 - 2 * u);
            v = v * v * (3 - 2 * v);
            const a = g[j * per + i],
              b = g[j * per + ((i + 1) % per)],
              c = g[((j + 1) % per) * per + i],
              e = g[((j + 1) % per) * per + ((i + 1) % per)];
            o[y * n + x] = (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v;
          }
        return o;
      };
    const L = [4, 8, 16, 32, 64, 128].map((p, i) => val(p, p * 31 + 7)),
      W = [0.36, 0.25, 0.17, 0.11, 0.07, 0.04],
      G = val(128, 991),
      B = val(64, 443);
    for (let i = 0; i < n * n; i++) {
      let r = 0;
      L.forEach((l, k) => (r += l[i] * W[k]));
      r = (r - 0.5) * 1.7 + 0.5;
      d[i * 4] = Math.max(0, Math.min(255, r * 255));
      d[i * 4 + 1] = G[i] * 255;
      d[i * 4 + 2] = B[i] * 255;
      d[i * 4 + 3] = 255;
    }
    this.tNoise = this.tex(n, n, gl.RGBA8, gl.LINEAR, 9);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, d);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }
  burnSet(f: (x: number, y: number) => number): void {
    const gl = this.gl,
      d = new Uint8Array(640 * 200);
    for (let y = 0; y < 200; y++) for (let x = 0; x < 640; x++) d[y * 640 + x] = f(x, y);
    const o = new Uint8Array(640 * 200);
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 640; x++) {
        let s = 0;
        for (let k = -1; k <= 1; k++) {
          const X = Math.max(0, Math.min(639, x + k));
          s +=
            d[y * 640 + X] * 2 +
            d[Math.max(0, y - 1) * 640 + X] * 0.5 +
            d[Math.min(199, y + 1) * 640 + X] * 0.5;
        }
        o[y * 640 + x] = s / 9;
      }
    this.burnD.set(o);
    gl.bindTexture(gl.TEXTURE_2D, this.tBurn);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 640, 200, gl.RED, gl.UNSIGNED_BYTE, o);
  }
  burnDefault(): void {
    const T = [
      '  WAREHOUSE 4   STOCK CONTROL                                    TERMINAL 07',
      '',
      '  ITEM      DESCRIPTION                 ON HAND   ON ORDER   LOCATION',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '  COMMAND:',
      '',
      '  F1 HELP    F2 FIND    F3 NEXT    F4 PRINT    F8 UPDATE    F10 SIGN OFF',
      '',
    ];
    this.burnSet((x, y) => {
      const r = y >> 3,
        c = x >> 3,
        l = T[r] || '',
        g = GL8.get(l.charCodeAt(c) || 32);
      let v = g ? (g[y & 7] >> (7 - (x & 7))) & 1 : 0;
      if (r === 0 || r === 22) v = v ? 0.15 : 1;
      if ((r === 3 || r === 19) && (y & 7) === 4) v = 1;
      if (r > 3 && r < 19 && c > 2 && c < 72 && r % 2 === 0) {
        const q = GL8.get(48 + ((c * 7 + r * 3) % 10))!;
        if ((c > 1 && c < 9) || (c > 40 && c < 46) || (c > 50 && c < 54))
          v = Math.max(v, ((q[y & 7] >> (7 - (x & 7))) & 1) * 0.32);
      }
      return v * 255;
    });
  }
  burnNow(): void {
    const { W, H, px } = this.comp;
    this.burnSet((x, y) => {
      const o = ((((y * H) / 200) | 0) * W + (((x * W) / 640) | 0)) * 4;
      return px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11;
    });
  }
  /* the print on the case has to be made again: its font has just loaded */
  reprint(): void {
    if (!this.solid) return;
    this.solid.printed = this.solid.key = '';
    this.solid.decor.reprint();
  }
  sizeSig(): void {
    const gl = this.gl,
      { W, H } = this.comp,
      F = gl.RGBA16F;
    if (gl.isContextLost()) return;
    /* deleting nothing is allowed, for the first time */
    for (const t of [this.tSrc, this.tEnc, this.tDec, this.tS0, this.tS1])
      gl.deleteTexture(t ?? null);
    for (const f of [this.fEnc, this.fDec, this.fSpot]) gl.deleteFramebuffer(f ?? null);
    this.tSrc = this.tex(W, H, gl.RGBA8, gl.NEAREST);
    this.tEnc = this.tex(SIGW, H, F, gl.NEAREST);
    this.tDec = this.tex(SIGW, H, F, gl.LINEAR);
    this.tS0 = this.tex(SIGW, H, F, gl.LINEAR);
    this.tS1 = this.tex(SIGW, H, F, gl.LINEAR);
    this.fEnc = this.fbo([this.tEnc]);
    this.fDec = this.fbo([this.tDec]);
    this.fSpot = this.fbo([this.tS0, this.tS1]);
    this.rows = new Float32Array(H);
    this.srcOk = false;
    this.comp.size = false;
  }
  resize(cw: number, ch: number, dpr: number): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    const cap = Math.min(
        4096,
        gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
      ),
      k = dpr * this.P.res * this.scale;
    let w = Math.max(16, Math.round(cw * k)),
      h = Math.max(16, Math.round(ch * k));
    if (w > cap || h > cap) {
      const s = cap / Math.max(w, h);
      w = Math.max(16, Math.round(w * s));
      h = Math.max(16, Math.round(h * s));
    }
    this.cw = cw;
    this.ch = ch;
    if (w === this.w && h === this.h) {
      return;
    }
    this.w = this.cv.width = w;
    this.h = this.cv.height = h;
    const F = gl.RGBA16F;
    for (const t of this.scr) gl.deleteTexture(t);
    for (const f of this.sf) gl.deleteFramebuffer(f);
    const T = (lv = 1, a = w, b = h, flt: GLenum = gl.LINEAR) => this.tex(a, b, F, flt, lv);
    this.S = [T(), T()];
    this.Af = [T(), T()];
    this.L = T();
    const pw = (w + 1) >> 1,
      ph = (h + 1) >> 1;
    this.lv = Math.max(2, Math.min(9, Math.floor(Math.log2(Math.min(pw, ph))) - 1));
    this.pyr = T(this.lv, pw, ph);
    this.mk = T(1, w, h, gl.NEAREST);
    this.ax = T(1, w, h, gl.NEAREST);
    this.hal = T(1, Math.ceil(w / 4), Math.ceil(h / 4));
    this.fHal = this.fbo([this.hal]);
    this.scn = T();
    this.s3 = T();
    this.dep = this.tex(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
    this.half = T(4, pw, ph);
    this.bok = [T(1, pw, ph), T(1, pw, ph)];
    this.most = Math.max(8, Math.ceil(ph / 25));
    const tiles = () => T(1, Math.ceil(pw / this.most), Math.ceil(ph / this.most));
    this.til = [tiles(), tiles()];
    this.fHalf = this.fbo([this.half]);
    this.fBok = this.fbo(this.bok);
    this.fTil = [this.fbo([this.til[0]]), this.fbo([this.til[1]])];
    const mw = Math.ceil(w / 8),
      mh = Math.ceil(h / 8);
    this.lvM = 1 + Math.floor(Math.log2(Math.max(mw, mh)));
    this.mtr = T(this.lvM, mw, mh);
    this.fPh = [0, 1].map((i) => this.fbo([this.S[i], this.Af[i], this.L]));
    this.fPy = [...Array(this.lv)].map((_, i) => this.fbo([this.pyr], i));
    this.fMk = this.fbo([this.mk, this.ax]);
    this.fScn = this.fbo([this.scn]);
    this.fS3 = this.fbo([this.s3]);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.dep, 0);
    this.fMtr = this.fbo([this.mtr]);
    this.scr = [
      ...this.S,
      ...this.Af,
      this.L,
      this.pyr,
      this.mk,
      this.ax,
      this.hal,
      this.scn,
      this.s3,
      this.mtr,
      this.dep,
      this.half,
      ...this.til,
      ...this.bok,
    ];
    this.sf = [
      ...this.fPh,
      ...this.fPy,
      this.fMk,
      this.fHal,
      this.fScn,
      this.fS3,
      this.fMtr,
      this.fHalf,
      this.fBok,
      ...this.fTil,
    ];
    for (const f of this.fPh) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.marksDirty = true;
    this.pview = null;
    this.camU = null;
    this.xf = 0;
    if (this.old) gl.deleteTexture(this.old);
    if (this.fOld) gl.deleteFramebuffer(this.fOld);
    this.old = this.fOld = null;
  }
  /* Keeps the picture as it is now, to fade from it to whatever the settings become. Call it
     before changing them. */
  fade(sec = 0.4): void {
    if (!this.camU) return;
    if (!this.old) {
      this.old = this.tex(this.w, this.h, this.gl.RGBA8, this.gl.NEAREST);
      this.fOld = this.fbo([this.old]);
    }
    this.draw('cam', this.fOld, this.camU);
    this.xf = 1;
    this.xfT = sec;
  }
  /* the whole set, its glass, or all that is on the desk, in the frame, from where the settings
     put the camera */
  fit(mode = this.mode): View {
    const w = this.cw,
      h = this.ch,
      b = 48;
    if (mode === 'glass') return { x: 0, y: 0, s: Math.max(2.6 / w, 1.965 / h) };
    const { camYaw: yaw, camPitch: pitch } = this.P,
      now = caseOf(this.P),
      desk = mode === 'desk' ? around(this.P) : null,
      /* a little more of the room */
      more = desk ? 0.7 : 0,
      above = desk ? 0 : (now.above ?? 0),
      depth = desk ? 3.3 : now.depth,
      [cx, cy, bw, bh] = desk
        ? [
            (desk.x[0] + desk.x[1]) / 2,
            (desk.top + now.floor) / 2,
            (desk.x[1] - desk.x[0]) / 2,
            (desk.top - now.floor) / 2,
          ]
        : now.box,
      /* for a set this large: tube units per pixel, and how far above the middle of the page it
         sits, to leave room for the buttons. In front of it there is enough of the desk to see
         the screen mirrored there. */
      frame = (W: number, H: number) => ({
        s: Math.max((W + 0.3) / w, (H + 1.2 + more) / (h - b)),
        lift: (b / 2) * Math.max((W + 0.3) / w, (H + 1.28 + more) / (h - b)),
      }),
      W = 2 * bw,
      H = 2 * bh + above,
      flat = frame(W, H),
      front: View = { x: cx, y: cy + above / 2 - 0.31 - flat.lift, s: flat.s };
    if (!yaw && !pitch) return front;
    /* From elsewhere the sides or the top show too. Aim and step back until the corners of the
       case are framed as those of its front are, seen from the front. */
    const corners: Vec3[] = [];
    for (const i of [-1, 1]) {
      for (const j of [-1, 1])
        for (const z of [0, -depth]) corners.push([cx + i * bw, cy + j * bh, z]);
      if (above) corners.push([cx + i * bw * 0.6, cy + bh + above, -0.75]);
    }
    const seen = (v: View, yaw: number, pitch: number) => {
        const { at, axes, far } = this.eye(v, yaw, pitch),
          q = corners.map((c) => {
            const [x, y, z] = axes.map((a) => a.reduce((n, k, i) => n + k * (c[i] - at[i]), 0));
            return [(x * far) / z, (y * far) / z];
          }),
          [x, y] = [0, 1].map((i) => q.map((c) => c[i])),
          [l, r, d, u] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
        return { x: (l + r) / 2, y: (d + u) / 2, w: r - l, h: u - d };
      },
      ref = seen(front, 0, 0),
      v = { ...front };
    for (let i = 0; i < 12; i++) {
      const n = seen(v, yaw, pitch),
        to = frame((W * n.w) / ref.w, (H * n.h) / ref.h);
      v.x += (n.x - ref.x) / Math.cos(yaw * RAD);
      v.y += (n.y - ref.y - to.lift + flat.lift) / Math.cos(pitch * RAD);
      v.s = to.s;
    }
    return v;
  }
  /* The camera of scene.ts: where it stands, its axes (right, up, forward), and how far it is
     from the glass it aims at. The angles are in degrees. */
  eye(v: View, yaw: number, pitch: number): { at: Vec3; axes: [Vec3, Vec3, Vec3]; far: number } {
    const [sy, cy, sp, cp] = [
        Math.sin(yaw * RAD),
        Math.cos(yaw * RAD),
        Math.sin(pitch * RAD),
        Math.cos(pitch * RAD),
      ],
      far = (v.s * this.ch * 0.5) / TANF,
      z = this.zGlass(Math.max(-A, Math.min(A, v.x)), Math.max(-1, Math.min(1, v.y)));
    return {
      at: [v.x + sy * cp * far, v.y + sp * far, z + cy * cp * far],
      axes: [
        [cy, 0, -sy],
        [-sy * sp, cp, -cy * sp],
        [-sy * cp, -sp, -cy * cp],
      ],
      far,
    };
  }
  /* the ray that the camera sends through a point of the page */
  ray(x: number, y: number, v = this.view, yaw = this.yaw, pitch = this.pitch) {
    const { at, axes } = this.eye(v, yaw, pitch),
      [rt, up, f] = axes,
      nx = ((x - this.cw / 2) / (0.5 * this.ch)) * TANF,
      ny = ((this.ch / 2 - y) / (0.5 * this.ch)) * TANF;
    return { at, d: f.map((q, i) => q + rt[i] * nx + up[i] * ny) };
  }
  zGlass(x: number, y: number): number {
    const { curveX, curveY } = this.P;
    return -0.045 - 0.5 * (curveX * 0.56 * x * x + curveY * y * y);
  }
  /* Where a point of the page falls on the tube. It follows the ray that the camera
     of scene.ts sends through that point, to the front of the case or through the glass to
     the phosphor. */
  toTube(x: number, y: number, v = this.view, yaw = this.yaw, pitch = this.pitch): Vec2 {
    const P = this.P,
      [ow, oh] = caseOf(P).outline,
      { at: ro, d } = this.ray(x, y, v, yaw, pitch),
      dl = Math.hypot(d[0], d[1], d[2]);
    let px = 0,
      py = 0,
      z = 0,
      glass = false;
    const dz = Math.min(d[2], -1e-4);
    for (let i = 0; i < 5; i++) {
      const t = (z - ro[2]) / dz;
      px = ro[0] + d[0] * t;
      py = ro[1] + d[1] * t;
      glass = Math.abs(px) < ow && Math.abs(py) < oh;
      z = glass ? this.zGlass(px, py) : 0;
    }
    if (!glass) return [px, py];
    /* the ray bends as it enters the glass and reaches the phosphor a little further on */
    const n = [P.curveX * 0.56 * px, P.curveY * py, 1],
      nl = Math.hypot(n[0], n[1], n[2]),
      c = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / dl / nl,
      eta = 1 / 1.5,
      g = eta * c - Math.sqrt(1 - eta * eta * (1 - c * c)),
      rr = d.map((q, i) => (eta * q) / dl + (g * n[i]) / nl),
      go = P.thick / 105 / Math.max(0.25, -(rr[0] * n[0] + rr[1] * n[1] + rr[2] * n[2]) / nl);
    return [px + rr[0] * go, py + rr[1] * go];
  }
  /* What the flat passes draw for this view: a little more than the camera would see of a flat
     screen, and all that it does see of this one. Close up that is wider, for the phosphor lies
     behind the glass, and off to one side when the camera is.
     kept: what they drew last, while the camera turns. It stays as long as it will do: the
     afterglow is read from it, and would blur if it moved at every picture. */
  flatView(kept: PixelView | null): PixelView {
    const { view: v, w, h, cw, ch } = this,
      tilt = Math.max(Math.abs(this.yaw), Math.abs(this.pitch)),
      lo = [Infinity, Infinity],
      hi = [-Infinity, -Infinity];
    for (const x of [0, cw / 2, cw])
      for (const y of [0, ch / 2, ch])
        this.toTube(x, y).forEach((q, i) => {
          const edge = [1.35, 1.02][i],
            on = Math.max(-edge, Math.min(edge, q));
          lo[i] = Math.min(lo[i], on);
          hi[i] = Math.max(hi[i], on);
        });
    const s = Math.max(
        ((v.s * cw) / w / Math.cos(tilt * RAD)) * 1.06,
        ((hi[0] - lo[0]) / w) * 1.02,
        ((hi[1] - lo[1]) / h) * 1.02,
      ),
      half = (s: number) => [(s * w) / 2, (s * h) / 2];
    if (kept && kept.s < s * 1.15 && kept.s > s / 1.15) {
      const r = half(kept.s);
      if (kept.c.every((c, i) => c - r[i] <= lo[i] && c + r[i] >= hi[i])) return kept;
    }
    /* around the middle of the screen, moved no more than it takes */
    const r = half(s),
      mid = (i: number) => Math.max(hi[i] - r[i], Math.min(lo[i] + r[i], 0));
    return { c: [mid(0), mid(1)], s };
  }
  /* From a place in the frame to the same place in the flat picture, both from 0 to 1: the
     perspective of a flat screen that stands where the glass is on average. A matrix, column by
     column. */
  toFlat({ c, s }: PixelView): number[] {
    const { w, h, cw, ch } = this,
      { at, axes } = this.eye(this.view, this.yaw, this.pitch),
      z = this.zGlass(0.7, 0.5) - at[2],
      /* the ray through (u, v) is u * a + v * b + d */
      a = axes[0].map((q) => (q * 2 * TANF * cw) / ch),
      b = axes[1].map((q) => q * 2 * TANF),
      d = axes[2].map((q, i) => q - a[i] / 2 - b[i] / 2);
    return [a, b, d].flatMap((r) => [
      -(at[0] - c[0]) * (r[2] / (s * w)) - (r[0] * z) / (s * w) - 0.5 * r[2],
      -(at[1] - c[1]) * (r[2] / (s * h)) - (r[1] * z) / (s * h) - 0.5 * r[2],
      -r[2],
    ]);
  }
  /* fb: null draws on the canvas, whose size is then vp */
  draw(name: PassName, fb: Fbo | null, U: Record<string, Uniform>, vp?: Vec2): void {
    const gl = this.gl,
      { p, u } = this.pr[name];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const [vw, vh] = vp ?? [fb!.w, fb!.h];
    gl.viewport(0, 0, vw, vh);
    for (const [n, t, l, un] of u) {
      /* p_name is the setting of that name */
      const v: Uniform | undefined =
        U[n] ?? (n.startsWith('p_') ? Number(this.P[n.slice(2) as SettingId]) : undefined);
      if (v === undefined) throw Error('uniform ' + n);
      switch (t) {
        case gl.FLOAT:
          gl.uniform1f(l, v as number);
          break;
        case gl.INT:
          gl.uniform1i(l, v as number);
          break;
        case gl.FLOAT_VEC2:
          gl.uniform2fv(l, v as number[]);
          break;
        case gl.INT_VEC2:
          gl.uniform2iv(l, v as number[]);
          break;
        case gl.FLOAT_VEC3:
          gl.uniform3fv(l, v as number[]);
          break;
        case gl.FLOAT_VEC4:
          gl.uniform4fv(l, v as number[]);
          break;
        case gl.FLOAT_MAT3:
          gl.uniformMatrix3fv(l, false, v as number[]);
          break;
        case gl.SAMPLER_2D:
          gl.activeTexture(gl.TEXTURE0 + un);
          gl.bindTexture(gl.TEXTURE_2D, v as Tex);
          gl.uniform1i(l, un);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* the scene, into fS3; the bench times this as it times draw() */
  draw3(shot: Shot): void {
    this.solid ??= new Solid(this.gl, this.tNoise);
    if (this.solid.scn.sourceTexture !== this.scn)
      this.solid.resize(this.w, this.h, this.scn, this.pyr);
    this.solid.draw(this.fS3, shot);
    this.gl.bindVertexArray(this.vao);
  }
  power(on: boolean): void {
    if (on === this.on) return;
    if (on) this.left *= Math.exp(-this.pt / 6);
    else this.left = Math.min(1, this.left + this.pt / this.P.warm);
    this.lit = false;
    this.seed = (this.seed + 1 + performance.now()) % 997;
    this.on = on;
    this.pt = 0;
    this.off0 = { hv: this.st.hv, beam: this.st.beam };
  }
  degauss(): void {
    this.degT = 0;
  }
  /* The signal changed its timing, as it does when the computer changes video mode: the set
     loses its lock, the picture jumps and slides back into place. */
  resync(): void {
    if (!this.on) return;
    this.syncT = 0;
    this.roll = 0.28 + 0.3 * Math.random();
  }
  /* A knock on the case. The picture shakes, and a loose connection moves: one that was open
     closes, and stays closed for a while; one that was closed may open. */
  tap(): void {
    this.tapT = 0;
    if (this.P.cut <= 0) return;
    if (!this.cut && Math.random() < 0.3) {
      this.cut = 0.15 + Math.random() * 0.4;
      this.cuts++;
    } else {
      this.cut = 0;
      this.good = 5 + Math.random() * 10;
    }
  }
  /* what is on the screen wears the phosphor a little more */
  wearIn(sec: number): void {
    const { W, H, px } = this.comp,
      gl = this.gl,
      d = this.burnD,
      /* a white picture takes forty seconds at full speed */
      k = (this.P.burnRate ** 2 * sec * 255) / 40,
      o = new Uint8Array(640 * 200);
    for (let y = 0; y < 200; y++) {
      const row = ((y * H) / 200) | 0;
      for (let x = 0; x < 640; x++) {
        const i = (row * W + (((x * W) / 640) | 0)) * 4,
          v = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255,
          j = y * 640 + x;
        /* the beam current, not the signal: the gun is far from linear */
        o[j] = d[j] = Math.min(255, d[j] + v * v * k);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tBurn);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 640, 200, gl.RED, gl.UNSIGNED_BYTE, o);
  }
  /* what the light meter holds: exposure, level of the highlights, mean level */
  meter(): [exposure: number, highlights: number, mean: number] {
    const gl = this.gl,
      a = new Float32Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMet[this.mflip]);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, a);
    return [a[0], a[1], a[2]];
  }
  /* one display frame; dt in real seconds */
  frame(dt: number, changed: boolean): void {
    const gl = this.gl,
      P = this.P,
      st = this.st,
      c = this.comp;
    if (gl.isContextLost()) return;
    dt = Math.max(1e-6, dt);
    if (c.size) this.sizeSig();
    /* made by sizeSig(), which the first frame always runs */
    const tSrc = this.tSrc!,
      tEnc = this.tEnc!,
      tDec = this.tDec!,
      tS0 = this.tS0!,
      tS1 = this.tS1!;
    this.time += dt;
    const T = this.time;
    /* supplies: heater, high voltage, deflection */
    this.pt += dt;
    const how = { k: P.strike, safe: P.safe, seed: this.seed },
      sup = this.on ? rising(this.pt, P.warm, this.left, how) : falling(this.pt, this.off0, how);
    let { hs, vs, defoc } = sup;
    st.pow = this.on ? 1 : 0;
    st.hv = sup.hv;
    st.beam = sup.beam;
    /* a cold set: until it has warmed through, the guns are out of balance, the focus is soft
       and the picture a little too large */
    const drift = this.on ? P.cold * Math.exp(-this.pt / (15 + 3 * P.warm)) : 0;
    hs *= 1 + 0.035 * drift;
    vs *= 1 + 0.035 * drift;
    defoc *= 1 + 0.7 * drift;
    this.tapT += dt;
    this.syncT += dt;
    const knock = this.tapT < 0.7 ? Math.exp(-this.tapT / 0.12) * (P.safe ? 0.5 : 1) : 0;
    this.ledV += ((this.on ? 1 : 0) - this.ledV) * Math.min(1, dt * 9);
    const { lamps, leds } = this.comp;
    /* the first two of the tower follow its supply, as the one of the monitor does; what blinks
       with the data is quicker */
    this.dotV = [...lamps, ...leds].map((v, i) => {
      const was = this.dotV[i] ?? 0,
        slow = i === lamps.length || i === lamps.length + 1;
      return was + ((v ? 1 : 0) - was) * Math.min(1, dt * (slow ? 9 : 45));
    });
    this.degT += dt;
    const deg =
      this.degT < 1.7
        ? Math.exp(-this.degT / 0.3) * Math.min(1, this.degT * 30) * (P.safe ? 0.6 : 1)
        : 0;
    if (this.degT < 1.7) this.res[2] *= Math.exp(-dt * 5);
    /* faults */
    let fl =
      0.5 * Math.sin(T * 31.7 + 3 * Math.sin(T * 2.3)) +
      0.35 * Math.sin(T * 73.1) +
      0.8 * Math.max(0, Math.sin(T * 0.83) * Math.sin(T * 2.17) * Math.sin(T * 5.9) - 0.25);
    fl = 1 - P.flick * (P.safe ? 0.12 : 0.62) * Math.max(-0.4, fl);
    /* a cracked solder joint: the picture cuts in and out */
    this.cut = Math.max(0, this.cut - dt);
    this.good = Math.max(0, this.good - dt);
    if (P.cut > 0 && !this.cut && !this.good && Math.random() < dt * P.cut * P.cut * 2.2) {
      this.cut = 0.04 + Math.random() * 0.35 * P.cut;
      this.cuts++;
    }
    this.cutV +=
      ((this.cut ? (P.safe ? 0.45 : 0.03) : 1) - this.cutV) * Math.min(1, dt * (P.safe ? 9 : 45));
    const blk = this.cutV;
    const boun =
      P.bounce *
        0.05 *
        (Math.sin(T * 2.1) * Math.sin(T * 0.7) +
          0.6 * Math.max(0, Math.sin(T * 1.3 + 2 * Math.sin(T * 0.31)) - 0.85) * Math.sin(T * 22)) +
      knock * 0.014 * Math.sin(this.tapT * 70) +
      /* the line oscillator hunting for its lock */
      (this.syncT < 0.5 ? 0.05 * Math.exp(-this.syncT / 0.09) * Math.cos(this.syncT * 55) : 0);
    this.arcLast += dt;
    if (P.arc > 0 && st.hv > 0.8 && Math.random() < dt * (P.arc * P.arc * 5 + P.arc * 0.4)) {
      this.arcs++;
      this.arcA = !P.safe || this.arcLast > 0.5 ? 0.4 + 0.6 * Math.random() : 0.12;
      if (P.safe) this.arcA *= 0.5;
      this.arcLast = 0;
      this.arcV = Math.random();
    }
    if (sup.snap && this.arcLast > 0.05) {
      this.arcs++;
      this.arcLast = 0;
      this.arcA = Math.max(this.arcA, (P.safe ? 0.12 : 0.35) * sup.snap);
      this.arcV = dice(this.arcs, this.seed);
    }
    this.arcA *= Math.exp(-dt / 0.065);
    const arc = this.arcA < 0.004 ? 0 : this.arcA;
    /* a channel scrambled by hiding its sync rolls as if the hold were off */
    const vh = P.scram === 'sync' && P.conn !== 'rgb' ? Math.max(P.vhold, 0.32) : P.vhold;
    const sp =
      vh > 0
        ? Math.min(P.safe ? 0.55 : 9, vh * vh * 5 + vh * 0.5) *
          (1 + 0.5 * Math.sin(T * 0.7) + 0.3 * Math.sin(T * 1.9)) *
          (0.3 + 1.2 * Math.abs(Math.sin(Math.PI * this.roll)))
        : 0;
    /* the first light finds the picture out of step: it slides into place */
    if (this.on && !this.lit && st.beam > 0.004) {
      this.lit = true;
      if (P.strike > 0 && this.pt < 2 * P.warm) {
        this.syncT = 0;
        this.roll = P.strike * (0.2 + 0.5 * dice(0, this.seed));
      }
    }
    const r0 = this.roll;
    this.roll = (this.roll + (sp * dt) / Math.max(1, P.slow)) % 1;
    if (vh === 0 && this.roll) {
      this.roll =
        this.roll > 0.5 ? Math.min(1, this.roll + dt * 1.5) % 1 : Math.max(0, this.roll - dt * 1.5);
    }
    this.rolled = this.roll < r0 - 0.5;
    /* a tape, and what its transport is doing; none of it shows on RGB */
    const wired = P.conn !== 'rgb',
      vcr = wired ? P.vcr : 'play',
      gen = wired ? P.gen : 0,
      /* copy protection: the gain sinks and recovers, every five seconds or so */
      wave = wired && P.guard > 0 ? (0.5 - 0.5 * Math.cos(T * 1.3)) ** 2 : 0,
      pump = 1 - P.guard * (P.safe ? 0.35 : 0.62) * wave;
    /* source picture: a paused tape keeps the one it has */
    if (vcr === 'pause' && this.srcOk) this.held = true;
    else if (changed || !this.srcOk || this.held) {
      this.held = false;
      gl.bindTexture(gl.TEXTURE_2D, tSrc);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, c.W, c.H, gl.RGBA, gl.UNSIGNED_BYTE, c.px);
      this.srcOk = true;
      const a = [0, 0, 0];
      for (let y = 0; y < c.H; y++) {
        let s = 0;
        for (let x = 0, o = y * c.W * 4; x < c.W; x += 2, o += 8) {
          const R = c.px[o],
            G = c.px[o + 1],
            B = c.px[o + 2];
          s += R * 0.3 + G * 0.59 + B * 0.11;
          a[0] += R * R;
          a[1] += G * G;
          a[2] += B * B;
        }
        this.rows[y] = s / (c.W / 2) / 255;
      }
      const mean = (v: number) => v / ((c.W * c.H) / 2) / 65025;
      this.srcAvg = [mean(a[0]), mean(a[1]), mean(a[2])];
    }
    if (P.burnRate > 0 && st.beam > 0.5 && (this.burnT += dt) >= 0.5) {
      this.wearIn(this.burnT);
      this.burnT = 0;
    }
    const mono = P.phos === 'colour' ? 0 : 1,
      /* the gun that is stuck on, if any */
      si = ['r', 'g', 'b'].indexOf(P.stuck),
      av = this.srcAvg,
      lum =
        (av[0] * 0.3 + av[1] * 0.59 + av[2] * 0.11) * P.contrast ** 2 +
        Math.max(0, P.bright) * 0.4 +
        (si < 0 ? 0 : mono ? 1 : 0.33);
    st.avg += (lum * st.beam - st.avg) * Math.min(1, dt * 9);
    const sag = 1 + P.regul * 0.42 * (st.avg - 0.06) + arc * 0.05 * P.regul;
    const uHs = Math.max(0.004, (P.hsize * (1 - P.hcoll) + 0.004 * P.hcoll) * hs * sag),
      uVs = Math.max(0.004, (P.vsize * (1 - P.collapse) + 0.004) * 1 * vs * sag);
    const conc = Math.min(5, Math.sqrt(Math.max(1, P.vsize / uVs) * Math.max(1, P.hsize / uHs)));
    /* tube clock, locked to the display when the rates nearly divide */
    const slow = Math.max(1, P.slow);
    let F = P.field;
    const n = Math.max(1, Math.round(this.hz / F));
    if (Math.abs(this.hz / n - F) / F < (P.match ? 0.26 : 0.004) && slow === 1) F = this.hz / n;
    this.F = F;
    let d = dt;
    const kf = dt * this.hz;
    if (Math.abs(kf - Math.round(kf)) < 0.35 && Math.round(kf) > 0 && kf < 6)
      d = Math.round(kf) / this.hz;
    const dts = d / slow,
      dT = dts * F,
      T0 = this.fields;
    this.fields += dT;
    const fld = Math.floor(this.fields),
      uT0 = T0 - Math.floor(T0);
    let scan = P.scan * (slow > 1 ? sst(1, 2, slow) : sst(86, 108, this.hz));
    if (slow >= 2 && P.scan > 0) scan = 1;
    if (P.safe && slow > 1 && F / slow > 2.5 && F / slow < 50) scan = Math.min(scan, 0.3);
    this.scanV = scan;
    const ms = P.decay / 1000,
      tau = mono ? [ms, ms, ms] : [ms * 1.6, ms, ms * 0.6];
    for (let i = 0; i < 3; i++) tau[i] = Math.max(tau[i], 4e-5);
    const pk = scan > 0 ? (slow === 1 ? 5 : 2.6) / (1 - Math.exp(-dts / tau[1])) : 1e9;
    const gain = Math.min(1 / dT, pk);
    let fast: number[], sl: number[];
    if (mono) {
      const t =
        P.phos === 'custom' ? [hsl(P.tintHue), hsl(P.tintHue)] : (TINT[P.phos] ?? TINT.green!);
      [fast, sl] = t.map((v) => [0, 1, 2].flatMap(() => v.map((q) => q / 3)));
    } else {
      const k = kelvin(P.temp);
      fast = sl = PRIM[P.prim].map((v, i) => v * k[(i / 3) | 0]);
    }
    st.noise = Math.min(1, P.noise + (P.conn === 'rf' ? 0.02 : 0) + arc * 0.5 + gen * 0.022);
    st.roll = sp;
    st.slow = slow;
    st.arc = arc;
    const g = (fl * conc * blk) / (1 + P.abl * 2.6 * Math.max(0, st.avg - 0.05)),
      gun = mono
        ? [st.beam, st.beam, st.beam].map((v) => v * g * (1 - 0.2 * drift))
        : [
            sup.gun[0] * g * P.gunR * (1 - 0.4 * drift),
            sup.gun[1] * g * P.gunG * (1 - 0.08 * drift),
            sup.gun[2] * g * P.gunB,
          ],
      /* the raster itself, while nothing blanks it */
      bare = sup.glow.map((v) => (mono ? sup.glow[1] : v) * conc * blk),
      flood = si < 0 ? 0 : 1.15 * st.beam * blk,
      wear = mono ? [1, 1, 1] : [1.5, 0.8, 1.1],
      ret = (P.retrace + Math.max(0, P.g2) * 0.7) * st.beam * Math.min(1.4, 1 + P.bright),
      bright = P.bright * 0.3 - 0.012 + P.g2 * 0.13,
      comp = wired ? 1 : 0,
      sv = P.conn === 'svideo' ? 1 : 0,
      comb = wired && !sv && P.std === 'ntsc' ? P.comb : 0;
    /* noise bars: one that trembles in place on pause, five that travel in search */
    const bar: Vec3 =
      vcr === 'pause'
        ? [1, 0.68 + 0.004 * Math.sin(T * 9.1), 0.035]
        : vcr === 'play'
          ? [0, 0, 0]
          : [5, (T * (vcr === 'ff' ? -0.21 : 0.21)) % 1, 0.02];
    if (P.sbar > 0 && wired && this.audR) {
      gl.bindTexture(gl.TEXTURE_2D, this.tAud);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 2048, 1, gl.RED, gl.FLOAT, this.aud);
    }
    const par = fld & 1,
      frm = fld & 0xffff,
      base: Record<string, Uniform> = {
        uPal: P.std === 'pal' ? 1 : 0,
        N: c.H,
        SW: SIGW,
        uTime: T,
        uPar: par,
        uFrame: frm,
        uCyc: 160,
        uComp: comp,
        uNoise: st.noise,
        uMono: mono,
        uArc: arc,
        uArcV: this.arcV,
        uBright: bright,
        uGate: 1,
        uSv: sv,
        uBar: bar,
        /* every copy of a tape wears it as use does, and more */
        p_tape: Math.min(1.6, P.tape + gen * 0.24),
      };
    if (comp > 0)
      this.draw('enc', this.fEnc!, {
        ...base,
        tSrc,
        tAud: this.tAud,
        /* of the strip, how much one field lasts; the newest sound is at its end */
        uAud: this.audR ? ((0.925 / F) * this.audR) / 2048 : 0,
        p_sbar: this.audR ? P.sbar : 0,
      });
    this.draw('dec', this.fDec!, {
      ...base,
      tSrc,
      tEnc,
      uRoll: this.roll,
      uHs,
      uGun: gun,
      uWear: wear.map((v) => v * P.wear),
      uStuck: bare.map((v, i) => Math.max(v, mono || i === si ? flood : 0)),
      uTap: knock,
      uOff: mono ? [0, 0, 0] : [P.offR, P.offG, P.offB].map((v) => v * 0.12),
      uComb: comb,
      uTaps: [comb > 0 ? 28 : -1, gen > 0 ? 28 : -1],
      uRgbTaps: comp < 1 ? 9 : -1,
      uCompTaps: comp > 0 ? 28 : -1,
      uPump: pump,
      uScr: wired ? ['off', 'delay', 'rotate', 'sync'].indexOf(P.scram) : 0,
      /* the scrambling key changes with every field; twice a second is easier on the eyes */
      uKey: P.safe ? Math.floor(T * 2) : frm,
      p_flag: P.flag + P.guard * 0.3 * wave,
      uLp: gen * 5,
      p_sharp: P.sharp * 0.72 ** gen,
      p_ring: P.ring + gen * 0.16,
      p_bleed: Math.min(1, P.bleed + gen * 0.15),
      p_chromaD: P.chromaD + gen * 1.2,
      p_jitter: P.jitter + gen * 0.007 + (vcr === 'play' ? 0 : 0.012),
      /* cheap decks drop most of the colour when the tape is not at playing speed */
      p_sat: P.sat * 0.94 ** gen * (vcr === 'play' ? 1 : vcr === 'pause' ? 0.8 : 0.35),
    });
    const skirt = Math.min(1, P.skirt + P.wear * 0.5);
    const sg = (m: number) =>
      Math.max(0.35, ((P.spot * defoc * Math.sqrt(P.astig) * m) / 105 / (2.6667 * uHs)) * SIGW);
    this.draw('spot', this.fSpot!, {
      SW: SIGW,
      tDec,
      uSig: [sg(1), sg(1 + P.cornerFocus * 2.4)],
      /* a worn gun focuses less well: more of its beam ends up in the skirt */
      p_skirt: skirt,
      uHalo: skirt > 0 ? 9 : -1,
      uStreak: P.streak !== 0 ? 28 : 0,
    });
    /* phosphor surface */
    const v = this.view,
      k = this.w / this.cw,
      { yaw, pitch } = this,
      turning = yaw !== this.stood[0] || pitch !== this.stood[1],
      vw = this.flatView(turning ? this.pview : null),
      pv = this.pview || vw,
      a = this.flip,
      b = a ? 0 : 1;
    this.flip = b;
    this.stood = [yaw, pitch];
    const res: Vec2 = [this.w, this.h];
    /* how much of the screen is phosphor, the rest being black matrix, for each kind of mask */
    const cov = [1, 0.81, 0.66, 0.58][+P.mask];
    this.draw('phos', this.fPh[b], {
      ...base,
      tS0,
      tS1,
      tPrevS: this.S[a],
      tPrevA: this.Af[a],
      tBurn: this.tBurn,
      tNoise: this.tNoise,
      tHeat: this.pyr,
      uLv: this.lv,
      uRes: res,
      uC: vw.c,
      uC0: pv.c,
      uS: vw.s,
      uS0: pv.s,
      uHs,
      uVs,
      uMelt: sup.melt,
      uGain: gain,
      uField: F,
      p_spot: (P.spot * defoc) / Math.sqrt(P.astig),
      /* a worn gun pushed hard throws a wide beam */
      p_grow: P.grow + P.wear * 1.1,
      p_skirt: skirt,
      p_vpos: P.vpos + boun,
      uT0,
      uDT: dT,
      uDt: dts,
      uScan: scan,
      uTa: P.aglowT,
      uDeg: deg,
      uLaceOff: P.lace ? (par ? 0.25 : -0.25) : 0,
      uTau: tau,
      uCov: cov,
      uMag: this.mag,
      uRes2: this.res,
      uFast: fast,
      uSlow: sl,
      /* a gun that is stuck on is not blanked on the way back up either */
      uRet: [0, 1, 2].map(
        (i) => ret + sup.back + (si >= 0 && (mono || i === si) ? 0.75 * st.beam : 0),
      ),
    });
    if (!this.pview || pv.s !== vw.s || pv.c[0] !== vw.c[0] || pv.c[1] !== vw.c[1])
      this.marksDirty = true;
    this.pview = vw;
    /* scattered light */
    this.draw('down', this.fPy[0], { tIn: this.L, uLod: 0, uOut: [this.fPy[0].w, this.fPy[0].h] });
    for (let i = 1; i < this.lv; i++) {
      gl.bindTexture(gl.TEXTURE_2D, this.pyr);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, i - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, i - 1);
      this.draw('down', this.fPy[i], {
        tIn: this.pyr,
        uLod: 0,
        uOut: [this.fPy[i].w, this.fPy[i].h],
      });
    }
    gl.bindTexture(gl.TEXTURE_2D, this.pyr);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, this.lv - 1);
    if (P.halo > 0)
      this.draw('hal', this.fHal, {
        tP: this.pyr,
        uRes: res,
        uOut: [this.fHal.w, this.fHal.h],
        uS: vw.s,
        uLv: this.lv,
      });
    /* The camera focuses on the phosphor. The front of the glass seems two thirds of its
       thickness nearer; a 9 mm lens opening, 2.4 picture heights away, blurs it by this radius:
       nothing from across the room, everything close up. */
    const depth = P.thick / 1.5,
      aim = (v.s * this.ch * 0.5) / TANF,
      away = aim * 105,
      /* a 50 mm lens: 9 mm across at f/5.6. It cannot come as close as its focal length: what
         is nearer than that, it sees from further away, and as if through a smaller opening. */
      radius = ((25.2 / P.fnum) * away) / (away + 50),
      dof = (radius * depth) / Math.max(away - depth, depth) / 105,
      /* That lens in front of the scene, see focus.glsl. Closed all the way it blurs nothing, and
         costs nothing. */
      deep = P.fnum < 22,
      [near, last] = reach(aim),
      focus = {
        tScn: this.s3,
        tDep: this.dep,
        uZ: [1 / near, 1 / near - 1 / last],
        uLens: deep ? ((radius / 105) * this.h * 0.5) / TANF : 0,
        uBack: depth / 105,
        uAim: aim,
      };
    if (this.marksDirty) {
      this.draw('mrk', this.fMk, {
        tNoise: this.tNoise,
        uRes: res,
        uC: vw.c,
        uS: vw.s,
        uDof: dof,
      });
      this.marksDirty = false;
    }
    const pr = PRIM[P.prim],
      tl = mono
        ? fast.slice(0, 3).map((q) => q * 3 * lum)
        : [0, 1, 2].map((i) => Math.max(0, av[0] * pr[i] + av[1] * pr[3 + i] + av[2] * pr[6 + i])),
      avg = tl.map((q, i) => q * st.beam + bare[i] * Math.min(1, uHs * uVs)),
      room = ROOM[P.roomC] || ROOM.neutral;
    this.draw('fin', this.fScn, {
      tL: this.L,
      tP: this.pyr,
      tMarks: this.mk,
      tAux: this.ax,
      tHal: this.hal,
      uRes: res,
      uC: vw.c,
      uS: vw.s,
      uLv: this.lv,
      uAmb: P.ambient,
      uBack: 1 - P.matrix * (1 - cov),
      uAvg: avg,
      uRoom: room,
    });
    this.draw3({
      P,
      c: [v.x, v.y],
      s: v.s / k,
      flat: vw,
      yaw: yaw * RAD,
      pitch: pitch * RAD,
      amb: room.map((q, i) => q * P.ambient + avg[i] * 0.02),
      led: LEDS[P.led].map((q) => q * this.ledV),
      dots: this.dotV,
      front: { on: this.comp.on, turbo: this.comp.turbo, held: this.finger },
      on: this.on,
      room,
      avg,
      bias: hsl(P.biasHue).map((q) => (q * 0.92 + 0.05) * P.bias * 0.15),
      lv: this.lv,
      dof,
      soft: deep ? (0.85 * radius) / away : 0,
      deep,
    });
    /* camera: meter the scene, then expose it */
    this.draw('mtr', this.fMtr, { tScn: this.s3 });
    gl.bindTexture(gl.TEXTURE_2D, this.mtr);
    gl.generateMipmap(gl.TEXTURE_2D);
    const ma = this.mflip,
      mb = ma ? 0 : 1;
    this.mflip = mb;
    /* how much brighter than its own average a spot is while the beam rolls over it */
    const steady = dT * (1 - scan) * gain,
      rolling = scan * gain,
      lit = Math.min(1, dT),
      peakT =
        (lit * (steady + rolling) ** 2 + (1 - lit) * steady ** 2) /
        Math.max(1e-6, steady + lit * rolling);
    /* close up, the mask resolves into dots far brighter than their average: stop down for
       them, as a photographer would, or they wash out to pastel */
    const pxmm = vw.s * 105,
      fine = pxmm / Math.max(P.pitch, P.minPx * pxmm),
      dots = [1, 3.7, 4.54, 5.14][+P.mask],
      str = P.maskStr + (1 - P.maskStr) * sst(0.12, 0.05, fine),
      stop = 1 + 0.8 * str * (dots - 1) * sst(0.3, 0.12, fine) * st.beam;
    this.draw('met', this.fMet[mb], {
      ...focus,
      uRes: res,
      tMtr: this.mtr,
      tPrev: this.met[ma],
      uLvM: this.lvM,
      uExp: P.exposure / stop,
      uDt: dt,
      uPeakT: Math.max(1, peakT),
    });
    if (deep) {
      const { half, til, bok, most } = this;
      this.draw('coc', this.fHalf, { ...focus, tMet: this.met[mb], uMax: most });
      gl.bindTexture(gl.TEXTURE_2D, half);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.draw('til', this.fTil[0], { tIn: half, uN: most, uStep: most, uOff: 0 });
      this.draw('til', this.fTil[1], { tIn: til[0], uN: 5, uStep: 1, uOff: -2 });
      this.draw('bok', this.fBok, {
        tHalf: half,
        tTil: til[1],
        uRes: [bok[0].w, bok[0].h],
        uTile: [til[1].w * most, til[1].h * most],
        uTaps: 48,
      });
    }
    /* what the camera takes for white: set warmer than the scene, it renders it blue */
    const kw = P.wb === 6500 ? [1, 1, 1] : kelvin(P.wb).map((v) => 1 / v),
      km = kw[0] * 0.23 + kw[1] * 0.7 + kw[2] * 0.07,
      /* a slow drift and a faster tremble, in parts of the frame, and a tilt in radians */
      sh = this.still ? 0 : P.shake,
      wob = (a: number, b: number, c: number) =>
        Math.sin(T * a + 1.3) + 0.6 * Math.sin(T * b + 0.4) + 0.25 * Math.sin(T * c);
    this.camU = {
      ...focus,
      tFar: this.bok[0],
      tNear: this.bok[1],
      tMet: this.met[mb],
      tP: this.pyr,
      uRes: res,
      uS: vw.s,
      uLv: this.lv,
      uWide: v.s * this.ch * 0.05,
      uFlat: this.toFlat(vw),
      uFrame: Math.floor(T * 60) & 0xffff,
      uWB: kw.map((v) => v / km),
      /* wide open, a lens darkens its corners */
      uVign: P.vign + 0.35 * Math.min(1, Math.max(0, (5.6 / P.fnum) ** 2 - 1) / 15),
      uShake: [
        sh * 0.006 * wob(0.9, 2.3, 9.7),
        sh * 0.007 * wob(1.1, 2.9, 11.3),
        sh * 0.006 * wob(0.7, 1.9, 7.1),
      ],
    };
    this.draw('cam', null, this.camU, res);
    if (this.xf > 0 && (this.xf -= dt / this.xfT) > 0 && this.old) {
      /* the picture of before, fading away over the new one */
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.draw('old', null, { tOld: this.old, uK: this.xf * this.xf * (3 - 2 * this.xf) }, res);
      gl.disable(gl.BLEND);
    }
  }
}
/* settings that change the marks on the glass, which are drawn once and kept */
export const MARKS = new Set<SettingId>([
  'curveX',
  'curveY',
  'corner',
  'dust',
  'smudge',
  'scratch',
  'crack',
  'matte',
  'winL',
  'lampL',
  'decor',
  'thick',
  'fnum',
]);
