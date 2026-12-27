import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  DirectionalLight,
  ExternalTexture,
  GLSL3,
  Group,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  PerspectiveCamera,
  PMREMGenerator,
  PlaneGeometry,
  RawShaderMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { IUniform } from 'three';
import type { SettingId, Settings } from '#/config/settings.ts';
import COMMON from '#/tube/shaders/common.glsl' with { type: 'text' };
import GLASS from '#/tube/shaders/glass.glsl' with { type: 'text' };
import PYR from '#/tube/shaders/pyr.glsl' with { type: 'text' };
import ROOM from '#/tube/shaders/room.glsl' with { type: 'text' };
import { BARS, DOTS, Decor, GLOWS, PANE, RESTS, SUPPLY } from './decor.ts';
import { models } from './glb.ts';
import MATTER_GLSL from './matter.glsl' with { type: 'text' };
import MODELS from './models.glb?url&inline';
import { CASES } from './shapes.ts';
import type { Shape, ShapeName } from './shapes.ts';
import type { Front } from './tower.ts';
import SLAB from './slab.frag.glsl' with { type: 'text' };
import SHADOW from './shadow.glsl' with { type: 'text' };
import SKY from './sky.frag.glsl' with { type: 'text' };
import SLAB_VERTEX from './slab.vert.glsl' with { type: 'text' };

/* The monitor, the desk and the wall as solid things, drawn by Three.js in the tube's own WebGL
   context. The models come from Blender (blender/cases.py); the glass and the inside of the
   bezel are made here, because the curvature settings give them their shape. What stands around,
   and the lamps, are in decor.ts.
   Same units as the tube: x right, y up, z towards the camera, 1 = 105 mm. Colours are linear
   Display P3, as in the shaders: Three is never told so, and must not convert them. */
const A = 4 / 3,
  /* a 50 mm lens: the picture is 2.4 times its own height away */
  TANF = 0.20833,
  SUN = new Vector3(-0.5025, 0.6231, 0.603),
  KEY = [1, 0.95, 0.88],
  /* the same when the sun itself comes in */
  LOW = [1.45, 1.12, 0.72],
  PLASTIC = [
    [0.62, 0.575, 0.475],
    [0.115, 0.112, 0.108],
    [0.03, 0.03, 0.032],
    [0.4, 0.41, 0.4],
    [0.3, 0.155, 0.07],
    [0.72, 0.72, 0.7],
    [0.27, 0.31, 0.12],
    [0.5, 0.045, 0.03],
    [0.66, 0.22, 0.03],
  ],
  DESK = [
    [0.168, 0.099, 0.058],
    [0.032, 0.032, 0.035],
    [0.32, 0.32, 0.312],
    [0.136, 0.144, 0.152],
  ];
/* what each part of a case is made of; the case itself and whatever is not here is plastic, or
   wood, in the colour of the settings */
const MATTER: Record<string, 'dark' | 'black' | 'metal' | 'ink' | 'led' | 'knob'> = {
  deg: 'knob',
  pow: 'knob',
  stand: 'knob',
  bright: 'knob',
  contrast: 'knob',
  'bright-mark': 'ink',
  'contrast-mark': 'ink',
  grille: 'black',
  vents: 'black',
  led: 'led',
  panel: 'dark',
  back: 'dark',
  handle: 'dark',
  feet: 'dark',
  trim: 'metal',
  antenna: 'metal',
};
/* the settings the shaders of the glass and of the surfaces read */
const READ = [
  'curveX',
  'curveY',
  'corner',
  'reflect',
  'thick',
  'matte',
  'smudge',
  'winL',
  'lampL',
  'bezel',
  'dust',
  'yellow',
  'tint',
  'decor',
  'sun',
] as const satisfies SettingId[];

const SCENE_KEYS = [
  'shape',
  'curveX',
  'curveY',
  'corner',
  'bright',
  'contrast',
  'caseCol',
  'yellow',
  'desk',
  'dust',
  'decor',
  'ambient',
  'roomC',
  'winL',
  'lampL',
  'matte',
  'sun',
  'bias',
  'biasHue',
  'led',
  'tint',
  'bezel',
  'reflect',
  'smudge',
  'thick',
] as const satisfies SettingId[];
/* Three's standard material, with the surfaces of matter.glsl: see there. The numbers are those
   of the kinds it lists. */
const KINDS = {
    plastic: 0,
    trim: 1,
    bezel: 2,
    desk: 3,
    wall: 4,
    metal: 5,
    prop: 6,
    light: 6,
    segment: 6,
    window: 6,
  },
  /* what sets apart those that share a number */
  SORT: Record<string, string> = { light: 'DIODE', segment: 'SEGMENT', window: 'FILTER' };
