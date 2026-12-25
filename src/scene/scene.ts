import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  ExternalTexture,
  GLSL3,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { IUniform } from 'three';
import type { SettingId, Settings } from '#/config/settings.ts';
import COMMON from '#/tube/shaders/common.glsl' with { type: 'text' };
import GLASS from '#/tube/shaders/glass.glsl' with { type: 'text' };
import ROOM from '#/tube/shaders/room.glsl' with { type: 'text' };
import { models } from './glb.ts';
import MONITOR from './monitor.glb?url&inline';
import SLAB from './slab.frag.glsl' with { type: 'text' };
import SLAB_VERTEX from './slab.vert.glsl' with { type: 'text' };

/* The monitor, the desk and the wall as solid things, drawn by Three.js in the tube's own WebGL
   context. The models come from Blender (blender/moniteur.py); the glass and the inside of the
   bezel are made here, because the curvature settings give them their shape.
   Same units as the tube: x right, y up, z towards the camera, 1 = 105 mm. Colours are linear
   Display P3, as in the shaders: Three is never told so, and must not convert them. */
const A = 4 / 3,
  /* a 50 mm lens: the picture is 2.4 times its own height away */
  TANF = 0.20833,
  SUN = new Vector3(-0.5025, 0.6231, 0.603),
  KEY = [1, 0.95, 0.88],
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
/* the settings the shader of the glass reads */
const SLAB_SETTINGS = [
  'curveX',
  'curveY',
  'corner',
  'reflect',
  'thick',
  'matte',
  'winL',
  'lampL',
] as const satisfies SettingId[];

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
function bezel(P: Settings): BufferGeometry {
  const N = 720,
    /* how far from the front to the glass, then a lip that goes on behind it */
    RINGS = [0, 0.12, 0.35, 0.65, 1, 1],
    glass = edge(P),
    front = (x: number, y: number) => sdR(x, y, A + 0.085, 1.09, 0.1),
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
      const r = r0 + (r1 - r0) * t;
      pos.push(r * c, r * s, k === RINGS.length - 1 ? z1 - 0.06 : z1 * t);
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
  const g = new PlaneGeometry(2 * (A + 0.08), 2.16, 64, 48),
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
  sFlat: number;
  yaw: number;
  pitch: number;
  /* light of the room */
  amb: number[];
}

