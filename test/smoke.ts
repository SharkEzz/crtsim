/* Rejoue un scénario complet dans Chromium et compare le résultat à une référence.
   node test/smoke.ts <url|fichier> [--write] [--gl] [--golden=fichier] [--only=section,…]
   Chaque section tourne dans son propre Chromium, quelques-unes à la fois.
   --write  enregistre la référence au lieu de comparer
   --gl     compare aussi l'image WebGL au pixel près (dépend de la machine) */
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Desk } from '#/desktop/desk.ts';
import type { Media } from '#/programs/media.ts';
import type {} from '#/main.ts';
import { harness } from './harness.ts';

type Results = Record<string, unknown>;
/* ce qu'une section envoie au processus principal */
interface Report {
  results: Results;
  errors: string[];
}

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--'));
if (!target) {
  console.error('Usage : node test/smoke.ts <url|fichier> [--write] [--gl] [--golden=fichier]');
  process.exit(2);
}
const url = /^\w+:\/\//.test(target) ? target : pathToFileURL(target).href;
const GL = args.includes('--gl');
const golden =
  args.find((a) => a.startsWith('--golden='))?.slice(9) ?? join(import.meta.dirname, 'golden.json');

/* les plus longues d'abord */
const SECTIONS = [
  'pointer',
  'presets-0',
  'presets-1',
  'presets-2',
  'tube',
  'programs',
  'commands',
  'basic',
  'files',
  'desk',
  'panel',
  'fixes',
  'fixes-2',
  'live',
];
const only = args
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .split(',');
const section = args.find((a) => a.startsWith('--section='))?.slice(10);
if (!section) {
  await main();
  process.exit();
}

/* ───────── une section, dans un processus à part ───────── */
const results: Results = {};
const errors: string[] = [];
const seedOf = (s: string) => createHash('sha1').update(s).digest().readInt32LE(0);

declare global {
  var click: (x: number, y: number) => void;
}

await using browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

async function open(init?: () => void, live = false) {
  const ctx = await browser.newContext({
    viewport: { width: 1000, height: 420 },
    locale: 'en-GB',
    timezoneId: 'UTC',
    acceptDownloads: true,
  });
  await ctx.route(/^https?:\/\/(?!localhost:51|localhost:41|127\.0\.0\.1:)/, (r) =>
    r.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await ctx.route('http://localhost:8080/**', (r) =>
    r.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"LOCAL "}}]}\n\ndata: {"choices":[{"delta":{"content":"ANSWER"}}]}\n\ndata: [DONE]\n\n',
    }),
  );
  if (!live) await ctx.addInitScript(harness, GL);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  await page.goto(url, { waitUntil: 'load' });
  await page
    .waitForFunction(() => window.CRT, null, { timeout: 15000 })
    .catch((cause) => {
      throw Error('La page ne démarre pas.\n' + errors.join('\n'), { cause });
    });
  await page.waitForTimeout(300);
  return page;
}

let page: Page;
const reset = (name: string) => page.evaluate((n) => T.reset(n), seedOf(name));
/* une étape jouée dans la page */
async function step<A = undefined>(name: string, fn: (arg: A) => unknown, arg?: A) {
  await reset(name);
  results[name] = await page.evaluate(fn as (arg: unknown) => unknown, arg);
}
/* une étape jouée d'ici, avec la vraie souris et le vrai clavier */
async function drive(name: string, fn: () => Promise<unknown>) {
  await reset(name);
  results[name] = await fn();
}
/* tape une ligne au clavier de la machine et attend */
const cmd = (line: string, s = 6) =>
  step(
    '> ' + line,
    ([l, s]) => {
      CRT.comp.text(l + '\n');
      T.run(s);
      T.settle();
      return T.snap();
    },
    [line, s] as const,
  );
const brk = () =>
  page.evaluate(() => {
    if (CRT.comp.prog) CRT.comp.quit();
    CRT.comp.key('Break');
    T.run(1);
    CRT.comp.text('CLS\n');
    T.run(1);
  });

/* ouvre une page déjà démarrée, curseur prêt ; res : finesse du rendu, 0.5 coûte quatre fois moins */
const ready = async (res = 1) => {
  page = await open();
  await page.evaluate((r) => CRT.set('res', r), res);
  await page.evaluate(() => (T.reset(1), T.run(20), CRT.comp.text('CLS\n'), T.run(1)));
};

const run: Record<string, () => Promise<void>> = {};
/* ── démarrage et commandes ── */
run.commands = async () => {
  page = await open();
  await step('boot', () => (T.run(20), T.snap()));
  for (const c of [
    'HELP',
    'HELP PLAY',
    'DIR',
    'DIR BASIC',
    'TREE',
    'TYPE README.TXT',
    'TYPE SERVICE.TXT',
    'CALC 2^10/3',
    '= SIN(1)*4',
    'SYSINFO',
    'CAL 3 2027',
    'DATE',
    'TODO buy tubes',
    'TODO',
    'TODO DONE 1',
    'MD WORK',
    'CD WORK',
    'CD ..',
    'COPY README.TXT COPY.TXT',
    'REN COPY.TXT OLD.TXT',
    'DEL OLD.TXT',
    'ECHO HI',
    'COLOR',
    'COLOR 11',
    'SET',
    'SET NOISE',
    'SET NOISE .2',
    'PRESET',
    'PRESET VHS',
    'PRESET WELL KEPT',
    'PLAY',
    'TIMER 10 TEA',
    'TIMER',
    'NOSUCH',
    'TYPE NOSUCH',
  ]) {
    await cmd(c);
  }
  await step('complete', () => {
    CRT.comp.text('TYPE PHO');
    CRT.comp.key('Tab');
    T.run(1);
    CRT.comp.key('Escape');
    CRT.comp.key('ArrowUp');
    T.run(1);
    return T.snap();
  });
  await brk();
  for (const m of [40, 240, 400, 480, 80]) await cmd('MODE ' + m, 3);
  await brk();
};

/* ── BASIC et éditeur ── */
run.basic = async () => {
  await ready();
  await cmd('BASIC', 2);
  await cmd('PRINT 1+2;" ";LEFT$("ORISON",3);" ";7 MOD 4', 2);
  await cmd('10 FOR I=1 TO 3:PRINT I*I:NEXT I', 1);
  await cmd('RUN', 3);
  await cmd('LIST', 2);
  await cmd('PRINT 1/', 2);
  await cmd('GOTO 99', 2);
  for (const p of ['FERN', 'SINE', 'SPIRO', 'MAZE', 'TUBE']) {
    await cmd(`LOAD "${p}"`, 3);
    await step('RUN ' + p, () => {
      CRT.comp.text('RUN\n');
      T.run(6);
      return T.snap();
    });
    await page.evaluate(() => (CRT.comp.key('Break'), T.run(1)));
  }
  await cmd('BYE', 2);
  await brk();
  await page.evaluate(() => CRT.preset('Colour monitor, well kept'));

  await cmd('EDIT TEST.TXT', 2);
  await step('edit', () => {
    const c = CRT.comp;
    c.text('Hello tube\nsecond line');
    for (const k of ['ArrowUp', 'Home', 'Delete', 'End', 'Backspace', 'Enter', 'Tab']) c.key(k);
    c.text('x'.repeat(100));
    T.run(1);
    const s = T.snap();
    c.key('Escape');
    T.run(1);
    return s;
  });
  await cmd('TYPE TEST.TXT', 3);
  await brk();
};

/* ── programmes ── */
run.programs = async () => {
  await ready();
  for (const p of [
    'BARS',
    'WHITE',
    'GRID',
    'STARS',
    'CUBE',
    'PLASMA',
    'SCOPE',
    'FIRE',
    'TUNNEL',
    'COPPER',
    'CODE',
    'LIFE',
    'MANDEL',
    'CLOCK',
    'DEMO',
  ]) {
    await cmd(p, 3);
    await brk();
  }
  for (const p of ['SNAKE', 'BRICKS', 'LANDER']) {
    await cmd(p, 1);
    await step(p + ' play', () => {
      const c = CRT.comp;
      c.key('Enter');
      c.text(' ');
      for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
        c.key(k);
        T.run(0.7);
      }
      c.mouse(0.4, 0.5, 1);
      T.run(3);
      return { ...T.snap(), score: (c.prog as { score?: number } | null)?.score };
    });
    await brk();
  }
};

/* ── bureau ── */
run.desk = async () => {
  await ready();
  await cmd('DESK', 1);
  const icons = ['files', 'notes', 'paint', 'calc', 'clock', 'music', 'mines', 'tube'];
  for (const [i, id] of icons.entries()) {
    await step(
      'desk ' + id,
      (i) => {
        const c = CRT.comp;
        const desk = () => c.prog as Desk | null;
        const click = (x: number, y: number) => {
          c.mouse(x / c.W, y / c.H, 1);
          T.run(0.05);
          c.mouse(x / c.W, y / c.H, 0);
          T.run(0.05);
        };
        click(36 + ((i / 6) | 0) * 74, 24 + (i % 6) * 31);
        const w = desk()?.top;
        const title = w?.t;
        c.text('12+3=');
        c.key('Enter');
        for (const [x, y] of [
          [0.2, 0.3],
          [0.5, 0.5],
          [0.7, 0.6],
        ]) {
          const top = desk()?.top;
          if (top) click(top.x + top.w * x, top.y + top.h * y);
        }
        T.run(1);
        return { title, windows: desk()?.w?.map((w) => w.id), ...T.snap() };
      },
      i,
    );
    await page.evaluate(() => {
      for (let n = 0; n < 6 && (CRT.comp.prog as Desk | null)?.top; n++) CRT.comp.key('Escape');
      T.run(0.2);
    });
  }
  await step('desk menu', () => {
    const c = CRT.comp;
    c.mouse(20 / c.W, 4 / c.H, 1);
    T.run(0.1);
    c.mouse(20 / c.W, 4 / c.H, 0);
    T.run(0.1);
    return T.snap();
  });
  await brk();
};

