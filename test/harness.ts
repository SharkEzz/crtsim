/* Ce que les tests et la galerie installent dans la page avant son démarrage. */
import type {} from '#/main.ts';

/* Dans la page : hasard et horloge figés, boucle d'affichage remplacée par T.run(). */
export function harness(gl: boolean) {
  let seed = 1;
  let now = Date.UTC(2026, 0, 15, 10, 30);
  let perf = 0;
  const RealDate = Date;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.Date = class extends RealDate {
    constructor(...a: []) {
      super(...(a.length ? a : ([now] as unknown as [])));
    }
    static override now() {
      return now;
    }
  } as DateConstructor;
  performance.now = () => (perf += 0.02);
  window.requestAnimationFrame = () => 0;
  const hash = (a: ArrayBufferView) => {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let h = 2166136261;
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
    return (h >>> 0).toString(16);
  };
  /* un octet par case, sauf si du texte est souligné : la référence date d'avant */
  const tints = (a: Uint16Array) => (a.some((v) => v > 255) ? a : Uint8Array.from(a));
  const tools = {
    hash,
    reset(n: number) {
      seed = n;
      perf = 0;
    },
    /* fait avancer l'ordinateur sans dessiner le tube (une image coûte 170 ms en rendu logiciel) */
    run(s: number) {
      const { comp, P } = window.CRT;
      for (let i = 0; i < s * 60; i++) {
        now += 1000 / 60;
        comp.tick(1 / 60, +P.baud);
      }
    },
    /* attend que la machine ait fini d'afficher : invite de commande ou programme lancé */
    settle() {
      const { comp } = window.CRT;
      for (let i = 0; i < 90 && !(comp.prog || (comp.rd && !comp.out.length)); i++) this.run(1);
    },
    frame(n = 1, dt = 1 / 60) {
      for (let i = 0; i < n; i++) {
        now += dt * 1000;
        window.CRT.step(dt);
      }
    },
    text() {
      const { cells, c, r } = window.CRT.comp;
      const L: string[] = [];
      for (let y = 0; y < r; y++)
        L.push(String.fromCharCode(...cells.slice(y * c, y * c + c)).trimEnd());
      return L.join('\n').trimEnd().split('\n');
    },
    pixels() {
      const g = window.CRT.tube.gl;
      window.CRT.tube.srcOk = false;
      if (window.CRT.tube.on) window.CRT.tube.pt = 99; /* tube déjà chaud */
      this.frame();
      const a = new Uint8Array(g.drawingBufferWidth * g.drawingBufferHeight * 4);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.readPixels(0, 0, g.drawingBufferWidth, g.drawingBufferHeight, g.RGBA, g.UNSIGNED_BYTE, a);
      let lit = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] > 60) lit++;
      const o: { visible: boolean; glError: number; gl?: string } = {
        visible: lit > 200,
        glError: g.getError(),
      };
      if (gl) o.gl = hash(a);
      return o;
    },
    snap() {
      const { comp } = window.CRT;
      return {
        text: this.text(),
        colours: hash(tints(comp.at)),
        px: hash(comp.px),
        ...this.pixels(),
      };
    },
  };
  window.T = tools;
  return tools;
}
declare global {
  var T: ReturnType<typeof harness>;
}