export class Solid {
  gl: WebGL2RenderingContext;
  r: WebGLRenderer;
  scene = new Scene();
  cam = new PerspectiveCamera((2 * Math.atan(TANF) * 180) / Math.PI);
  sun = new DirectionalLight();
  fill = new AmbientLight();
  /* the picture of the tube, and the buffer to draw into with its several samples a pixel */
  scn = new ExternalTexture();
  out = new WebGLRenderTarget(1, 1);
  fMs: WebGLFramebuffer | null = null;
  rbs: WebGLRenderbuffer[] = [];
  /* what the glass and the bezel were last made for */
  shape = '';
  plastic = new MeshStandardMaterial({ roughness: 0.55 });
  dark = new MeshStandardMaterial({ roughness: 0.45 });
  desk = new MeshStandardMaterial({ roughness: 0.5 });
  wall = new MeshStandardMaterial({ roughness: 0.95 });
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
      uS: { value: 1 },
      uEye: { value: this.cam.position },
      uAmb3: { value: new Color() },
      ...Object.fromEntries(SLAB_SETTINGS.map((k) => ['p_' + k, { value: 0 }])),
    };
    const glass = new RawShaderMaterial({
        glslVersion: GLSL3,
        uniforms: this.u,
        vertexShader: 'precision highp float;\n' + SLAB_VERTEX,
        /* Three writes the version line itself */
        fragmentShader: COMMON.replace('#version 300 es\n', '') + GLASS + ROOM + SLAB,
      }),
      m = models(MONITOR),
      add = (g: BufferGeometry, mat: MeshStandardMaterial | RawShaderMaterial, cast: boolean) => {
        const o = new Mesh(g, mat);
        o.castShadow = cast;
        o.receiveShadow = true;
        this.scene.add(o);
        return o;
      };
    this.wall.color.setRGB(0.085, 0.075, 0.066);
    add(m.case, this.plastic, true);
    add(m.stand, this.plastic, true);
    add(m.desk, this.desk, false);
    add(m.wall, this.wall, false);
    this.mBezel = add(new BufferGeometry(), this.dark, false);
    this.mGlass = add(new BufferGeometry(), glass, false);
    const { sun } = this,
      sh = sun.shadow;
    sun.target.position.set(0, -0.2, -1.5);
    sun.position.copy(SUN).multiplyScalar(6).add(sun.target.position);
    sun.castShadow = true;
    sh.mapSize.set(2048, 2048);
    sh.camera.left = sh.camera.bottom = -2.8;
    sh.camera.right = sh.camera.top = 2.8;
    sh.camera.near = 1;
    sh.camera.far = 20;
    sh.normalBias = 0.012;
    sh.radius = 4;
    this.scene.add(sun, sun.target, this.fill);
  }
  /* the tube has new buffers: draw at their size, from the one and into the other */
  resize(w: number, h: number, scn: WebGLTexture): void {
    const gl = this.gl;
    this.scn.sourceTexture = scn;
    this.out.setSize(w, h);
    gl.deleteFramebuffer(this.fMs);
    for (const b of this.rbs) gl.deleteRenderbuffer(b);
    const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)),
      part = (format: GLenum, at: GLenum) => {
        const b = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, b);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b);
        return b;
      };
    this.fMs = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fMs);
    this.rbs = [
      part(gl.RGBA16F, gl.COLOR_ATTACHMENT0),
      part(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT),
    ];
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('This graphics driver cannot smooth the edges of the scene in volume.');
    /* missing from @types/three 0.188 */
    (
      this.r as WebGLRenderer & {
        setRenderTargetFramebuffer(t: WebGLRenderTarget, f: WebGLFramebuffer): void;
      }
    ).setRenderTargetFramebuffer(this.out, this.fMs);
  }
  /* the settings that change what the scene is made of */
  dress(P: Settings): void {
    const shape = [P.curveX, P.curveY, P.corner].join();
    if (shape !== this.shape) {
      this.shape = shape;
      this.mBezel.geometry.dispose();
      this.mGlass.geometry.dispose();
      this.mBezel.geometry = bezel(P);
      this.mGlass.geometry = slab(P);
      this.r.shadowMap.needsUpdate = true;
    }
    const base = PLASTIC[+P.caseCol],
      y = P.yellow * 0.8,
      /* plastic() in room.glsl */
      old = [base[0] * 1.02 + 0.02, base[1] * 0.8 + 0.01, base[2] * 0.42],
      [r, g, b] = base.map((v, i) => v + (old[i] - v) * y);
    this.plastic.color.setRGB(r, g, b);
    if (+P.caseCol === 0 || +P.caseCol > 3) this.dark.color.setRGB(0.04, 0.038, 0.035);
    else this.dark.color.setRGB(r * 0.45, g * 0.45, b * 0.45);
    const [dr, dg, db] = DESK[+P.desk];
    this.desk.color.setRGB(dr, dg, db);
    for (const k of SLAB_SETTINGS) this.u['p_' + k].value = Number(P[k]);
  }
  /* Draws the scene, then resolves it into fb. The tube binds its own vertex array again
     afterwards: everything else it relies on is as WebGL starts. */
  draw(fb: WebGLFramebuffer, { P, c, s, sFlat, yaw, pitch, amb }: Shot): void {
    const { gl, r, cam, u } = this,
      { width: w, height: h } = this.out;
    this.dress(P);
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
    cam.near = far * 0.1;
    cam.far = far + 60;
    cam.updateProjectionMatrix();
    u.uRes.value.set(w, h);
    u.uC.value.set(...c);
    u.uS.value = sFlat;
    u.uAmb3.value.setRGB(amb[0], amb[1], amb[2]);
    /* Three divides what a surface sends back by pi, the shaders of the tube do not */
    this.sun.color.setRGB(amb[0] * KEY[0], amb[1] * KEY[1], amb[2] * KEY[2]);
    this.sun.intensity = 1.05 * Math.PI;
    this.fill.color.setRGB(amb[0], amb[1], amb[2]);
    this.fill.intensity = 0.16 * Math.PI;
    r.resetState();
    r.setRenderTarget(this.out);
    r.render(this.scene, cam);
    r.resetState();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fMs);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
}