/* ── vraie souris, vrai clavier, musique ── */
run.pointer = async () => {
  await ready(0.5);
  const bar = (id: string) => page.click('#' + id);
  const at = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        const { tube } = CRT;
        const v = tube.view;
        /* toTube() à l'envers : on part de la projection à plat, puis on corrige l'écart */
        let X = (x - v.x) / v.s + tube.cw / 2,
          Y = tube.ch / 2 - (y - v.y) / v.s;
        for (let i = 0; i < 12; i++) {
          const [a, b] = tube.toTube(X, Y);
          X += (x - a) / v.s;
          Y -= (y - b) / v.s;
        }
        return [X, Y] as const;
      },
      [x, y] as const,
    );
  const ui = () =>
    page.evaluate(() => ({
      note: document.getElementById('note')!.textContent,
      pressed: Object.fromEntries(
        [...document.querySelectorAll('[aria-pressed]')].map((b) => [
          b.id,
          b.getAttribute('aria-pressed'),
        ]),
      ),
      zoom: document.getElementById('bZoom')!.textContent,
      panel: !document.getElementById('panel')!.hidden,
      on: CRT.tube.on,
      mode: CRT.tube.mode,
      view: Object.fromEntries(Object.entries(CRT.tv).map(([k, v]) => [k, +v.toFixed(6)])),
    }));
  await drive('ui start', ui);
  await drive('click wakes sound', async () => {
    await page.mouse.click(...(await at(0, 0)));
    return { ...(await ui()), sound: await page.evaluate(() => CRT.snd.on) };
  });
  await step('sound buffers', () => {
    const out: Record<string, string> = {};
    const walk = (o: object, path: string, depth: number) => {
      for (const [k, v] of Object.entries(o)) {
        if (v instanceof AudioBuffer) out[path + k] = `${v.length} ${T.hash(v.getChannelData(0))}`;
        else if (
          depth < 3 &&
          v &&
          (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)
        )
          walk(v, path + k + '.', depth + 1);
      }
    };
    walk(CRT.snd, '', 0);
    return out;
  });
  await drive('typing', async () => {
    await page.keyboard.type('ECHO TYPED');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    return page.evaluate(() => (T.run(2), T.text()));
  });
  await drive('pointer on glass', async () => {
    const out: number[][] = [];
    for (const [x, y] of [
      [0, 0],
      [-1, 0.6],
      [1.1, -0.8],
      [1.6, 0],
    ] as const) {
      await page.mouse.move(...(await at(x, y)));
      out.push(await page.evaluate(() => [CRT.comp.ms.x, CRT.comp.ms.y].map((v) => +v.toFixed(2))));
    }
    return out;
  });
  await drive('drag bright knob', async () => {
    const [x, y] = await at(0.42, -1.35);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y);
    await page.mouse.move(x + 40, y);
    await page.mouse.up();
    return page.evaluate(() => [
      CRT.P.bright,
      document.querySelector<HTMLInputElement>('#n-bright')!.value,
    ]);
  });
  for (const [name, f] of [
    ['zoom button', () => bar('bZoom')],
    ['zoom F2', () => page.keyboard.press('F2')],
    [
      'wheel',
      async () => {
        await page.mouse.move(300, 150);
        await page.mouse.wheel(0, -240);
        await page.waitForTimeout(100);
      },
    ],
    [
      'drag view',
      async () => {
        await page.mouse.move(300, 150);
        await page.mouse.down();
        await page.mouse.move(330, 170);
        await page.mouse.move(360, 180);
        await page.mouse.up();
      },
    ],
    ['zoom out', () => page.evaluate(() => CRT.zoom('monitor'))],
    [
      'magnet',
      async () => {
        await bar('bMag');
        await page.mouse.move(300, 150);
        await page.mouse.move(310, 150);
      },
    ],
    ['magnet off', () => bar('bMag')],
    ['degauss', () => bar('bDeg')],
    ['power off', () => bar('bPow')],
    ['power on', () => bar('bPow')],
    ['mute', () => bar('bSnd')],
    ['settings hidden', () => bar('bPan')],
    ['settings shown', () => bar('bPan')],
  ] as const)
    await drive(name, async () => {
      await f();
      const degaussing = await page.evaluate(() => CRT.tube.degT === 0);
      await page.evaluate(() => T.frame(10, 0.1));
      return {
        ...(await ui()),
        degaussing,
        mag: await page.evaluate(() => CRT.tube.mag.map((v) => +v.toFixed(4))),
      };
    });

  /* tourner autour du moniteur : partout de loin, sauf sur le verre quand un programme tourne ;
     de près, avec Maj seulement */
  const turn = async (from: readonly [number, number], dx: number, dy: number) => {
    const [x, y] = await at(...from);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2);
    await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
    return page.evaluate(() => {
      T.frame(10, 0.1);
      const { P, tube, comp } = CRT;
      return [P.camYaw, P.camPitch, tube.yaw, tube.pitch, tube.mode, !!comp.prog];
    });
  };
  await drive('turn the set', async () => {
    const glass = [0, 0] as const,
      plastic = [-1.54, 0.3] as const;
    const o: Record<string, unknown> = {
      plastic: await turn(plastic, 100, 50),
      glass: await turn(glass, -50, 0),
    };
    await page.evaluate(() => (T.settle(), CRT.comp.text('EDIT\n'), T.settle(), T.frame(2)));
    o.glassTaken = await turn(glass, -50, 0);
    o.plasticStill = await turn(plastic, 25, 0);
    await page.evaluate(() => (CRT.comp.quit(), CRT.zoom('glass'), T.frame(10, 0.1)));
    o.close = await turn(glass, -50, 0);
    await page.keyboard.down('Shift');
    o.closeShift = await turn(glass, 50, 0);
    /* le cran près de zéro */
    o.notch = await turn(glass, -120, 0);
    await page.keyboard.up('Shift');
    await page.evaluate(
      () => (CRT.zoom('monitor'), CRT.set('camYaw', 0), CRT.set('camPitch', 0), T.frame(10, 0.1)),
    );
    return o;
  });

  await drive('music', async () => {
    await page.evaluate(
      () => (CRT.comp.key('Break'), T.run(14), CRT.comp.text('PLAY NIGHT\n'), T.run(3)),
    );
    await page.waitForTimeout(300);
    return page.evaluate(() => {
      T.frame(3);
      const o = {
        playing: CRT.host.playing(),
        title: CRT.pl.on?.title,
        events: CRT.pl.on!.ev.length,
        notes: T.hash(new TextEncoder().encode(JSON.stringify(CRT.pl.on!.ev))),
        stopped: false,
      };
      CRT.host.music(null);
      o.stopped = !CRT.host.playing();
      return o;
    });
  });
  await brk();
};

