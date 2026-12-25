/* Photographie chaque preset à trois distances, pour juger un changement de rendu sur pièces.
   node test/gallery.ts [fichier] [--out=dossier] [--before=dossier] [--only=mot,…]
                        [--size=1280x800] [--soft]
   --out     où écrire les images et index.html (gallery/courant par défaut)
   --before  une galerie précédente : dans index.html, un clic alterne l'ancienne et la nouvelle
   --only    presets et scènes dont le nom contient l'un de ces mots
   --soft    rendu logiciel, comme les tests : lent, mais sans carte graphique
   La page est figée comme dans les tests : sur une même machine, les images ne changent
   que si le rendu change. */
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { harness } from './harness.ts';

const args = process.argv.slice(2);
const opt = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const root = join(import.meta.dirname, '..');
const target = args.find((a) => !a.startsWith('--')) ?? join(root, 'dist/crt-workbench.html');
const remote = /^\w+:\/\//.test(target);
if (!remote && !existsSync(target)) {
  console.error(`Rien à photographier : ${target} n'existe pas. Lancer npm run build.`);
  process.exit(2);
}
const url = remote ? target : pathToFileURL(resolve(target)).href;
const out = resolve(opt('out') ?? join(root, 'gallery/courant'));
const before = opt('before') ? resolve(opt('before')!) : undefined;
const only = opt('only')?.toLowerCase().split(',');
const [W = 1280, H = 800] = (opt('size') ?? '').split('x').map(Number).filter(Boolean);
const soft = args.includes('--soft');
mkdirSync(out, { recursive: true });

await using browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: [
    ...(soft
      ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist']),
    '--mute-audio',
  ],
});
const ctx = await browser.newContext({
  viewport: { width: W, height: H },
  locale: 'en-GB',
  timezoneId: 'UTC',
});
/* rien ne sort de la machine : la police du boîtier est alors celle de repli */
await ctx.route(/^https?:\/\/(?!localhost:|127\.0\.0\.1:)/, (r) =>
  r.fulfill({ status: 200, contentType: 'text/css', body: '' }),
);
await ctx.addInitScript(harness, false);
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror : ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.CRT, null, { timeout: 15000, polling: 100 });

const renderer = await page.evaluate(() => {
  const g = CRT.tube.gl,
    e = g.getExtension('WEBGL_debug_renderer_info');
  return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'inconnu';
});
if (!soft && /swiftshader/i.test(renderer))
  console.warn('Pas de carte graphique disponible : rendu logiciel, donc lent.');

/* panneau fermé, machine démarrée */
await page.evaluate(() => {
  document.getElementById('bPan')!.click();
  T.reset(1);
  T.run(12);
  T.frame(2);
});

interface Shot {
  file: string;
  label: string;
  /* durée d'une image, en millisecondes */
  ms: number;
}
interface Row {
  title: string;
  shots: Shot[];
}
type Where = 'monitor' | 'glass' | { x: number; y: number; s: number };

const rows: Row[] = [];
let row: Row;
const seedOf = (s: string) => createHash('sha1').update(s).digest().readInt32LE(0);
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const wanted = (name: string) => !only || only.some((w) => name.toLowerCase().includes(w));
const scene = (title: string) => {
  row = { title, shots: [] };
  rows.push(row);
  return row;
};
const report = (r: Row) =>
  console.log(`${r.title} : ${r.shots.map((s) => s.ms.toFixed(1)).join(', ')} ms par image`);

/* dessine n images et attend la carte graphique : sans cela, leur coût retomberait sur la mesure suivante */
const frames = (n: number) =>
  page.evaluate((n) => {
    T.frame(n);
    const g = CRT.tube.gl;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
  }, n);