function surface(
  kind: keyof typeof KINDS,
  uniforms: Record<string, IUniform>,
  roughness: number,
): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness, metalness: kind === 'metal' ? 1 : 0 }),
    put = (s: string, at: string, more: string) => {
      const line = `#include <${at}>`;
      if (!s.includes(line)) throw Error('Three no longer has ' + at);
      return s.replace(line, line + '\n' + more);
    };
  m.customProgramCacheKey = () => kind;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, m.userData.dot && { uOwn: { value: m.userData.dot } });
    sh.vertexShader = put(
      put(
        sh.vertexShader,
        'common',
        'invariant gl_Position;\nvarying vec3 vW, vWN;\nvarying vec2 vP;',
      ),
      'project_vertex',
      `vP = uv;
       vW = (modelMatrix * vec4(transformed, 1.0)).xyz;
       vWN = mat3(modelMatrix) * objectNormal;`,
    );
    let f = put(
      sh.fragmentShader,
      'common',
      `#define KIND ${KINDS[kind]}\n` +
        (kind in SORT ? `#define ${SORT[kind]}\n` : '') +
        COMMON.replace('#version 300 es\n', '') +
        GLASS +
        PYR +
        MATTER_GLSL +
        /* short names that Three's own code may use for something else */
        '\n#undef TAU\n#undef MM\n#undef A\n#undef EDGE',
    );
    f = put(f, 'shadowmap_pars_fragment', SHADOW + '\n#define getShadow softShadow');
    f = put(
      f,
      'normal_fragment_maps',
      `vec3 bump = vec3(0.0);
       surface(diffuseColor.rgb, roughnessFactor, metalnessFactor, bump);
       normal = normalize(normal + mat3(viewMatrix) * bump);
       vec3 wn = normalize(vWN + bump);`,
    );
    f = put(
      f,
      'emissivemap_fragment',
      'totalEmissiveRadiance += picture(diffuseColor.rgb, roughnessFactor, wn, normalize(vW - cameraPosition));',
    );
    sh.fragmentShader = put(
      f,
      'aomap_fragment',
      `float open_ = openness(normalize(vWN));
       reflectedLight.indirectDiffuse *= open_;
       reflectedLight.indirectSpecular *= open_;`,
    );
  };
  return m;
}

/* The same surface with nothing on it but the light of the screen: what is left to draw when the
   rest is kept from one picture to the next. Only these kinds get any. */