/* ── panneau ── */
run.panel = async () => {
  await ready();
  /* le haut du panneau est replié au départ : les boutons qu'on y clique doivent être visibles */
  await page.evaluate(
    () => void ((document.getElementById('more') as HTMLDetailsElement).open = true),
  );
  await step('panel', () => ({
    settings: document.querySelectorAll('#ctl .p').length,
    groups: [...document.querySelectorAll('#ctl summary')].map((e) => e.textContent),
    text: T.hash(new TextEncoder().encode(document.getElementById('ctl')!.textContent)),
    presets: [...document.querySelectorAll<HTMLOptionElement>('#preset option')].map(
      (e) => e.value,
    ),
  }));
  await drive('find', async () => {
    await page.fill('#find', 'curv');
    const n = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#ctl .p')]
        .filter((e) => !e.hidden)
        .map((e) => e.dataset.s),
    );
    await page.fill('#find', '');
    return n;
  });
  await step('slider and number', () => {
    const input = (id: string) => document.getElementById(id) as HTMLInputElement;
    const s = input('s-decay');
    s.value = '0.5';
    s.dispatchEvent(new Event('input'));
    const a = CRT.P.decay;
    const n = input('n-curveX');
    n.value = '0,33';
    n.dispatchEvent(new Event('change'));
    const c = input('s-lace');
    c.click();
    const b = [CRT.P.curveX, CRT.P.lace, s.closest('.p')!.className, input('n-decay').value];
    s.dispatchEvent(new MouseEvent('dblclick'));
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    return [a, ...b, CRT.P.decay];
  });
  await drive('save preset', async () => {
    await page.click('#bSave');
    await page.fill('#saveN', 'Mine');
    await page.press('#saveN', 'Enter');
    await page.waitForTimeout(400);
    return page.evaluate(() => [
      document.querySelector<HTMLSelectElement>('#preset')!.value,
      localStorage['crt.user'],
      localStorage['crt.set'],
    ]);
  });
  await drive('json', async () => {
    await page.click('#bIO');
    const json = await page.inputValue('#json');
    await page.fill('#json', '{oops');
    await page.click('#bLoad');
    const bad = await page.evaluate(() => [
      document.getElementById('iom')!.textContent,
      document.querySelector<HTMLSelectElement>('#preset')!.value,
      JSON.stringify(CRT.P),
    ]);
    await page.fill('#json', '{"name":"Loaded","settings":{"bright":0.4,"mask":"1","nope":3}}');
    await page.click('#bLoad');
    const good = await page.evaluate(() => [
      document.getElementById('iom')!.textContent,
      document.querySelector<HTMLSelectElement>('#preset')!.value,
      CRT.P.bright,
      CRT.P.mask,
    ]);
    await page.click('#bIO');
    return { json, bad, good };
  });
  await drive('delete preset', async () => {
    await page.click('#bSave');
    await page.click('#bDel');
    return page.evaluate(() => [
      document.querySelector<HTMLSelectElement>('#preset')!.value,
      localStorage['crt.user'],
    ]);
  });
  await drive('burn', async () => {
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#ctl button')].forEach((b) => b.click()),
    );
    return page.evaluate(() => [CRT.P.burn, T.pixels()]);
  });
  /* une couche ne change que les réglages de sa famille, deux couches s'empilent, « As the
     preset » rend la main au preset, et choisir un preset les efface */
  await drive('layers', async () => {
    const P = () => page.evaluate(() => JSON.stringify(CRT.P));
    const changed = (a: string, b: string) => {
      const x = JSON.parse(a),
        y = JSON.parse(b);
      return Object.keys(y)
        .filter((k) => x[k] !== y[k])
        .sort();
    };
    await page.selectOption('#preset', 'Family television');
    const scene = await P();
    await page.selectOption('#lay-Signal', 'Video tape, tracking lost');
    const one = await P();
    await page.selectOption('#lay-Room', 'Night desk');
    const two = await P();
    const edited = await page.evaluate(() => {
      const before = document.querySelectorAll('#ctl .p.mod').length;
      CRT.set('noise', 0.5);
      return [
        before,
        [...document.querySelectorAll('#ctl .p.mod label')].map((e) => e.textContent),
      ];
    });
    await page.waitForTimeout(400);
    const saved = await page.evaluate(() => JSON.parse(localStorage['crt.set']).layers);
    await page.selectOption('#lay-Signal', '');
    const back = await P();
    await page.selectOption('#preset', 'Amber office terminal');
    return {
      families: await page.evaluate(() => {
        const all: string[] = Object.values(CRT.OWNS).flat();
        return {
          twice: all.filter((k, i) => all.indexOf(k) !== i),
          unknown: all.filter((k) => !(k in CRT.P)),
          lists: [...document.querySelectorAll<HTMLSelectElement>('#lay select')].map(
            (e) => e.id + ' ' + e.options.length,
          ),
        };
      }),
      /* chaque couche, par son empreinte : en changer une se voit ici */
      all: await page.evaluate(() =>
        Object.entries(CRT.LAYERS).flatMap(([f, o]) =>
          Object.entries(o).map(
            ([n, v]) => `${f} / ${n} : ${T.hash(new TextEncoder().encode(JSON.stringify(v)))}`,
          ),
        ),
      ),
      signal: changed(scene, one),
      room: changed(one, two),
      edited,
      saved,
      back: changed(scene, back),
      cleared: await page.evaluate(() => [
        JSON.stringify(CRT.layers),
        [...document.querySelectorAll<HTMLSelectElement>('#lay select')].map((e) => e.value),
      ]),
    };
  });
  /* les curseurs « Age » et « Signal quality » : leur position se lit dans les réglages, et les
     déplacer n'écrit que les réglages de leur courbe */
  await step('macros', () => {
    const input = (id: string) => document.getElementById(id) as HTMLInputElement;
    const at = (n: string) => {
      CRT.preset(n);
      return `${n} : ${input('mac-age').value}, ${input('mac-signal').value}`;
    };
    const where = [
      'Colour monitor, well kept',
      'Last hours of a TV',
      'Bad antenna',
      'VHS, tracking lost',
      'Tired tube',
      'Plain, no effects',
    ].map(at);
    CRT.preset('Red gun stuck on');
    const before = { ...CRT.P } as Record<string, unknown>;
    const move = (id: string, v: string) => {
      const c = input(id);
      c.value = v;
      c.dispatchEvent(new Event('input'));
    };
    move('mac-age', '0.9');
    move('mac-signal', '0.3');
    const after = CRT.P as unknown as Record<string, unknown>;
    return {
      where,
      moved: Object.keys(after)
        .filter((k) => after[k] !== before[k])
        .map((k) => `${k} ${after[k]}`),
      /* une panne qui n'est pas de l'usure reste */
      stuck: CRT.P.stuck,
      back: [input('mac-age').value, input('mac-signal').value],
      /* la même chose par la console, et un nom inconnu */
      console: [CRT.macro('age', 0), CRT.P.dust, CRT.P.wear, CRT.macro('nope', 1)],
    };
  });
  /* le tirage au hasard choisit une couche par famille ; « Compare » garde deux jeux de réglages */
  await drive('random and compare', async () => {
    await page.selectOption('#preset', 'Family television');
    await page.click('#bRnd');
    const drawn = await page.evaluate(() => [
      JSON.stringify(CRT.layers),
      document.querySelectorAll('#ctl .p.mod').length,
    ]);
    const a = await page.evaluate(() => JSON.stringify(CRT.P));
    await page.click('#bAB');
    const copy = (await page.evaluate(() => JSON.stringify(CRT.P))) === a;
    await page.selectOption('#preset', 'Green phosphor terminal');
    await page.evaluate(() => CRT.set('vol', 0.3));
    const b = await page.evaluate(() => JSON.stringify(CRT.P));
    const label = async () => (await page.textContent('#bAB'))!.trim();
    const names = [await label()];
    await page.click('#bAB');
    names.push(await label());
    const first = await page.evaluate(() => [
      (document.getElementById('preset') as HTMLSelectElement).value,
      JSON.stringify(CRT.layers),
      CRT.P.vol,
    ]);
    /* tout revient sauf le volume, qui n'appartient à aucun des deux */
    const same = await page.evaluate((a) => JSON.stringify({ ...CRT.P, vol: 0.7 }) === a, a);
    await page.click('#bAB');
    names.push(await label());
    const second = [
      (await page.evaluate(() => JSON.stringify(CRT.P))) === b,
      await page.inputValue('#preset'),
    ];
    await page.click('#bAB');
    await page.evaluate(() => CRT.set('vol', 0.7));
    return { drawn, copy, names, first, same, second };
  });
  /* le lien porte les réglages ; l'ouvrir les applique une fois puis rend son adresse à la page */
  await drive('link', async () => {
    await page.selectOption('#preset', 'VHS, rented often');
    await page.selectOption('#lay-Room', 'Night desk');
    await page.evaluate(() => {
      CRT.set('bright', 0.25);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (t: string) => void ((window as { copied?: string }).copied = t),
        },
      });
    });
    const want = await page.evaluate(() => JSON.stringify(CRT.P));
    await page.click('#bLink');
    const hash = await page.evaluate(() => new URL((window as { copied?: string }).copied!).hash);
    const note = await page.textContent('#note');
    await page.evaluate(() => CRT.preset('Plain, no effects'));
    await page.evaluate((h) => {
      location.hash = h;
    }, hash);
    await page.waitForFunction(() => !location.hash, null, { polling: 100 });
    const read = await page.evaluate(
      (want) => [
        JSON.stringify(CRT.P) === want,
        (document.getElementById('preset') as HTMLSelectElement).value,
        JSON.stringify(CRT.layers),
      ],
      want,
    );
    /* sans presse-papiers, le lien va dans l'adresse de la page, et rien n'est relu */
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    });
    await page.click('#bLink');
    const bar = await page.evaluate((h) => [location.hash === h, CRT.unpack(h)], hash);
    const note2 = await page.textContent('#note');
    /* ce qui n'est pas un lien, ou porte des valeurs impossibles */
    const odd = await page.evaluate(() => {
      const code = (o: unknown) => '#s=' + btoa(JSON.stringify(o)).replace(/=+$/, '');
      const bad = ['', '#', '#s=', '#s=!!', '#s=bm9wZQ', code(3), code({ s: 4 }), '#x=1'].map((h) =>
        CRT.unpack(h),
      );
      const ok = CRT.unpack(
        code({ n: 'toString', s: { bright: 99, mask: 'zz', nope: 1, vol: 0.1, curveX: '0.5' } }),
      );
      return {
        bad,
        ok,
        P: [CRT.P.bright, CRT.P.mask, CRT.P.vol, CRT.P.curveX],
        name: (document.getElementById('preset') as HTMLSelectElement).value,
      };
    });
    await page.evaluate(() => history.replaceState(null, '', location.href.split('#')[0]));
    return { length: hash.length > 100 && hash.length < 3000, note, read, bar, note2, odd };
  });
  /* un preset choisi au panneau arrive en fondu ; par la console, il est immédiat */
  await drive('fade', async () => {
    /* la moyenne de l'image affichée */
    const mean = () => {
      const { tube } = CRT,
        gl = tube.gl,
        px = new Uint8Array(tube.w * tube.h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, tube.w, tube.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let s = 0;
      for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
      return s / px.length;
    };
    const [direct, start] = await page.evaluate((mean) => {
      /* un fondu resté d'une étape d'avant se termine */
      CRT.step(1);
      CRT.preset('Colour monitor, well kept');
      CRT.preset('Amber office terminal');
      CRT.step(0.02);
      return [CRT.tube.xf <= 0, (new Function('return ' + mean)() as () => number)()];
    }, mean.toString());
    await page.selectOption('#preset', 'Wooden cabinet, 1958');
    return page.evaluate(
      ([mean, direct, start]) => {
        const at = new Function('return ' + mean)() as () => number,
          { tube } = CRT,
          xf = [tube.xf];
        CRT.step(0.1);
        xf.push(tube.xf);
        const mid = at();
        CRT.step(0.4);
        xf.push(tube.xf);
        const end = at();
        return {
          direct,
          xf,
          /* à mi-chemin, l'image est entre celle d'avant et celle d'après */
          between: (mid - end) * (mid - start) < 0,
          differ: Math.abs(start - end) > 2,
        };
      },
      [mean.toString(), direct, start] as const,
    );
  });
};

