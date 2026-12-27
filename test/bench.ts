/* Measures what each pass of the tube costs on the graphics card, in milliseconds per frame.
   node test/bench.ts [file] [--presets=Name;Name] [--set=setting=value,…] [--size=1280x800]
   To compare two versions: build the old one in a separate folder (see CLAUDE.md) and run
   this script on each of the two files.
   Each pass is waited for before the next one, which adds about 0.3 ms to it: compare the
   lines with each other, not their sum with the duration of a frame. */
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { harness } from './harness.ts';

const args = process.argv.slice(2);
const opt = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const target =
  args.find((a) => !a.startsWith('--')) ??
  join(import.meta.dirname, '..', 'dist/crt-workbench.html');
if (!existsSync(target)) {
  console.error(`Nothing to measure: ${target} does not exist. Run npm run build.`);
  process.exit(2);
}
/* one preset in RGB and one in composite: the decoder does not cost the same */
const presets = (opt('presets') ?? 'Colour monitor, well kept;Family television').split(';');
const forced = (opt('set') ?? '')
  .split(',')
  .filter(Boolean)
  .map((kv) => kv.split('=') as [string, string]);
const [W = 1280, H = 800] = (opt('size') ?? '').split('x').map(Number).filter(Boolean);

await using browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.route(/^https?:\/\//, (r) =>
  r.fulfill({ status: 200, contentType: 'text/css', body: '' }),
);
await ctx.addInitScript(harness, false);
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror: ' + e.message));
await page.goto(pathToFileURL(resolve(target)).href);
await page.waitForFunction(() => window.CRT, null, { polling: 100 });

const rows = await page.evaluate(
  ([presets, forced]) => {
    const { comp, tube } = CRT;
    const gl = tube.gl;
    document.getElementById('bPan')!.click();
    T.reset(1);
    T.run(20);
    comp.text('BARS\n');
    T.run(2);
    /* the real clock: the page's one is frozen by the harness */
    const now = Performance.prototype.now.bind(performance);
    const spent: Record<string, number> = {};
    const px = new Uint8Array(4);
    const draw = tube.draw.bind(tube);
    tube.draw = (name, fb, U, vp) => {
      const t0 = now();
      draw(name, fb, U, vp);
      /* reading a pixel of the canvas forces the card to finish what comes before */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      spent[name] = (spent[name] ?? 0) + now() - t0;
    };
    /* the 3D scene does not go through draw(); an old version does not have it */
    const draw3 = tube.draw3?.bind(tube);
    if (draw3)
      tube.draw3 = (shot) => {
        const t0 = now();
        draw3(shot);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        spent['3d'] = (spent['3d'] ?? 0) + now() - t0;
      };
    const out: { preset: string; view: string; ms: Record<string, number> }[] = [];
    for (const p of presets)
      for (const view of ['monitor', 'glass'] as const) {
        CRT.preset(p);
        tube.pt = 99;
        for (const [k, v] of forced)
          if (!CRT.set(k as never, v as never, true)) throw Error('setting refused: ' + k);
        CRT.view(tube.fit(view));
        /* the power light finishes coming on: until then, the scene is redone every frame */
        T.frame(60);
        for (const k in spent) delete spent[k];
        const n = 80;
        T.frame(n);
        out.push({
          preset: p,
          view,
          ms: Object.fromEntries(Object.entries(spent).map(([k, t]) => [k, t / n])),
        });
      }
    return out;
  },
  [presets, forced] as const,
);
const passes = [...new Set(rows.flatMap((r) => Object.keys(r.ms)))];
console.log(''.padEnd(34) + passes.map((p) => p.padStart(6)).join('') + ' total'.padStart(8));
for (const r of rows)
  console.log(
    `${r.preset.slice(0, 24).padEnd(25)}${r.view.padEnd(9)}` +
      passes.map((p) => (r.ms[p] !== undefined ? r.ms[p].toFixed(2) : '-').padStart(6)).join('') +
      Object.values(r.ms)
        .reduce((a, b) => a + b, 0)
        .toFixed(2)
        .padStart(8),
  );
console.log(
  await page.evaluate(() => {
    const g = CRT.tube.gl,
      e = g.getExtension('WEBGL_debug_renderer_info');
    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown GPU';
  }),
);