/* dessine n images, puis enregistre la suivante */
async function shot(label: string, n = 30) {
  const t0 = performance.now();
  await frames(n);
  const ms = (performance.now() - t0) / n;
  /* la toile ne garde son image que jusqu'à la fin de la tâche qui l'a dessinée */
  const data = await page.evaluate(() => (T.frame(), CRT.tube.cv.toDataURL('image/png')));
  const file = `${slug(row.title)}-${label}.png`;
  writeFileSync(join(out, file), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
  row.shots.push({ file, label, ms });
}
const look = (w: Where) =>
  page.evaluate((w) => CRT.view(typeof w === 'string' ? CRT.tube.fit(w) : w), w);
const type = (line: string, s = 2) =>
  page.evaluate(
    ([l, s]) => {
      CRT.comp.text(l + '\n');
      T.run(s);
    },
    [line, s] as const,
  );
/* retour à l'invite, écran vide */
const home = () =>
  page.evaluate(() => {
    const c = CRT.comp;
    for (let n = 0; c.prog && n < 5; n++) c.quit();
    c.key('Break');
    T.run(1);
    c.text('CLS\n');
    T.run(1);
  });
const load = (name: string) =>
  page.evaluate(
    ([n, seed]) => {
      T.reset(seed);
      CRT.preset(n);
      CRT.tube.pt = 99;
    },
    [name, seedOf(name)] as const,
  );
/* gros plan sur la frontière entre la barre blanche et la jaune */
const edge = () =>
  page.evaluate(() => {
    const { P } = CRT;
    return {
      x: P.hpos - (1.33333 * P.hsize * (1 - P.hcoll) * 5) / 7,
      y: P.vpos + 0.1 * (1 - P.collapse),
      s: 0.00012,
    };
  });

/* ── chaque preset : du texte vu de loin, des barres vues de près, puis de très près ── */
const names = await page.evaluate(() => Object.keys(CRT.PRESETS));
for (const name of names.filter(wanted)) {
  const r = scene(name);
  await home();
  await load(name);
  /* le preset a pu changer le mode vidéo, donc ce qui restait à l'écran */
  await home();
  await type('DIR', 6);
  await look('monitor');
  await shot('monitor', 60);
  await type('BARS');
  await look('glass');
  await shot('glass', 45);
  await look(await edge());
  await shot('macro');
  report(r);
}

/* ── scènes à part, sur le preset par défaut ── */
const FIRST = names[0]!;
const extras: Record<string, () => Promise<void>> = {
  async Desktop() {
    await type('DESK', 3);
    await look('monitor');
    await shot('monitor', 60);
    await look('glass');
    await shot('glass');
  },
  async 'White field'() {
    await type('WHITE');
    await look('glass');
    await shot('glass', 60);
    await look({ x: 1.02, y: 0.74, s: 0.0005 });
    await shot('corner');
  },
  async 'Convergence grid'() {
    await type('GRID');
    await look('glass');
    await shot('glass', 60);
    await look({ x: 1.02, y: 0.74, s: 0.0005 });
    await shot('corner');
  },
  async Degauss() {
    await type('BARS');
    await look('glass');
    await frames(45);
    await page.evaluate(() => CRT.host.degauss());
    await shot('glass', 8);
    await frames(150);
  },
  async Magnet() {
    await type('BARS');
    await look('glass');
    await page.evaluate(() => {
      CRT.tube.mag = [0.45, 0.2, 0.34];
    });
    await shot('glass', 45);
    await page.evaluate(() => {
      CRT.tube.mag = [0, 0, 0];
      CRT.tube.res = [0, 0, 0];
    });
  },
  async 'Switched off'() {
    await type('DIR', 6);
    await look('monitor');
    await page.evaluate(() => CRT.host.power(false));
    await shot('monitor', 300);
    await look('glass');
    await shot('glass');
    await look({ x: 0.2, y: 0.1, s: 0.00012 });
    await shot('macro');
  },
  /* suit « Switched off » : c'est l'allumage qui est photographié */
  async 'Warming up'() {
    await look('monitor');
    await page.evaluate(() => {
      if (CRT.tube.on) CRT.host.power(false);
    });
    await frames(300);
    await page.evaluate(() => CRT.host.power(true));
    await shot('monitor', 50);
    /* la démagnétisation de l'allumage doit être finie avant la scène suivante */
    await page.evaluate(() => T.run(12));
    await frames(180);
    await page.evaluate(() => {
      CRT.tube.pt = 99;
    });
  },
};
for (const [title, play] of Object.entries(extras)) {
  if (!wanted(title)) continue;
  const r = scene(title);
  await home();
  await load(FIRST);
  await home();
  await play();
  report(r);
}

/* ── la page qui les montre ── */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const old = (file: string) =>
  before && existsSync(join(before, file))
    ? relative(out, join(before, file)).replace(/\\/g, '/')
    : undefined;
const figure = (s: Shot) => {
  const b = old(s.file);
  return `<figure><img loading="lazy" src="${esc(s.file)}" data-new="${esc(s.file)}"${b ? ` data-old="${esc(b)}"` : ''} alt="">
<figcaption>${esc(s.label)}, ${s.ms.toFixed(1)} ms par image${b ? ' <b>après</b>' : before ? ' (nouvelle)' : ''}</figcaption></figure>`;
};
const all = rows.flatMap((r) => r.shots);
const mean = all.reduce((n, s) => n + s.ms, 0) / Math.max(1, all.length);
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html>
<html lang="fr">
<meta charset="utf-8">
<title>Galerie CRT</title>
<style>
body { margin: 24px; background: #111; color: #ddd; font: 14px/1.4 system-ui, sans-serif; }
h1 { font-size: 18px; }
h2 { font-size: 15px; margin: 28px 0 8px; }
p { color: #999; max-width: 70ch; }
.row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
figure { margin: 0; }
img { width: 100%; display: block; cursor: pointer; }
figcaption { color: #999; font-size: 12px; padding: 4px 0; }
figcaption b { color: #fc6; }
</style>
<h1>Galerie CRT</h1>
<p>${esc(new Date().toLocaleString('fr-FR'))}. ${W} × ${H}, ${esc(renderer)}.
En moyenne ${mean.toFixed(1)} ms par image.
${
  before
    ? `Comparée à ${esc(relative(out, before))} : un clic sur une image alterne l'ancienne et la nouvelle, la touche B les alterne toutes.`
    : 'Un clic ouvre l’image en grand.'
}</p>
${rows
  .map(
    (r) => `<h2>${esc(r.title)}</h2>\n<div class="row">\n${r.shots.map(figure).join('\n')}\n</div>`,
  )
  .join('\n')}
<script>
const flip = (i) => {
  if (!i.dataset.old) return false;
  const was = i.getAttribute('src') === i.dataset.old;
  i.src = was ? i.dataset.new : i.dataset.old;
  i.nextElementSibling.querySelector('b').textContent = was ? 'après' : 'avant';
  return true;
};
document.addEventListener('click', (e) => {
  if (e.target instanceof HTMLImageElement && !flip(e.target)) open(e.target.src);
});
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'b') document.querySelectorAll('img').forEach(flip);
});
</script>
`,
);
console.log(
  `${all.length} images dans ${out}, ${mean.toFixed(1)} ms par image en moyenne (${renderer})`,
);