/* ── fichiers, chat, données enregistrées ── */
run.files = async () => {
  await ready();
  await drive('export', async () => {
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(() => (CRT.comp.text('EXPORT PHOSPHOR.TXT\n'), T.run(2))),
    ]);
    return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')];
  });
  const drop = (name: string, type: string, make: string) =>
    page.evaluate(
      async ([name, type, make]) => {
        const body =
          make === 'png'
            ? await new Promise<Blob>((ok) => {
                const c = document.createElement('canvas');
                c.width = 40;
                c.height = 30;
                const x = c.getContext('2d')!;
                x.fillStyle = '#f80';
                x.fillRect(5, 5, 25, 15);
                c.toBlob((b) => ok(b!));
              })
            : make;
        const dt = new DataTransfer();
        dt.items.add(new File([body], name, { type }));
        dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      },
      [name, type, make] as const,
    );
  await drive('drop text', async () => {
    await drop('my note.txt', 'text/plain', 'dropped text');
    await page.waitForTimeout(300);
    return page.evaluate(
      () => (
        CRT.comp.text('TYPE MY_NOTE.TXT\n'),
        T.run(3),
        [CRT.comp.disk.get('MY_NOTE.TXT'), document.getElementById('note')!.textContent, T.text()]
      ),
    );
  });
  await drive('drop picture', async () => {
    await drop('pic.png', 'image/png', 'png');
    await page.waitForTimeout(500);
    return page.evaluate(
      () => (
        T.run(1),
        {
          name: (CRT.comp.prog as Media | null)?.name,
          note: document.getElementById('note')!.textContent,
          ...T.snap(),
        }
      ),
    );
  });
  await brk();

  /* ── chat, serveur local ── */
  const chat = async (line: string) => {
    await page.evaluate((l) => (CRT.comp.text(l + '\n'), T.run(3)), line);
    await page.waitForTimeout(300);
    return page.evaluate(() => (T.run(3), T.text()));
  };
  await drive('chat local', async () => [
    await chat('CHAT'),
    await chat('hello'),
    await chat('bye'),
  ]);

  await page.context().close();

  /* données déjà enregistrées */
  page = await open(() => {
    if (localStorage['crt.set']) return;
    localStorage['crt.set'] = JSON.stringify({
      cur: 'Kept',
      P: { bright: 0.3, mask: '2', mode: 'tv40', bogus: 1 },
    });
    localStorage['crt.user'] = JSON.stringify({ Kept: { bright: 0.3 } });
    localStorage['crt.disk'] = JSON.stringify({
      f: { 'KEPT.TXT': { t: 'still here', m: 1 } },
      x: { 'README.TXT': 1 },
      d: ['OLD'],
    });
    localStorage['crt.hi.snake'] = '77';
  });
  await step('saved data', () => {
    T.run(20);
    CRT.comp.text('DIR\nTYPE KEPT.TXT\n');
    T.run(8);
    const s = T.snap();
    return {
      preset: document.querySelector<HTMLSelectElement>('#preset')!.value,
      bright: CRT.P.bright,
      mask: CRT.P.mask,
      mode: CRT.P.mode,
      ...s,
    };
  });
  await cmd('SNAKE', 1);
  await page.context().close();

  /* window.claude présent */
  page = await open(() => {
    const sample = async (m: unknown[], { onText }: { onText: (e: { text: string }) => void }) => {
      onText({ text: 'HELLO FROM' });
      return { text: 'HELLO FROM CLAUDE, ' + m.length + ' MESSAGES' };
    };
    window.claude = { use: async () => sample as never };
  });
  await drive('chat claude', async () => {
    await page.evaluate(() => T.run(20));
    return [await chat('CHAT'), await chat('hello')];
  });
};

/* ── défauts corrigés : chaque étape rejoue ce qui échouait ── */
/* tape des lignes, rend l'écran */
const type = (name: string, ...lines: string[]) =>
  step(
    'fix ' + name,
    (lines) => {
      for (const l of lines) {
        CRT.comp.text(l + '\n');
        T.run(2);
        T.settle();
      }
      const text = T.text();
      CRT.comp.text('CLS\n');
      T.run(1);
      return text;
    },
    lines,
  );
/* un clic dans la page, en pixels de l'image */
const clicker = () =>
  page.evaluate(() => {
    window.click = (x, y) => {
      const c = CRT.comp;
      for (const b of [1, 0]) {
        c.mouse(x / c.W, y / c.H, b);
        T.run(0.05);
      }
    };
  });
run.fixes = async () => {
  await ready(0.5);
  const put = (files: Record<string, string>) =>
    page.evaluate((f) => {
      for (const [p, t] of Object.entries(f)) CRT.comp.disk.put(p, t);
    }, files);
  await clicker();
  const desk = () => cmdOnly('DESK');
  const cmdOnly = (l: string) =>
    page.evaluate((l) => (CRT.comp.text(l + '\n'), T.run(1), T.settle()), l);

  await desk();
  await step('fix desk after a game', () => {
    const c = CRT.comp;
    const prog = () => c.prog as Desk;
    prog().open('files');
    T.run(0.1);
    const zones = () => prog().z.filter((z) => z.w === prog().top).length;
    const before = zones();
    click(20, 4);
    click(20, 14 + 2 * 10 + 4);
    T.run(0.2);
    const game = !(c.prog as Partial<Desk>).w;
    c.quit();
    T.run(0.2);
    const after = zones();
    /* premier dossier de la liste */
    const w = prog().top!;
    click(w.x + 20, w.y + 16);
    return { before, game, after, dir: (w.app as unknown as { d: string }).d };
  });
  await page.evaluate(() => (CRT.comp.quit(), T.run(1)));

  await step('fix paint keeps the drawing', () => {
    const c = CRT.comp;
    const { disk } = c;
    const paint = () => {
      c.text('DESK\n');
      T.run(1);
      (c.prog as Desk).open('paint');
      T.run(0.1);
    };
    const draw = (dx: number) => {
      const w = (c.prog as Desk).top!;
      click(w.x + dx, w.y + 40);
    };
    const saved = () => T.hash(new TextEncoder().encode(disk.get('PAINT.PIC') ?? ''));
    paint();
    const none = disk.get('PAINT.PIC');
    draw(40);
    c.key('Save');
    const byKey = saved();
    draw(80);
    c.key('Escape');
    const byClose = saved();
    c.quit();
    T.run(1);
    /* New puis fermer : le dessin enregistré reste */
    paint();
    draw(120);
    const w = (c.prog as Desk).top!;
    click(w.x + 4 + 256 + 10, w.y + 4 + 50);
    c.key('Escape');
    const byNew = saved();
    c.quit();
    T.run(1);
    disk.del('PAINT.PIC');
    return { none, saved: byKey !== byClose, kept: byNew === byClose };
  });
  await page.evaluate(() => (CRT.comp.text('CLS\n'), T.run(1)));

  await put({
    'NONUM.BAS': 'PRINT 1',
    'ELSE.BAS': '5 A=1\n10 IF A THEN B=1 ELSE C=1\n20 GOTO 10',
    'LOOP.BAT': 'CLS\nLOOP',
    'BASIC/MOVED.BAS': '10 PRINT "MOVED"',
    'BASIC/COPIED.BAS': '10 PRINT "COPIED"',
  });
  await type('run without line numbers', 'RUN NONUM.BAS', 'ECHO STILL HERE');
  await type('dir pattern', 'DIR *(', 'DIR NONUM.*', 'ECHO STILL HERE');
  await type(
    'move to the root',
    'CD BASIC',
    'REN MOVED.BAS ..',
    'COPY COPIED.BAS \\',
    'CD ..',
    'RUN MOVED.BAS',
    'RUN COPIED.BAS',
    'DIR BASIC\\MOVED.BAS',
    'DIR *ED.BAS',
  );
  /* sans la correction, ces deux étapes ne rendent jamais la main */
  for (const [name, line] of [
    ['else loop', 'RUN ELSE.BAS'],
    ['batch loop', 'LOOP'],
  ])
    await step(
      'fix ' + name,
      (l) => {
        const c = CRT.comp;
        c.text(l + '\n');
        T.run(2);
        const busy = !c.rd;
        c.key('Break');
        T.run(1);
        const text = T.text();
        c.text('CLS\n');
        T.run(1);
        return { busy, prompt: !!c.rd, text };
      },
      line,
    );
  await step('fix long names', () => {
    const { disk } = CRT.comp;
    const a = disk.path('my-holiday-program-part1.bas');
    disk.put(a, '10 PRINT 1');
    const b = disk.free(disk.path('my-holiday-program-part2.bas'), '10 PRINT 2');
    const same = disk.free(a, '10 PRINT 1');
    /* noms enregistrés avant la correction */
    disk.put('ABCDEFGHIJKLMNOPQRST.BAS', '10 PRINT 3');
    const old = ['ABCDEFGHIJKLMNOPQRST', 'ABCDEFGHIJKLMNOPQRST.BAS', 'ABCDEFGHIJKLMNOPQRSTUV'];
    return { a, b, same, old: old.map((n) => disk.find(n, ['.BAS'])) };
  });
  await type(
    'long name in basic',
    'BASIC',
    '10 PRINT "LONG"',
    'SAVE "A-VERY-LONG-PROGRAM-NAME"',
    'NEW',
    'LOAD "A-VERY-LONG-PROGRAM-NAME"',
    'RUN',
    'BYE',
  );
  await step('fix import replaces nothing', async () => {
    const drop = async (t: string) => {
      await CRT.take_(new File([t], 'twice.txt', { type: 'text/plain' }));
      return document.getElementById('note')!.textContent;
    };
    const notes = [await drop('one'), await drop('two'), await drop('one')];
    return [...notes, CRT.comp.disk.get('TWICE.TXT'), CRT.comp.disk.get('TWICE-2.TXT')];
  });

  /* ── disque plein ── */
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await type('full disk', 'COPY README.TXT A.TXT', 'REN A.TXT B.TXT', 'TYPE B.TXT', 'TODO TUBES');
  await type('full disk in basic', 'BASIC', '10 PRINT 1', 'SAVE "Q"', 'BYE');
  await step('fix full disk elsewhere', async () => {
    const c = CRT.comp;
    await CRT.take_(new File(['x'], 'full.txt', { type: 'text/plain' }));
    const note = document.getElementById('note')!.textContent;
    c.text('EDIT FULL.TXT\n');
    T.run(2);
    c.text('more');
    c.key('Escape');
    T.run(0.1);
    const editor = [!!c.prog, T.text()[0]];
    c.key('Escape');
    T.run(1);
    editor.push(!!c.prog);
    c.text('DESK\n');
    T.run(1);
    const says = (['notes', 'paint'] as const).map((id) => {
      const d = c.prog as Desk;
      d.open(id);
      T.run(0.1);
      d.key('Save');
      const s = d.ms;
      d.ms = '';
      d.key('Escape');
      return s;
    });
    c.quit();
    T.run(1);
    return { note, editor, says };
  });
  await page.context().close();

  /* ── espaces insécables dans une réponse ── */
  page = await open(() => {
    const text = 'Bonjour\u00a0! Comment allez-vous\u202f?';
    window.claude = { use: async () => (async () => ({ text })) as never };
  });
  await drive('fix chat spaces', async () => {
    const say = async (l: string) => {
      await page.evaluate((l) => (CRT.comp.text(l + '\n'), T.run(3)), l);
      await page.waitForTimeout(300);
    };
    await page.evaluate(() => T.run(20));
    await say('CHAT');
    await say('salut');
    return page.evaluate(() => (T.run(3), { prompt: !!CRT.comp.rd, text: T.text() }));
  });
};