const LIT = ['bezel', 'desk', 'metal', 'prop', 'light', 'segment', 'window'];
function lit(m: MeshStandardMaterial, uniforms: Record<string, IUniform>): ShaderMaterial {
  const kind = m.customProgramCacheKey() as keyof typeof KINDS;
  return new ShaderMaterial({
    uniforms: {
      ...uniforms,
      uBase: { value: m.color },
      ...(m.userData.dot && { uOwn: { value: m.userData.dot } }),
      uPrint: { value: m.map },
      uRough: { value: m.roughness },
    },
    defines: {
      KIND: KINDS[kind],
      LIT_ONLY: '',
      ...(m.map && { PRINT: '' }),
      ...(kind in SORT && { [SORT[kind]]: '' }),
    },
    vertexShader: `invariant gl_Position;
      varying vec3 vW, vWN;
      varying vec2 vP;
      void main() {
        vP = uv;
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        vWN = mat3(modelMatrix) * normal;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader:
      COMMON.replace('#version 300 es\n', '') +
      GLASS +
      PYR +
      MATTER_GLSL +
      `uniform vec3 uBase;
      uniform sampler2D uPrint;
      uniform float uRough;
      void main() {
        vec3 alb = uBase, bump = vec3(0.0);
        #ifdef PRINT
        alb *= texture(uPrint, vP).rgb;
        #endif
        float rough = uRough, metal = 0.0;
        surface(alb, rough, metal, bump);
        gl_FragColor = vec4(
          picture(alb, rough, normalize(vWN + bump), normalize(vW - cameraPosition)), 0.0);
      }`,
    /* over the depth the whole scene has left */
    depthWrite: false,
  });
}

/* signed distance to a rectangle with round corners, as sdR() in common.glsl */
const sdR = (x: number, y: number, w: number, h: number, r: number) => {
  const a = Math.abs(x) - w + r,
    b = Math.abs(y) - h + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
const zGlass = (P: Settings, x: number, y: number) =>
  -0.045 - 0.5 * (P.curveX * 0.56 * x * x + P.curveY * y * y);
/* the edge of the glass, as glassD(surf()) in glass.glsl */
const edge = (P: Settings) => {
  const { curveX: cx, curveY: cy } = P,
    surf = (x: number, y: number) => {
      const k = 1 + 0.15 * (cx * x * x * 0.56 + cy * y * y),
        a = x * k,
        b = y * k;
      return [
        a * (1 + 0.16 * (cx * cx * a * a * 0.56 + cy * b * b * 0.5)),
        b * (1 + 0.16 * (cy * cy * b * b + cx * a * a * 0.5)),
      ];
    },
    kx = A / surf(A, 0)[0],
    ky = 1 / surf(0, 1)[1];
  return (x: number, y: number) => {
    const [a, b] = surf(x, y);
    return sdR(a * kx, b * ky, A, 1, P.corner);
  };
};
/* the plastic between the front of the case and the glass, stretched from one outline to the
   other */
function bezel(P: Settings, [w, h, r]: Shape['outline']): BufferGeometry {
  const N = 720,
    /* how far from the front to the glass, then a lip that goes on behind it */
    RINGS = [0, 0.12, 0.35, 0.65, 1, 1],
    glass = edge(P),
    front = (x: number, y: number) => sdR(x, y, w, h, r),
    /* where a line from the middle meets an outline */
    reach = (f: (x: number, y: number) => number, c: number, s: number) => {
      let lo = 0,
        hi = 2.5;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        if (f(m * c, m * s) < 0) lo = m;
        else hi = m;
      }
      return lo;
    },
    pos: number[] = [],
    idx: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a),
      r0 = reach(front, c, s),
      r1 = reach(glass, c, s),
      z1 = zGlass(P, r1 * c, r1 * s);
    RINGS.forEach((t, k) => {
      const q = r0 + (r1 - r0) * t;
      pos.push(q * c, q * s, k === RINGS.length - 1 ? z1 - 0.06 : z1 * t);
    });
  }
  const R = RINGS.length;
  for (let i = 0; i < N; i++)
    for (let k = 0; k < R - 1; k++) {
      const a = i * R + k,
        b = ((i + 1) % N) * R + k;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function slab(P: Settings): BufferGeometry {
  const g = new PlaneGeometry(2 * (A + 0.06), 2.12, 64, 48),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, zGlass(P, p.getX(i), p.getY(i)));
  return g;
}

/* what the tube gives for each picture */
export interface Shot {
  P: Settings;
  /* middle of the view, and tube units per pixel: as the camera frames it, and as the flat
     passes have drawn it */
  c: [x: number, y: number];
  s: number;
  flat: { c: [x: number, y: number]; s: number };
  yaw: number;
  pitch: number;
  /* light of the room, and of the power lamp */
  amb: number[];
  led: number[];
  /* how bright the lights of the modem, then those of the tower, are, and what else shows on
     its front */
  dots: readonly number[];
  front: Front;
  on: boolean;
  /* colour of the light of the room, average light of the picture, strip behind the case, and
     how many levels the pyramid of scattered light has */
  room: number[];
  avg: number[];
  bias: number[];
  lv: number;
  /* how much the camera, focused on the phosphor, blurs the front of the glass */
  dof: number;
  /* the same for what the glass reflects, as an angle; and whether the lens needs the distance
     of each point */
  soft: number;
  deep: boolean;
}
/* print on the front of a case, in the colour of the ink */
function print(shape: Shape, ink: string): HTMLCanvasElement {
  const cv = document.createElement('canvas'),
    [x0, y0, x1, y1] = shape.plate,
    k = 800,
    X = (x: number) => (x - x0) * k,
    Y = (y: number) => (y1 - y) * k;
  cv.width = Math.round((x1 - x0) * k);
  cv.height = Math.round((y1 - y0) * k);
  const g = cv.getContext('2d')!;
  g.fillStyle = g.strokeStyle = ink;
  g.textBaseline = 'middle';
  for (const [text, x, y, size, align] of shape.labels) {
    g.textAlign = align;
    g.font = `${size > 0.08 ? 600 : 500} ${size * k}px "Barlow Semi Condensed","Helvetica Neue",Arial,sans-serif`;
    g.fillText(text, X(x), Y(y));
  }
  /* the scale around each knob */
  for (const n of ['bright', 'contrast'] as const) {
    const [x, y, r] = shape.controls[n]!;
    g.lineWidth = r * 0.075 * k;
    for (let i = 0; i <= 10; i++) {
      const a = -2.4 + i * 0.48,
        q = r * (i % 5 ? 1.35 : 1.3);
      g.beginPath();
      g.moveTo(X(x + Math.sin(a) * q), Y(y + Math.cos(a) * q));
      g.lineTo(X(x + Math.sin(a) * r * 1.5), Y(y + Math.cos(a) * r * 1.5));
      g.stroke();
    }
  }
  return cv;
}

/* how near and how far the camera draws, when what it aims at is this far */
export const reach = (aim: number): [near: number, far: number] => [aim * 0.1, aim + 60];

export class Solid {
  gl: WebGL2RenderingContext;
  r: WebGLRenderer;
  scene = new Scene();
  cam = new PerspectiveCamera((2 * Math.atan(TANF) * 180) / Math.PI);
  sun = new DirectionalLight();
  /* the lamp of the room, always there: adding a light would compile every surface again */
  lamp = new SpotLight();
  decor: Decor;
  /* the room as a map, and what it was last made for */
  pm: PMREMGenerator;
  sky = new Scene();
  room = '';
  map: WebGLRenderTarget | null = null;
  /* the picture of the tube, and the buffer to draw into with its several samples a pixel */
  scn = new ExternalTexture();
  pyr = new ExternalTexture();
  out = new WebGLRenderTarget(1, 1);
  fMs: WebGLFramebuffer | null = null;
  rbs: WebGLRenderbuffer[] = [];
  /* The scene as it was last drawn without the light of the screen, and what the sun alone gives
     it: see keep(). For how many pictures nothing else has changed, and the light of the picture
     when the first of the two was made. */
  kept: { t: WebGLTexture; f: WebGLFramebuffer; e: ExternalTexture }[] = [];
  held = 0;
  key = '';
  /* draws everything each time: from the console, to compare */
  whole = false;
  base = [0, 0, 0];
  lits: { o: Mesh; own: MeshStandardMaterial; lit: ShaderMaterial }[] = [];
  made = new Map<MeshStandardMaterial, ShaderMaterial>();
  /* where the glass is: the kept picture leaves it empty */
  hole: RawShaderMaterial;
  sum = new Scene();
  add = new RawShaderMaterial({
    glslVersion: GLSL3,
    uniforms: { tStill: { value: null }, tSun: { value: null }, uMore: { value: new Vector3() } },
    vertexShader: 'in vec3 position;\nvoid main() {\n  gl_Position = vec4(position.xy, 0, 1);\n}',
    fragmentShader: `precision highp float;
      uniform highp sampler2D tStill, tSun;
      uniform vec3 uMore;
      out vec4 o;
      void main() {
        ivec2 q = ivec2(gl_FragCoord.xy);
        o = texelFetch(tStill, q, 0);
        o.rgb += uMore * texelFetch(tSun, q, 0).rgb;
      }`,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    depthTest: false,
    depthWrite: false,
  });
  flat = new WebGLRenderTarget(1, 1);
  /* what the glass and the bezel were last made for */
  shape = '';
  plastic: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  knob: MeshStandardMaterial;
  inside: MeshStandardMaterial;
  desk: MeshStandardMaterial;
  wall: MeshStandardMaterial;
  metal: MeshStandardMaterial;
  black = new MeshStandardMaterial({ roughness: 1, envMapIntensity: 0 });
  led = new MeshStandardMaterial({ roughness: 0.2 });
  ink = new MeshStandardMaterial({ roughness: 0.6 });
  /* the print is a hair in front of the plastic */
  plate = new MeshStandardMaterial({ roughness: 0.6, transparent: true, depthWrite: false });
  /* each case with its parts, one of them shown */
  cases = {} as Record<ShapeName, { all: Group; part: Record<string, Mesh>; plate: Mesh }>;
  mDesk: Mesh;
  mWall: Mesh;
  /* what the print was last made for */
  printed = '';
  glassKey = '';
  ctrlKey = '';
  /* how strong the lamp of the room is, and its colour */
  power = 0;
  warm = [1, 1, 1];
  u: Record<string, IUniform>;
  mBezel: Mesh;
  mGlass: Mesh;

  constructor(gl: WebGL2RenderingContext, noise: WebGLTexture) {
    this.gl = gl;
    /* Never set outputColorSpace: it would take the canvas out of Display P3. It does not
       matter here, nothing is drawn on the canvas itself. */
    this.r = new WebGLRenderer({ canvas: gl.canvas as HTMLCanvasElement, context: gl });
    this.r.shadowMap.enabled = true;
    /* nothing that casts a shadow moves by itself */
    this.r.shadowMap.autoUpdate = false;
    this.u = {
      tScn: { value: this.scn },
      tNoise: { value: new ExternalTexture(noise) },
      uRes: { value: new Vector2() },
      uC: { value: new Vector2() },
      uDof: { value: 0 },
      uSoft: { value: 0 },
      uS: { value: 1 },
      uEye: { value: this.cam.position },
      uAmb3: { value: new Color() },
      tP: { value: this.pyr },
      uLv: { value: 1 },
      uAvg: { value: new Color() },
      uBias: { value: new Color() },
      uLed: { value: new Color() },
      uLedP: { value: new Vector3() },
      uTint: { value: new Color() },
      uDeskC: { value: new Color() },
      uBox: { value: new Vector4() },
      uOut: { value: new Vector3() },
      uDepth: { value: 1 },
      uFloor: { value: 0 },
      uRestA: { value: [] },
      uRestB: { value: [] },
      uRests: { value: 0 },
      uGlowA: { value: [] },
      uGlowB: { value: [] },
      uGlowC: { value: [] },
      uGlows: { value: 0 },
      uDotP: { value: [] },
      uDotC: { value: [] },
      uDots: { value: 0 },
      uPane: { value: new Vector2() },
      uBar: { value: [] },
      uBarK: { value: [] },
      uBarC: { value: new Color() },
      uDecor: { value: 0 },
      uLampP: { value: new Vector3() },
      uLampW: { value: 1 },
      uWood: { value: 0 },
      uDesk: { value: 0 },
      ...Object.fromEntries(READ.map((k) => ['p_' + k, { value: 0 }])),
    };
    this.plastic = surface('plastic', this.u, 0.5);
    this.dark = surface('trim', this.u, 0.45);
    this.knob = surface('trim', this.u, 0.4);
    this.inside = surface('bezel', this.u, 0.45);
    this.desk = surface('desk', this.u, 0.5);
    this.wall = surface('wall', this.u, 0.95);
    this.metal = surface('metal', this.u, 0.3);
    /* the glass and the sky are the tube's own shaders */
    const own = (frag: string) =>
        new RawShaderMaterial({
          glslVersion: GLSL3,
          uniforms: this.u,
          vertexShader: 'precision highp float;\n' + SLAB_VERTEX,
          /* Three writes the version line itself */
          fragmentShader: COMMON.replace('#version 300 es\n', '') + GLASS + ROOM + frag,
        }),
      glass = own(SLAB),
      sky = own(SKY),
      m = models(MODELS),
      add = (g: BufferGeometry, mat: MeshStandardMaterial | RawShaderMaterial, cast: boolean) => {
        const o = new Mesh(g, mat);
        o.castShadow = cast;
        o.receiveShadow = true;
        this.scene.add(o);
        return o;
      };
    /* made after the bezel's material, as the glass is, so that it is drawn after it too */
    this.hole = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: 'precision highp float;\n' + SLAB_VERTEX,
      fragmentShader: 'precision highp float;\nout vec4 o;\nvoid main() {\n  o = vec4(0);\n}',
    });
    sky.side = BackSide;
    this.sky.add(new Mesh(new SphereGeometry(10, 48, 24), sky));
    this.pm = new PMREMGenerator(this.r);
    this.black.color.setRGB(0.004, 0.004, 0.004);
    this.mDesk = add(m.desk.g, this.desk, false);
    this.mWall = add(m.wall.g, this.wall, false);
    /* last, so that nothing is worked out for what the rest hides */
    this.mDesk.renderOrder = 1;
    this.mWall.renderOrder = 2;
    for (const n of Object.keys(CASES) as ShapeName[]) {
      const all = new Group(),
        part: Record<string, Mesh> = {},
        [x0, y0, x1, y1] = CASES[n].plate;
      for (const [name, { g, at }] of Object.entries(m)) {
        if (!name.startsWith(n + '/')) continue;
        const p = name.slice(n.length + 1),
          o = add(g, this[MATTER[p] ?? 'plastic'], p !== 'grille' && p !== 'vents');
        o.position.copy(at);
        part[p] = o;
        all.add(o);
      }
      const plate = add(new PlaneGeometry(x1 - x0, y1 - y0), this.plate, false);
      plate.position.set((x0 + x1) / 2, (y0 + y1) / 2, part.panel ? 0.0075 : 0.0015);
      all.add(plate);
      this.scene.add(all);
      this.cases[n] = { all, part, plate };
    }
    this.mBezel = add(new BufferGeometry(), this.inside, false);
    this.mGlass = add(new BufferGeometry(), glass, false);
    this.decor = new Decor((r, kind) => surface(kind, this.u, r));
    for (const k of ['restA', 'restB'] as const)
      this.u['uR' + k.slice(1)].value = this.decor[k].slice(0, RESTS);
    for (const k of ['glowA', 'glowB', 'glowC'] as const)
      this.u['uG' + k.slice(1)].value = this.decor[k].slice(0, GLOWS);
    this.u.uDotP.value = this.decor.dotP.slice(0, DOTS);
    this.u.uDotC.value = this.decor.dotC.slice(0, DOTS);
    this.u.uPane.value.set(...PANE);
    this.u.uBar.value = BARS.map((b) => new Vector4(...b.at));
    this.u.uBarK.value = this.decor.barK;
    this.u.uBarC.value = this.decor.barC;
    this.scene.add(this.decor.root);
    const { sun, lamp } = this,
      sh = sun.shadow;
    sun.castShadow = true;
    sh.mapSize.set(2048, 2048);
    /* shadow.glsl knows this width */
    sh.camera.left = sh.camera.bottom = -4.5;
    sh.camera.right = sh.camera.top = 4.5;
    sh.camera.near = 1;
    sh.camera.far = 20;
    sh.normalBias = 0.012;
    sh.radius = 4;
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.camera.near = 0.2;
    lamp.shadow.camera.far = 15;
    lamp.shadow.normalBias = 0.02;
    /* the sign tells shadow.glsl which of the two lights this is */
    lamp.shadow.radius = -2;
    this.scene.add(sun, sun.target, lamp, lamp.target);
    /* The second layer is what the screen lights. The lights are in it only so that Three does
       not prepare every surface again when it is drawn. */
    for (const o of [sun, lamp, this.mGlass]) o.layers.enable(1);
    const all = new Mesh(new PlaneGeometry(2, 2), this.add);
    all.frustumCulled = false;
    this.sum.add(all);
  }
  /* the tube has new buffers: draw at their size, from the one and into the other */
  resize(w: number, h: number, scn: WebGLTexture, pyr: WebGLTexture): void {
    const gl = this.gl;
    this.scn.sourceTexture = scn;
    this.pyr.sourceTexture = pyr;
    this.out.setSize(w, h);
    gl.deleteFramebuffer(this.fMs);
    for (const b of this.rbs) gl.deleteRenderbuffer(b);
    const sup = gl.getInternalformatParameter(
        gl.RENDERBUFFER,
        gl.RGBA16F,
        gl.SAMPLES,
      ) as Int32Array | null,
      n = sup?.find((s) => s <= 4) ?? 0,
      part = (format: GLenum, at: GLenum, samples: number) => {
        const b = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, b);
        if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
        else gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b);
        return b;
      },
      attach = (samples: number) => {
        for (const b of this.rbs) gl.deleteRenderbuffer(b);
        this.rbs = [
          part(gl.RGBA16F, gl.COLOR_ATTACHMENT0, samples),
          part(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, samples),
        ];
      };
    this.fMs = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMs);
    attach(n);
    if (n > 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) attach(0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('This graphics driver cannot smooth the edges of the scene in volume.');
    this.into(this.out, this.fMs);
    this.key = '';
    this.flat.setSize(w, h);
    for (const k of this.kept) {
      gl.deleteTexture(k.t);
      gl.deleteFramebuffer(k.f);
    }
    this.kept = [0, 1].map(() => {
      const t = gl.createTexture(),
        f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, e: new ExternalTexture(t) };
    });
    this.add.uniforms.tStill.value = this.kept[0].e;
    this.add.uniforms.tSun.value = this.kept[1].e;
  }
  /* the settings that change what the scene is made of */
  dress({ P, on, led, avg, bias, lv, room }: Shot): void {
    const now = CASES[P.shape],
      { part } = this.cases[P.shape],
      /* the wooden set has a dark panel whatever its colour */
      pale = !part.panel && [0, 3, 5, 8].includes(+P.caseCol),
      shape = `${P.shape},${P.decor}`,
      glassKey = `${P.shape},${P.curveX},${P.curveY},${P.corner}`,
      ctrlKey = `${P.shape},${P.bright},${P.contrast},${on}`;
    if (glassKey !== this.glassKey) {
      this.glassKey = glassKey;
      this.mBezel.geometry.dispose();
      this.mGlass.geometry.dispose();
      this.mBezel.geometry = bezel(P, now.outline);
      this.mGlass.geometry = slab(P);
    }
    if (ctrlKey !== this.ctrlKey) {
      this.ctrlKey = ctrlKey;
      /* the knobs turn as the tube's own drawing turns them; the switch stays in while on */
      for (const [n, v] of [
        ['bright', P.bright],
        ['contrast', P.contrast - 1],
      ] as const)
        part[n].rotation.z = part[n + '-mark'].rotation.z = -v * 2.4;
      part.pow.position.z = on ? -0.014 : 0.004;
      this.r.shadowMap.needsUpdate = true;
    }
    if (shape !== this.shape) {
      this.shape = shape;
      for (const n of Object.keys(CASES) as ShapeName[]) this.cases[n].all.visible = n === P.shape;
      this.mDesk.position.y = this.mWall.position.y = now.floor;
      const { sun } = this;
      sun.target.position.set(now.box[0], now.box[1] + 0.2, -1.4);
      sun.position.copy(SUN).multiplyScalar(9).add(sun.target.position);
      const l = this.decor.arrange(P, now),
        { u, decor, lamp } = this;
      u.uRests.value = decor.rests;
      u.uGlows.value = decor.glows;
      u.uDots.value = decor.dots;
      u.uDecor.value = +P.decor;
      this.power = l ? l.power : 0;
      lamp.shadow.intensity = l ? 1 : 0;
      if (l) {
        lamp.position.copy(l.from);
        lamp.target.position.copy(l.aim);
        lamp.angle = l.angle;
        lamp.penumbra = l.soft;
        this.warm = l.c;
        u.uLampP.value.copy(l.from);
        u.uLampW.value = Math.tan(l.angle);
      }
      this.wall.color.setRGB(...decor.wall(P));
      this.r.shadowMap.needsUpdate = true;
    }
    const ink = pale ? 'rgba(38,33,28,.88)' : 'rgba(214,208,196,.78)',
      printed = P.shape + ink;
    if (printed !== this.printed) {
      this.printed = printed;
      this.plate.map?.dispose();
      this.plate.map = new CanvasTexture(print(now, ink));
      this.plate.map.colorSpace = SRGBColorSpace;
      this.plate.map.anisotropy = 8;
      this.plate.needsUpdate = true;
    }
    const base = PLASTIC[+P.caseCol],
      y = P.yellow * 0.8,
      /* sun and years turn it yellow */
      old = [base[0] * 1.02 + 0.02, base[1] * 0.8 + 0.01, base[2] * 0.42],
      rgb = base.map((v, i) => v + (old[i] - v) * y),
      tone = (m: MeshStandardMaterial, [r, g, b]: number[], k = 1) =>
        m.color.setRGB(r * k, g * k, b * k);
    tone(this.plastic, rgb);
    const wood = +P.caseCol === 4;
    for (const m of [this.dark, this.inside])
      if (+P.caseCol === 0 || +P.caseCol > 3) tone(m, [0.04, 0.038, 0.035]);
      else tone(m, rgb, 0.45);
    /* cream knobs on the television, the plastic of the case on the others, and no knob is made
       of wood */
    if (part.panel) tone(this.knob, [0.5, 0.45, 0.34]);
    else tone(this.knob, wood ? [0.07, 0.055, 0.045] : rgb, wood ? 1 : 0.95);
    tone(this.metal, part.trim ? [0.62, 0.47, 0.24] : [0.55, 0.55, 0.56]);
    tone(this.ink, pale || part.panel ? [0.03, 0.026, 0.022] : [0.65, 0.62, 0.56]);
    tone(this.desk, DESK[+P.desk]);
    tone(this.led, [0.02, 0.02, 0.02]);
    this.led.emissive.setRGB(led[0] * 1.6, led[1] * 1.6, led[2] * 1.6);
    const { u } = this,
      rgbOf = (n: string, [r, g, b]: number[]) => u[n].value.setRGB(r, g, b);
    rgbOf('uAvg', avg);
    rgbOf('uBias', bias);
    rgbOf('uLed', led);
    u.uLv.value = lv;
    u.uLedP.value.set(now.led[0], now.led[1], 0.01);
    u.uBox.value.set(...now.box);
    u.uOut.value.set(...now.outline);
    u.uDepth.value = now.depth;
    u.uFloor.value = now.floor;
    u.uWood.value = wood ? 1 : 0;
    u.uDesk.value = +P.desk;
    for (const k of READ) this.u['p_' + k].value = Number(P[k]);
    /* the room, seen by the surfaces; how strong its light is does not need another map */
    const as = [P.winL, P.lampL, P.matte, P.desk, P.decor, ...room].join();
    if (as !== this.room) {
      this.room = as;
      rgbOf('uTint', room);
      rgbOf('uDeskC', DESK[+P.desk]);
      const before = this.map;
      this.map = this.pm.fromScene(this.sky);
      this.scene.environment = this.map.texture;
      before?.dispose();
    }
    this.scene.environmentIntensity = P.ambient;
  }
  /* Draws the scene, then resolves it into fb. The tube binds its own vertex array again
     afterwards: everything else it relies on is as WebGL starts. */
  draw(fb: WebGLFramebuffer, shot: Shot): void {
    const { P, c, s, flat, yaw, pitch, amb } = shot,
      { gl, r, cam, u } = this,
      { width: w, height: h } = this.out;
    r.resetState();
    this.dress(shot);
    /* The camera aims at the middle of the view, at the depth of the glass there, from far
       enough to frame the same height. Tube.toTube() follows the same ray. */
    const z = zGlass(P, Math.max(-A, Math.min(A, c[0])), Math.max(-1, Math.min(1, c[1]))),
      far = (s * h * 0.5) / TANF;
    cam.position.set(
      c[0] + Math.sin(yaw) * Math.cos(pitch) * far,
      c[1] + Math.sin(pitch) * far,
      z + Math.cos(yaw) * Math.cos(pitch) * far,
    );
    cam.lookAt(c[0], c[1], z);
    cam.aspect = w / h;
    [cam.near, cam.far] = reach(far);
    cam.updateProjectionMatrix();
    u.uRes.value.set(w, h);
    u.uC.value.set(...flat.c);
    u.uDof.value = shot.dof;
    u.uSoft.value = shot.soft;
    u.uS.value = flat.s;
    u.uAmb3.value.setRGB(amb[0], amb[1], amb[2]);
    /* Three divides what a surface sends back by pi, the shaders of the tube do not */
    const day = KEY.map((k, i) => k + (LOW[i] - k) * P.sun);
    this.sun.color.setRGB(amb[0] * day[0], amb[1] * day[1], amb[2] * day[2]);
    this.sun.intensity = 1.05 * Math.PI;
    /* the lamp that the glass reflects is this one */
    const on = shot.room.map((q) => q * P.ambient * P.lampL);
    this.lamp.color.setRGB(on[0] * this.warm[0], on[1] * this.warm[1], on[2] * this.warm[2]);
    this.lamp.intensity = this.power * Math.PI;
    this.lamp.shadow.intensity = this.power > 0 && P.lampL > 0 && P.ambient > 0 ? 1 : 0;
    this.decor.light(P, on);
    this.decor.front(P, shot.front, shot.dots[SUPPLY] ?? 0);
    this.decor.blink(P, shot.dots);
    /* everything the still part of the scene depends on */
    const key = [
      ...[...c, yaw, pitch].map((q) => q.toFixed(5)),
      s.toPrecision(6),
      ...shot.led.map((q) => q.toFixed(3)),
      shot.on,
      ...Object.values(shot.front),
      shot.deep,
      ...SCENE_KEYS.map((k) => P[k]),
    ].join();
    if (this.whole) {
      this.held = 0;
      this.key = '';
      r.setRenderTarget(this.out);
      r.render(this.scene, cam);
      r.resetState();
      this.resolve(fb, shot.deep);
      return;
    }
    this.held = key === this.key ? this.held + 1 : 0;
    this.key = key;
    if (!this.held) {
      r.setRenderTarget(this.out);
      r.render(this.scene, cam);
      r.resetState();
      this.resolve(fb, shot.deep);
      return;
    }
    this.keep(fb, shot, day);
    this.light(fb, shot);
  }
  /* The still part of the scene, made over the two pictures that follow the last change, so that
     neither costs much more than drawing everything. The sun is apart because the screen, through
     the room, adds a little to it. */
  keep(fb: WebGLFramebuffer, { P, avg, deep, dots, front }: Shot, day: number[]): void {
    const { r, u, scene, held } = this;
    if (held > 2) return;
    const glass = this.mGlass.material;
    u.p_bezel.value = u.uDots.value = 0;
    this.decor.blink(P, []);
    this.decor.front(P, front, 0);
    this.mGlass.material = this.hole;
    if (held === 1) {
      this.base = [...avg];
      this.lits = [];
      scene.traverseVisible((o) => {
        if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return;
        const own = o.material;
        if (!LIT.includes(own.customProgramCacheKey())) return;
        let m = this.made.get(own);
        if (!m) this.made.set(own, (m = lit(own, u)));
        o.layers.enable(1);
        this.lits.push({ o, own, lit: m });
      });
    } else {
      this.sun.color.setRGB(day[0], day[1], day[2]);
      this.lamp.intensity = scene.environmentIntensity = u.uGlows.value = 0;
      this.led.emissive.setRGB(0, 0, 0);
      u.uBias.value.setRGB(0, 0, 0);
      u.uLed.value.setRGB(0, 0, 0);
      this.decor.light(P, [0, 0, 0]);
    }
    r.setRenderTarget(this.out);
    r.render(scene, this.cam);
    this.resolve(this.kept[held - 1].f, false);
    if (held === 1 && deep) this.resolve(fb, true, false);
    r.resetState();
    this.mGlass.material = glass;
    u.p_bezel.value = P.bezel;
    u.uDots.value = this.decor.dots;
    this.decor.blink(P, dots);
    this.decor.front(P, front, dots[SUPPLY] ?? 0);
  }
  /* the glass and the light of the screen, then the still part under them */
  light(fb: WebGLFramebuffer, { avg }: Shot): void {
    const { r, u, cam, base } = this;
    u.uBias.value.setRGB(0, 0, 0);
    u.uLed.value.setRGB(0, 0, 0);
    u.uGlows.value = 0;
    for (const q of this.lits) q.o.material = q.lit;
    cam.layers.set(1);
    r.setClearAlpha(0);
    r.autoClearDepth = false;
    r.setRenderTarget(this.out);
    r.render(this.scene, cam);
    r.autoClearDepth = true;
    r.setClearAlpha(1);
    cam.layers.set(0);
    for (const q of this.lits) q.o.material = q.own;
    u.uGlows.value = this.decor.glows;
    this.resolve(fb, false);
    r.resetState();
    this.into(this.flat, fb);
    const k = this.held > 1 ? 0.02 : 0;
    this.add.uniforms.uMore.value.set(
      (avg[0] - base[0]) * k,
      (avg[1] - base[1]) * k,
      (avg[2] - base[2]) * k,
    );
    r.autoClear = false;
    r.setRenderTarget(this.flat);
    r.render(this.sum, cam);
    r.autoClear = true;
    r.resetState();
  }
  /* what Three draws into t goes to a buffer made here */
  into(t: WebGLRenderTarget, f: WebGLFramebuffer): void {
    /* missing from @types/three 0.188 */
    (
      this.r as WebGLRenderer & {
        setRenderTargetFramebuffer(t: WebGLRenderTarget, f: WebGLFramebuffer): void;
      }
    ).setRenderTargetFramebuffer(t, f);
  }
  /* the picture, with its several samples a pixel, into a plain one */
  resolve(to: WebGLFramebuffer, depth: boolean, colour = true): void {
    const { gl } = this,
      { width: w, height: h } = this.out;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fMs);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(
      0,
      0,
      w,
      h,
      0,
      0,
      w,
      h,
      (colour ? gl.COLOR_BUFFER_BIT : 0) | (depth ? gl.DEPTH_BUFFER_BIT : 0),
      gl.NEAREST,
    );
  }
}