run['fixes-2'] = async () => {
  await ready(0.5);
  await clicker();

  /* ── BASIC ── */
  await page.evaluate(() => {
    const { disk } = CRT.comp;
    disk.put('DATA.BAS', '10 DATA 1,2\n20 DATA 7\n30 RESTORE 20\n40 READ A\n50 PRINT "GOT";A');
    disk.put(
      'NEXT.BAS',
      '10 FOR K=1 TO 2\n20 FOR I=1 TO 0\n30 FOR J=1 TO 2\n40 NEXT J,I,K\n50 PRINT "K";K',
    );
    disk.put('LOCATE.BAS', '10 CLS\n20 LOCATE 5.337,3.21\n30 PRINT "HELLO"');
    disk.put('CRLF.BAS', '10 PRINT 1\r\n20 PRINT 2\r\n');
  });
  await type('restore', 'RUN DATA.BAS');
  await type('next with several names', 'RUN NEXT.BAS');
  await type('locate', 'RUN LOCATE.BAS', 'ECHO VISIBLE');
  await type('windows line ends', 'RUN CRLF.BAS', 'TYPE CRLF.BAS');
  await type(
    'goto at the prompt',
    'BASIC',
    '10 PRINT "A"',
    '20 GOSUB 100',
    '30 END',
    '100 PRINT "SUB"',
    '110 RETURN',
    'GOTO 10',
    'GOSUB 100:PRINT "BACK"',
    'GOTO 99',
    '40 IF 1',
    'FOR I=1 TO 2:PRINT I:NEXT I',
    'GOTO 10',
    'BYE',
  );
  await type(
    'switches from basic',
    'BASIC',
    'SET "lace",1:PRINT GET("lace")',
    'SET "lace",0:PRINT GET("lace")',
    'L=-1:SET "lace",L:PRINT GET("lace")',
    'SET "lace",0',
    'BYE',
  );

  /* ── invite et disque ── */
  await type('paste', 'BASIC', '10 PRINT 1\n20 PRINT 2\n30 PRINT 3\nLIST\nRUN', 'BYE');
  await type(
    'nested directories',
    'MD A\\B',
    'COPY README.TXT A\\B\\C.TXT',
    'DIR A',
    'CD A',
    'DIR',
    'CD ..',
    'RD A',
  );

  /* ── bureau ── */
  const open_ = (id: 'tube' | 'notes' | 'mines', arg?: string) =>
    page.evaluate(
      ([id, arg]) => {
        CRT.comp.text('DESK\n');
        T.run(1);
        (CRT.comp.prog as Desk).open(id, ...(arg ? [arg] : []));
        T.run(0.1);
      },
      [id, arg] as const,
    );
  const leave = () =>
    page.evaluate(() => {
      CRT.comp.quit();
      T.run(1);
      CRT.comp.text('CLS\n');
      T.run(1);
    });
  await open_('tube');
  await step('fix monitor reset', () => {
    const w = (CRT.comp.prog as Desk).top!;
    const before = CRT.P.bright;
    const names = Object.keys(CRT.host.presets());
    const at = () => names.indexOf(CRT.host.stats().preset);
    const press = (dx: number, dy: number) => {
      click(w.x + dx, w.y + dy);
      T.run(0.1);
    };
    CRT.set('bright', 0.9);
    T.run(0.1);
    press(90, w.h - 10);
    const reset = CRT.P.bright === before;
    const i = at();
    CRT.set('bright', 0.9);
    T.run(0.1);
    press(32, 8);
    const next = at() - i;
    CRT.preset(names[i]);
    return { reset, next };
  });
  await leave();
  /* rien à lire dans les 34 premières colonnes */
  await page.evaluate(() => CRT.comp.disk.put('LONG.TXT', ' '.repeat(40) + 'FAR AWAY'));
  await open_('notes', 'LONG.TXT');
  await step('fix notes long lines', () => {
    const c = CRT.comp;
    const w = (c.prog as Desk).top!;
    /* points sombres de la première ligne ; le curseur est rouge */
    const ink = () => {
      T.run(0.1);
      let n = 0;
      for (let y = 3; y < 11; y++)
        for (let x = 8; x < 8 + 34 * 8; x++)
          if (c.px[(((w.y + y) | 0) * c.W + ((w.x + x) | 0)) * 4] < 60) n++;
      return n;
    };
    const start = ink();
    c.key('End');
    const end = ink();
    c.key('Home');
    return { start, end, back: ink() };
  });
  await leave();
  await open_('mines');
  /* une application ne dessine qu'entre deux appels : ses promesses attendent la fin de T.run() */
  for (let i = 0; i < 4; i++) await page.evaluate(() => T.run(0.2));
  await step('fix window between two dots', () => {
    const c = CRT.comp;
    const D = c.prog as Desk;
    const w = D.top!;
    const u = c.ch / 8;
    const [x0, y0] = [w.x, w.y];
    /* tenue par sa barre de titre, à dx et dy de sa première place */
    const drag = (dx: number, dy: number, b = 1) => {
      c.mouse((x0 + 40 + dx) / c.W, ((y0 - 5 + dy) * u) / c.H, b);
      T.run(0.05);
    };
    /* l'intérieur, sous la flèche de la souris */
    const inside = () => {
      const L: number[] = [];
      for (let y = 24 * u; y < (w.h - 1) * u; y++)
        for (let x = 1; x < w.w - 1; x++) {
          const o = ((Math.floor(w.y) * u + y) * c.W + Math.floor(w.x) + x) * 4;
          L.push(c.px[o], c.px[o + 1], c.px[o + 2]);
        }
      return L;
    };
    drag(0, 0, 0);
    drag(0, 0);
    drag(20, 20);
    const want = inside();
    const wrong = [
      [20.75, 20],
      [20, 20.75],
      [20.3, 20.6],
    ].map(([dx, dy]) => {
      drag(dx, dy);
      const got = inside();
      return want.filter((v, i) => v !== got[i]).length;
    });
    drag(20.3, 20.6, 0);
    return {
      moved: [Math.floor(w.x - x0), Math.floor(w.y - y0)],
      colours: new Set(want).size,
      wrong,
    };
  });
  await leave();

  /* ── page ── */
  await step('fix sliders by keyboard', () => {
    const stuck: string[] = [];
    for (const s of document.querySelectorAll<HTMLInputElement>('#ctl input[type=range]')) {
      const id = s.id.slice(2);
      const was = (CRT.P as Record<string, unknown>)[id];
      for (const [key, end] of [
        ['ArrowLeft', '0'],
        ['ArrowRight', '1'],
      ]) {
        for (let i = 0; i < 1500 && s.value !== end; i++)
          s.dispatchEvent(new KeyboardEvent('keydown', { key }));
        if (s.value !== end) stuck.push(id + ' ' + key);
      }
      CRT.set(id, was);
    }
    return stuck;
  });
  await drive('fix typing after a button', async () => {
    const line = () => page.evaluate(() => [CRT.comp.line, document.activeElement?.id]);
    await page.click('#bZoom');
    await page.keyboard.type('dir');
    const mouse = await line();
    await page.evaluate(() => CRT.comp.key('Escape'));
    /* au clavier, le bouton garde le focus */
    await page.focus('#bZoom');
    await page.keyboard.press('Enter');
    return { mouse, keyboard: await line() };
  });
  await drive('fix keys held in games', async () => {
    const burns = (s: number) =>
      page.evaluate((s) => {
        let n = 0;
        for (let i = 0; i < s * 60; i++) {
          T.run(1 / 60);
          if ((CRT.comp.prog as unknown as { on: boolean }).on) n++;
        }
        return n;
      }, s);
    await page.focus('#kbd');
    await page.evaluate(() => {
      CRT.comp.text('LANDER\n');
      T.run(1);
      CRT.comp.key('Enter');
    });
    await page.keyboard.down('ArrowUp');
    const alone = await burns(0.5);
    await page.keyboard.down('ArrowLeft');
    const both = await burns(0.5);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('ArrowUp');
    const released = await burns(0.5);
    await page.evaluate(() => (CRT.comp.quit(), T.run(1)));
    return { alone, both, released };
  });
  await drive('fix picture over a program', async () => {
    const show = async (name: string) => {
      await page.evaluate(async (name) => {
        const c = document.createElement('canvas');
        c.width = c.height = 8;
        const b = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!)));
        await CRT.take_(new File([b], name, { type: 'image/png' }));
      }, name);
      await page.waitForTimeout(300);
      return page.evaluate(() => (T.run(1), (CRT.comp.prog as Media | null)?.name));
    };
    const start = (l: string) => page.evaluate((l) => (CRT.comp.text(l + '\n'), T.run(2)), l);
    const names = [];
    await start('STARS');
    names.push(await show('one.png'), await show('two.png'));
    await page.evaluate(() => (CRT.comp.quit(), T.run(1)));
    await start('EDIT DRAFT.TXT');
    await page.evaluate(() => CRT.comp.text('do not lose me'));
    names.push(await show('three.png'));
    await page.evaluate(() => (CRT.comp.quit(), T.run(1)));
    return { names, draft: await page.evaluate(() => CRT.comp.disk.get('DRAFT.TXT')) };
  });
  await step('fix import line ends', async () => {
    await CRT.take_(new File(['a\r\nb\rc\n'], 'ends.txt', { type: 'text/plain' }));
    return CRT.comp.disk.get('ENDS.TXT');
  });
  await page.context().close();

  /* ── page cachée : aucune image n'est affichée, donc attendre avec polling ── */
  page = await open(() => {
    window.requestAnimationFrame = () => 0;
    Object.defineProperty(document, 'hidden', { value: true });
  }, true);
  {
    await page.evaluate(() => CRT.comp.exec('TIMER .01 TEA'));
    const note = await page
      .waitForFunction(() => /TEA/.test(document.getElementById('note')!.textContent), null, {
        polling: 100,
        timeout: 8000,
      })
      .then(
        () => page.evaluate(() => document.getElementById('note')!.textContent),
        () => 'rien',
      );
    results['fix timer in a hidden page'] = {
      note,
      left: await page.evaluate(() => CRT.comp.timers.length),
    };
  }
  await page.context().close();

  /* ── longue conversation : questions et réponses doivent alterner ── */
  page = await open(() => {
    const roles: string[] = [];
    (window as unknown as { roles: string[] }).roles = roles;
    const sample = async (m: { role: string }[]) => {
      roles.push(m.map((x) => x.role[0]).join(''));
      return { text: 'ok' };
    };
    window.claude = { use: async () => sample as never };
  });
  await drive('fix long chat', async () => {
    const say = async (l: string) => {
      await page.evaluate((l) => (CRT.comp.text(l + '\n'), T.run(2)), l);
      await page.waitForTimeout(60);
      await page.evaluate(() => T.run(2));
    };
    await page.evaluate(() => T.run(20));
    await say('CHAT');
    for (let i = 1; i <= 10; i++) await say('question ' + i);
    return page.evaluate(() => (window as unknown as { roles: string[] }).roles);
  });

  /* ── tube, sur une page neuve ── */
  await ready(0.5);
  /* les points rouges et bleus du masque à triades tombaient au même endroit : de près, on ne
     voyait que du vert et du magenta */
  await step('fix dot triads', () => {
    const { comp, tube, P } = CRT;
    const was = { res: P.res, ambient: P.ambient };
    tube.pt = 99;
    CRT.set('res', 1);
    CRT.set('ambient', 0);
    comp.text('WHITE\n');
    T.run(2);
    CRT.view({ x: 0, y: 0, s: 0.00012 });
    T.frame(8, 0.05);
    const gl = tube.gl,
      w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight,
      px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let r = 0,
      g = 0,
      b = 0,
      lit = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [R, G, B] = [px[i], px[i + 1], px[i + 2]];
      if (Math.max(R, G, B) < 40) continue;
      lit++;
      if (R > 1.5 * G && R > 1.5 * B) r++;
      else if (G > 1.5 * R && G > 1.5 * B) g++;
      else if (B > 1.5 * R && B > 1.5 * G) b++;
    }
    comp.key('Escape');
    T.run(1);
    CRT.set('res', was.res);
    CRT.set('ambient', was.ambient);
    CRT.view(tube.fit());
    return {
      red: r > lit * 0.12,
      green: g > lit * 0.12,
      blue: b > lit * 0.12,
      matrix: lit < w * h * 0.9,
    };
  });
};

/* ── la vraie boucle d'affichage, sans hasard ni horloge figés ── */
run.live = async () => {
  page = await open(undefined, true);
  const soon = <A = undefined>(f: (arg: A) => unknown, arg?: A) =>
    page.waitForFunction(f as (arg: unknown) => unknown, arg, { timeout: 8000 }).then(
      () => true,
      () => false,
    );
  const live: Results = (results.live = {});
  await page.evaluate(() => (CRT.set('res', 0.4), CRT.comp.boot(true)));
  live.advances = await soon(
    (t) => CRT.tube.time > t + 0.3,
    await page.evaluate(() => CRT.tube.time),
  );
  live.boots = await soon(() => CRT.comp.rd && !CRT.comp.out.length);
  live.layout = await page.evaluate(() =>
    ['stage', 'gl', 'panel'].map((id) => {
      const b = document.getElementById(id)!.getBoundingClientRect();
      return [id, b.x, b.y, b.width, b.height].join(' ');
    }),
  );
  await page.mouse.click(300, 150);
  await page.keyboard.type('STARS');
  await page.keyboard.press('Enter');
  live.runs = await soon(() => CRT.comp.prog);
  await page.keyboard.press('Control+c');
  live.ctrlC = await soon(() => !CRT.comp.prog);
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 48;
    const x = c.getContext('2d')!;
    const rec = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm' });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => void parts.push(e.data);
    const done = new Promise((ok) => (rec.onstop = ok));
    rec.start();
    for (let i = 0; i < 10; i++) {
      x.fillStyle = i % 2 ? '#f80' : '#08f';
      x.fillRect(0, 0, 64, 48);
      await new Promise((ok) => setTimeout(ok, 50));
    }
    rec.stop();
    await done;
    const dt = new DataTransfer();
    dt.items.add(new File(parts, 'clip.webm', { type: 'video/webm' }));
    dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  live.video = await soon(() => (CRT.comp.prog as Media | null)?.vid?.videoWidth === 64);
};

/* ── presets, en trois parts ── */
const presets = (part: number) => async () => {
  await ready(0.5);
  const names = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLOptionElement>('#preset option')].map((e) => e.value),
  );
  for (const n of names.filter((_, i) => i % 3 === part))
    await step(
      'preset ' + n,
      (n) => {
        CRT.preset(n);
        T.frame(4, 0.05);
        const s = T.pixels();
        return { P: JSON.stringify(CRT.P), rolled: +CRT.tube.roll.toFixed(6), ...s };
      },
      n,
    );
  if (part === 2) {
    await camera();
    await glass();
    await purity();
  }
};
/* un champ parasite fait tomber chaque faisceau sur le phosphore voisin : un champ rouge prend
   des plages vertes et bleues. En dernier : l'étape peint elle-même l'image de la machine. */
const purity = () =>
  step('purity', () => {
    const { comp, tube } = CRT;
    const gl = tube.gl;
    CRT.preset('Colour monitor, well kept');
    tube.pt = 99;
    for (const k of ['reflect', 'dust', 'smudge', 'scratch', 'ambient'] as const) CRT.set(k, 0);
    CRT.view(tube.fit('glass'));
    /* part des pixels allumés où le rouge, le vert ou le bleu domine nettement */
    const share = () => {
      for (let n = 0; n < 12; n++) {
        for (let i = 0; i < comp.px.length; i += 4) {
          comp.px[i] = comp.px[i + 3] = 255;
          comp.px[i + 1] = comp.px[i + 2] = 0;
        }
        tube.frame(0.05, true);
      }
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight,
        px = new Uint8Array(w * h * 4),
        n = [0, 0, 0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let lit = 0;
      for (let i = 0; i < px.length; i += 4) {
        const c = [px[i], px[i + 1], px[i + 2]],
          m = Math.max(...c);
        if (m < 60) continue;
        lit++;
        const k = c.indexOf(m);
        if (c.every((v, j) => j === k || v * 2 < m)) n[k]++;
      }
      return n.map((v) => v / lit);
    };
    const clean = share();
    CRT.set('purity', 1);
    const off = share();
    CRT.set('purity', 0);
    tube.mag = [0, 0, 0.34];
    const mag = share();
    tube.mag = [0, 0, 0];
    CRT.preset('Colour monitor, well kept');
    CRT.view(tube.fit());
    return {
      clean: clean[0] > 0.95,
      patches: off.every((v) => v > 0.05),
      magnet: mag[0] > 0.5 && mag[1] > 0.02 && mag[2] > 0.02,
    };
  });
/* moyenne des pixels du tube dans un carré au centre de l'image, de 0 à 255 */
const centre = () => {
  const gl = CRT.tube.gl,
    n = 24,
    px = new Uint8Array(n * n * 4);
  T.frame(4, 0.05);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(
    (gl.drawingBufferWidth - n) >> 1,
    (gl.drawingBufferHeight - n) >> 1,
    n,
    n,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    px,
  );
  let v = 0;
  for (let i = 0; i < px.length; i += 4) v += px[i] + px[i + 1] + px[i + 2];
  return v / (n * n * 3);
};
/* l'écran éteint n'est pas noir : c'est du phosphore clair derrière un verre teinté, que la
   matrice noire assombrit */
const glass = () =>
  step(
    'glass',
    (centre) => {
      const mean = new Function('return ' + centre)() as () => number;
      const { comp, tube } = CRT;
      CRT.preset('Colour monitor, well kept');
      tube.pt = 99;
      for (const k of ['reflect', 'dust', 'smudge', 'scratch'] as const) CRT.set(k, 0);
      comp.text('CLS\n');
      T.run(1);
      CRT.view(tube.fit('glass'));
      /* le temps que la rémanence de l'étape d'avant s'éteigne */
      T.frame(100, 0.05);
      const lit = mean();
      CRT.set('matrix', 0);
      const plain = mean();
      CRT.set('matrix', 1);
      CRT.set('tint', 0.3);
      const dark = mean();
      CRT.set('tint', 0.68);
      CRT.set('ambient', 0);
      const night = mean();
      CRT.preset('Colour monitor, well kept');
      CRT.view(tube.fit());
      return {
        grey: lit > 20,
        matrix: plain > lit * 1.25,
        tint: dark < lit * 0.6,
        night: night < 8,
      };
    },
    centre.toString(),
  );
/* l'appareil photo : le posemètre suit l'image, la macro ferme le diaphragme, l'obturateur
   rapide laisse une bande sombre */
const camera = () =>
  step('camera', () => {
    const { comp, tube, P } = CRT;
    const gl = tube.gl;
    CRT.preset('Colour monitor, well kept');
    /* tube chaud : sinon l'image met quelques secondes à venir */
    tube.pt = 99;
    const read = () => (T.frame(40, 0.05), tube.meter());
    /* rapport entre la tranche la plus sombre et la plus claire, au milieu de l'image */
    const band = () => {
      T.frame(4, 0.05);
      const h = gl.drawingBufferHeight,
        px = new Uint8Array(h * 4),
        rows: number[] = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(gl.drawingBufferWidth >> 1, 0, 1, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const n = Math.floor(h / 20);
      for (let b = 2; b < 18; b++) {
        let v = 0;
        for (let y = b * n; y < (b + 1) * n; y++) v += px[y * 4] + px[y * 4 + 1] + px[y * 4 + 2];
        rows.push(v);
      }
      return Math.min(...rows) / Math.max(...rows);
    };
    CRT.view(tube.fit('monitor'));
    comp.text('CLS\n');
    T.run(1);
    const manual = read();
    CRT.set('ae', 1);
    const dark = read();
    comp.text('WHITE\n');
    T.run(2);
    CRT.view(tube.fit('glass'));
    const bright = read();
    CRT.set('ae', 0);
    const even = band();
    CRT.set('shut', 1);
    /* la bande dérive avec l'horloge du tube : la ramener au milieu de l'image, où qu'en soient
       les étapes d'avant */
    tube.time = 0;
    tube.fields = 0;
    const cut = band();
    CRT.set('shut', 0);
    CRT.view({ x: 0, y: 0, s: 0.00012 });
    const macro = read();
    comp.key('Escape');
    T.run(1);
    CRT.view(tube.fit());
    return {
      manual: Math.abs(manual[0] - P.exposure) < 1e-3,
      opensUp: dark[0] > manual[0] * 1.5,
      closesDown: bright[0] < dark[0] * 0.6,
      highlights: bright[1] > dark[1] * 1.5,
      even: even > 0.7,
      band: cut < 0.5,
      macro: macro[0] < manual[0] * 0.7,
    };
  });
for (const i of [0, 1, 2]) run['presets-' + i] = presets(i);

/* ── le tube, mesuré sur son image ── */
/* Dans la page : de quoi peindre l'image de la machine et lire ce que le verre en montre.
   Passée en texte aux étapes, qui la reconstruisent avec new Function. */
const probe = () => {
  const { comp, tube } = CRT;
  const gl = tube.gl;
  /* réglages qui gêneraient la mesure : reflets, poussière, masque, convergence */
  const bare = () => {
    CRT.preset('Colour monitor, well kept');
    tube.pt = 99;
    for (const k of [
      'reflect',
      'dust',
      'smudge',
      'scratch',
      'ambient',
      'convX',
      'convY',
      'convC',
    ] as const)
      CRT.set(k, 0);
    CRT.set('mask', '0');
    CRT.view(tube.fit('glass'));
  };
  /* peint l'image de la machine, f(x, y) donnant [rouge, vert, bleu], et dessine n images
     espacées de dt secondes */
  const show = (f: (x: number, y: number) => number[], n = 5, dt = 0.05) => {
    const { W, H, px } = comp;
    for (let i = 0; i < n; i++) {
      for (let y = 0, o = 0; y < H; y++)
        for (let x = 0; x < W; x++, o += 4) {
          const c = f(x, y);
          px[o] = c[0];
          px[o + 1] = c[1];
          px[o + 2] = c[2];
          px[o + 3] = 255;
        }
      tube.frame(dt, true);
    }
  };
  /* la moitié centrale de l'image : niveau moyen, écart type, couleur (écart entre le canal
     le plus fort et le plus faible), niveau de chaque ligne de haut en bas, et une vignette
     de 32 × 16 pour comparer deux images */
  const read = () => {
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight,
      px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const x0 = w >> 2,
      x1 = w - x0,
      rows: number[] = [],
      small = new Array<number>(32 * 16).fill(0),
      rgb = [0, 0, 0];
    let sum = 0,
      sq = 0,
      chroma = 0,
      n = 0;
    for (let y = h - 1; y >= 0; y--) {
      let r = 0;
      for (let x = x0; x < x1; x++) {
        const o = (y * w + x) * 4,
          v = (px[o] + px[o + 1] + px[o + 2]) / 3;
        r += v;
        small[((((h - 1 - y) * 16) / h) | 0) * 32 + ((((x - x0) * 32) / (x1 - x0)) | 0)] += v;
        if (y > h >> 2 && y < h - (h >> 2)) {
          sum += v;
          sq += v * v;
          for (let c = 0; c < 3; c++) rgb[c] += px[o + c];
          chroma += Math.max(px[o], px[o + 1], px[o + 2]) - Math.min(px[o], px[o + 1], px[o + 2]);
          n++;
        }
      }
      rows.push(r / (x1 - x0));
    }
    const mean = sum / n,
      per = ((x1 - x0) * h) / (32 * 16);
    return {
      mean,
      sd: Math.sqrt(Math.max(0, sq / n - mean * mean)),
      chroma: chroma / n,
      rgb: rgb.map((v) => v / n),
      rows,
      small: small.map((v) => v / per),
    };
  };
  /* écart moyen entre deux vignettes */
  const apart = (a: { small: number[] }, b: { small: number[] }) =>
    a.small.reduce((s, v, i) => s + Math.abs(v - b.small[i]), 0) / a.small.length;
  const done = () => {
    CRT.preset('Colour monitor, well kept');
    CRT.view(tube.fit());
  };
  return { bare, show, read, apart, done };
};
type Probe = ReturnType<typeof probe>;
const tools = (src: string) => (new Function('return ' + src)() as typeof probe)();
run.tube = async () => {
  await ready(0.5);
  /* des rayures à la fréquence de la sous-porteuse : le composite les prend pour de la couleur,
     le S-Video et le filtre en peigne non ; puis les parasites, un par un */
  await step(
    'signal',
    ([probe, tools]) => {
      const { bare, show, read, apart, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      const { tube } = CRT;
      bare();
      const stripes = (x: number) => ((x >> 1) & 1 ? [255, 255, 255] : [0, 0, 0]),
        grey = () => [110, 110, 110],
        black = () => [0, 0, 0],
        halves = (x: number) => (x < 320 ? [230, 230, 230] : [20, 20, 20]);
      const colour = (conn: string, comb = 0) => {
        CRT.set('conn', conn);
        CRT.set('comb', comb);
        show(stripes);
        return read().chroma;
      };
      const rgb = colour('rgb'),
        composite = colour('composite'),
        svideo = colour('svideo'),
        combed = colour('composite', 1);
      CRT.set('comb', 0);
      CRT.set('conn', 'rf');
      CRT.set('noise', 0);
      show(grey);
      const flat = read();
      const with_ = (k: 'cochan' | 'spark' | 'sbar', f = grey) => {
        CRT.set(k, 1);
        show(f);
        CRT.set(k, 0);
        return read();
      };
      const cochan = with_('cochan'),
        spark = with_('spark');
      /* un son de 330 Hz : cinq barres et demie par trame */
      for (let i = 0; i < 2048; i++) tube.aud[i] = 0.3 * Math.sin((i / 48000) * 6.2832 * 330);
      tube.audR = 48000;
      const sbar = with_('sbar');
      tube.audR = 0;
      const top = (r: { rows: number[] }) => Math.max(...r.rows.slice(0, r.rows.length >> 2));
      show(black);
      const dark = read();
      CRT.set('vbi', 1);
      show(black);
      const vbi = read();
      CRT.set('vbi', 0);
      show(halves);
      const plain = read();
      const scram = (m: string, conn = 'rf') => {
        CRT.set('conn', conn);
        CRT.set('scram', m);
        show(halves);
        CRT.set('scram', 'off');
        return apart(read(), plain);
      };
      const scr = [
        scram('delay'),
        scram('rotate'),
        scram('sync'),
        scram('off'),
        scram('rotate', 'rgb'),
      ];
      done();
      return {
        crossColour: composite > rgb * 4,
        svideo: svideo < composite / 4,
        comb: combed < composite / 4,
        cochan: cochan.sd > flat.sd * 3,
        spark: spark.sd > flat.sd * 1.6,
        sbar: sbar.sd > flat.sd * 4,
        vbi: top(vbi) > top(dark) + 30,
        delay: scr[0] > scr[3] * 3 && scr[0] > 3,
        rotate: scr[1] > 40,
        sync: scr[2] > 15,
        notOnRgb: scr[4] < 3,
      };
    },
    [probe.toString(), tools.toString()] as const,
  );
  /* la bande : chaque copie perd du détail, la pause garde l'image, la recherche la barre de
     bruit, la protection fait pomper le niveau */
  await step(
    'tape',
    ([probe, tools]) => {
      const { bare, show, read, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      const { tube } = CRT;
      bare();
      CRT.set('conn', 'composite');
      CRT.set('noise', 0);
      const wide = (x: number) => ((x >> 2) & 1 ? [255, 255, 255] : [0, 0, 0]),
        white = () => [235, 235, 235],
        black = () => [0, 0, 0];
      show(wide);
      const sharp = read().sd;
      CRT.set('gen', 4);
      show(wide);
      const soft = read().sd;
      CRT.set('gen', 0);
      show(black);
      const dark = read();
      CRT.set('vcr', 'pause');
      show(white);
      const held = read();
      CRT.set('vcr', 'ff');
      show(black);
      const search = read();
      CRT.set('vcr', 'play');
      show(white);
      const plays = read();
      CRT.set('guard', 1);
      tube.time = 0;
      show(white, 3);
      const high = read().mean;
      tube.time = 2.3;
      show(white, 3);
      const low = read().mean;
      done();
      const bars = (r: { rows: number[] }) => {
        let n = 0;
        r.rows.forEach((v, i) => {
          if (v > dark.rows[i] + 25 && !(r.rows[i - 1] > dark.rows[i - 1] + 25)) n++;
        });
        return n;
      };
      return {
        generation: soft < sharp * 0.8,
        pause: held.mean < dark.mean + 15 && bars(held) === 1,
        search: bars(search) >= 4,
        resumes: plays.mean > 150,
        guard: low < high * 0.8,
      };
    },
    [probe.toString(), tools.toString()] as const,
  );
  /* les pannes : repli vertical, canon usé, canon bloqué, dérive à froid, masque qui chauffe,
     marquage qui s'accumule, et la tape sur le boîtier qui rétablit un faux contact */
  await step(
    'faults',
    ([probe, tools]) => {
      const { bare, show, read, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      const { tube } = CRT;
      bare();
      const white = () => [235, 235, 235],
        grey = () => [150, 150, 150],
        black = () => [0, 0, 0],
        halves = (x: number) => (x < 320 ? [255, 255, 255] : [0, 0, 0]);
      const part = (r: { rows: number[] }, a: number, b: number) => {
        const s = r.rows.slice(Math.floor(a * r.rows.length), Math.floor(b * r.rows.length));
        return s.reduce((x, y) => x + y, 0) / s.length;
      };
      show(white);
      const plain = read();
      CRT.set('fold', 1);
      show(white);
      const fold = read();
      CRT.set('fold', 0);
      CRT.set('wear', 1);
      show(white);
      const worn = read();
      CRT.set('wear', 0);
      CRT.set('stuck', 'r');
      show(black);
      const stuck = read();
      CRT.set('stuck', 'off');
      CRT.set('cold', 1);
      tube.pt = 6;
      show(white);
      const cold = read();
      tube.pt = 99;
      CRT.set('cold', 0);
      CRT.set('dome', 1);
      show(white, 16, 0.5);
      const dome = read();
      CRT.set('dome', 0);
      CRT.set('burnRate', 1);
      show(halves, 40, 0.5);
      CRT.set('burnRate', 0);
      CRT.set('burn', 1);
      show(grey);
      const burnt = read();
      tube.burnDefault();
      CRT.set('burn', 0);
      CRT.set('cut', 1);
      tube.cut = 5;
      CRT.knock();
      const knock = [tube.cut, tube.good > 0, tube.tapT];
      const side = (r: { small: number[] }, from: number) =>
        r.small.filter((_, i) => i % 32 >= from && i % 32 < from + 12).reduce((a, b) => a + b, 0);
      done();
      return {
        fold: part(fold, 0.75, 0.9) < 80 && part(fold, 0.5, 0.6) > part(fold, 0.2, 0.3) * 1.05,
        wear: worn.mean < plain.mean * 0.95 && worn.chroma > plain.chroma * 1.5,
        stuck: stuck.rgb[0] > 200 && stuck.rgb[1] < stuck.rgb[0] * 0.6,
        cold: cold.chroma > plain.chroma * 2,
        dome: dome.chroma > plain.chroma * 3,
        burn: side(burnt, 2) < side(burnt, 18) * 0.93,
        knock: knock[0] === 0 && knock[1] === true && knock[2] === 0,
      };
    },
    [probe.toString(), tools.toString()] as const,
  );
  /* l'interrupteur : à l'extinction la lumière se ramasse au milieu puis disparaît, à l'allumage
     le tube s'éclaire avant l'image ; sans le réglage, rien de tout cela sur une image noire */
  await step(
    'switch',
    ([probe, tools]) => {
      const { bare, show, read, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      const { tube } = CRT,
        black = () => [0, 0, 0];
      const middle = (r: { rows: number[] }) => Math.max(...r.rows.slice(90, -90)),
        turn = (strike: number) => {
          bare();
          CRT.set('strike', strike);
          CRT.set('warm', 2);
          tube.pt = 99;
          show(black, 12, 0.4);
          const dark = read();
          tube.power(false);
          show(black, 3, 0.05);
          const line = read();
          show(black, 10, 0.9);
          const out = read();
          tube.left = 0;
          tube.power(true);
          show(black, 8, 0.1);
          const raster = read();
          show(black, 10, 0.4);
          const warm = read();
          return {
            line: middle(line) > middle(dark) + 8,
            edges: Math.abs(line.rows[20] - dark.rows[20]) < 4,
            out: Math.abs(out.mean - dark.mean) < 2,
            raster: raster.mean > dark.mean + 8,
            warm: Math.abs(warm.mean - dark.mean) < 2,
          };
        };
      const got = { with: turn(1), without: turn(0) };
      done();
      return got;
    },
    [probe.toString(), tools.toString()] as const,
  );
  /* le faisceau : primaires du phosphore, seuils des canons, tension G2, modulation de
     vitesse, traînage */
  await step(
    'beam',
    ([probe, tools]) => {
      const { bare, show, read, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      bare();
      const green = () => [0, 255, 0],
        black = () => [0, 0, 0],
        dim = () => [70, 70, 70],
        wide = (x: number) => ((x >> 3) & 1 ? [255, 255, 255] : [0, 0, 0]),
        flag = (x: number) => (x < 280 ? [255, 255, 255] : [0, 0, 0]);
      const see = <K extends 'prim' | 'svm' | 'streak' | 'g2' | 'offR'>(
        k: K,
        v: (typeof CRT.P)[K],
        f: (x: number, y: number) => number[],
      ) => {
        const was = CRT.P[k];
        show(f);
        const before = read();
        CRT.set(k, v);
        show(f);
        CRT.set(k, was);
        return [before, read()];
      };
      /* juste après la plage blanche : les colonnes 13 à 17 de la vignette */
      const after = (r: { small: number[] }) =>
        r.small.filter((_, i) => i % 32 >= 13 && i % 32 < 17).reduce((a, b) => a + b, 0) / (4 * 16);
      const prim = see('prim', 'ntsc', green),
        svm = see('svm', 1, wide),
        streak = see('streak', 1, flag),
        g2 = see('g2', 1, black),
        off = see('offR', 1, dim);
      done();
      return {
        primaries: prim[1].rgb[0] < prim[0].rgb[0] * 0.5 && prim[1].rgb[1] > 200,
        svm: svm[1].mean < svm[0].mean * 0.96,
        streak: after(streak[1]) > after(streak[0]) + 10,
        g2: g2[1].mean > g2[0].mean + 15,
        cutoff: off[1].rgb[0] > off[0].rgb[0] + 20 && Math.abs(off[1].rgb[1] - off[0].rgb[1]) < 5,
      };
    },
    [probe.toString(), tools.toString()] as const,
  );
  /* l'appareil photo : balance des blancs, ouverture, tremblement de la main */
  await step(
    'lens',
    ([probe, tools]) => {
      const { bare, show, read, done } = (
        new Function('return ' + tools)() as (s: string) => Probe
      )(probe);
      const { tube } = CRT;
      bare();
      const white = () => [235, 235, 235],
        halves = (x: number) => (x < 320 ? [235, 235, 235] : [0, 0, 0]);
      show(white);
      const plain = read();
      CRT.set('wb', 3200);
      show(white);
      const lamp = read();
      CRT.set('wb', 6500);
      CRT.set('fnum', 1.4);
      show(white);
      const open = read();
      CRT.set('fnum', 5.6);
      /* le bord de l'image contre son milieu */
      const edge = (r: { rows: number[] }) => r.rows[6] / r.rows[r.rows.length >> 1];
      /* où tombe, sur la ligne du milieu, le bord entre la moitié claire et la moitié sombre */
      const border = () => {
        const gl = tube.gl,
          w = gl.drawingBufferWidth,
          px = new Uint8Array(w * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, gl.drawingBufferHeight >> 1, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let x = w >> 2; x < w; x++) if (px[x * 4 + 1] < 90) return x;
        return -1;
      };
      /* le plus grand déplacement du bord à quatre instants */
      const drift = () => {
        show(halves, 2);
        const at = border();
        CRT.set('shake', 1);
        let far = 0;
        for (const t of [40, 41.3, 42.1, 43.7]) {
          tube.time = t;
          show(halves, 2);
          far = Math.max(far, Math.abs(border() - at));
        }
        CRT.set('shake', 0);
        return far;
      };
      const moved = drift();
      tube.still = true;
      const calm = drift();
      tube.still = false;
      done();
      return {
        shake: moved >= 2 && calm === 0,
        whiteBalance: lamp.rgb[2] > lamp.rgb[0] + 40 && Math.abs(plain.rgb[2] - plain.rgb[0]) < 10,
        aperture: edge(open) < edge(plain) - 0.015,
      };
    },
    [probe.toString(), tools.toString()] as const,
  );
};

const play = run[section];
if (!play) throw Error('Section inconnue : ' + section);
await play();
process.send!({ results, errors } satisfies Report);
process.disconnect?.();

/* ───────── processus principal : lance, rassemble, compare ───────── */
function child(name: string): Promise<Report> {
  return new Promise((ok, ko) => {
    const p = spawn(process.execPath, [import.meta.filename, ...args, '--section=' + name], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    let out: Report | undefined;
    const t0 = performance.now();
    p.on('message', (m) => (out = m as Report));
    p.on('exit', (code) => {
      if (process.env.TIMES)
        console.log(`${name} : ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      if (out) ok(out);
      else ko(Error(`Section ${name} interrompue (code ${code})`));
    });
  });
}

async function main() {
  const results: Results = {};
  const errors: string[] = [];
  const sections = SECTIONS.filter((n) => !only || only.includes(n));
  const queue = [...sections];
  const parts: Record<string, Report> = {};
  const failed: string[] = [];
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(3, availableParallelism() >> 2)) }, async () => {
      for (let n: string | undefined; (n = queue.shift());)
        await child(n).then(
          (r) => void (parts[n!] = r),
          (e: Error) => void failed.push(e.message),
        );
    }),
  );
  if (failed.length) {
    console.error(failed.join('\n'));
    process.exit(1);
  }
  for (const n of sections) {
    Object.assign(results, parts[n].results);
    errors.push(...parts[n].errors);
  }

  results.errors = errors;
  if (args.includes('--write')) {
    writeFileSync(golden, JSON.stringify(results, null, 1) + '\n');
    console.log(
      `Référence écrite : ${Object.keys(results).length} étapes, ${errors.length} erreur(s) console`,
    );
    for (const e of errors) console.log('  ' + e);
  } else {
    if (!existsSync(golden)) {
      console.error('Pas de référence : lancer avec --write.');
      process.exit(2);
    }
    const { default: want }: { default: Results } = await import(pathToFileURL(golden).href, {
      with: { type: 'json' },
    });
    const got: Results = JSON.parse(JSON.stringify(results));
    const bad = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter(
      (k) => !(only && !(k in got)) && JSON.stringify(want[k]) !== JSON.stringify(got[k]),
    );
    for (const k of bad.slice(0, 3)) {
      const lines = (v: unknown) => (JSON.stringify(v, null, 1) ?? 'absent').split('\n');
      const [a, b] = [lines(want[k]), lines(got[k])];
      const i = a.findIndex((l, i) => l !== b[i]);
      console.error(
        `\n✗ ${k}\n  attendu : ${a[i]?.slice(0, 300)}\n  obtenu  : ${b[i]?.slice(0, 300)}`,
      );
    }
    if (bad.length) {
      console.error(
        `\nÉCHEC : ${bad.length} étape(s) sur ${Object.keys(want).length} : ${bad.join(' | ')}`,
      );
      process.exit(1);
    }
    console.log(`OK : ${Object.keys(got).length} étapes identiques à la référence`);
  }
}
