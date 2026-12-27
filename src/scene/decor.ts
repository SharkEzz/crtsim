import {
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  SRGBColorSpace,
  Vector3,
  Vector4,
} from 'three';
import type { BufferGeometry, MeshStandardMaterial } from 'three';
import type { Settings } from '#/config/settings.ts';
import MODELS from './decor.glb?url&inline';
import { models } from './glb.ts';
import type { Model } from './glb.ts';
import KEYS from './keys.json' with { type: 'json' };
import MODEM from './modem.json' with { type: 'json' };
import type { Shape } from './shapes.ts';
import TOWER from './tower.json' with { type: 'json' };
import { beside } from './tower.ts';
import type { Button, Front } from './tower.ts';

/* What stands around the tube: three rooms, their things and their lamps. blender/decor.py makes
   the shapes, each about its own foot; here is where they go, their colours and their print. A room
   is made the first time it is asked for. Colours are linear, as in scene.ts; what is painted on
   a canvas is sRGB. */
type Rgb = [number, number, number];
interface Finish {
  c: Rgb;
  r: number;
  metal?: boolean;
  /* what is printed on it, multiplied by the colour */
  map?: () => HTMLCanvasElement;
  /* it gives this light when the lamp of the room is on */
  glow?: Rgb;
  /* the colour of a light that the machine turns on and off, as Computer.lamps and Computer.leds
     say */
  dot?: Rgb;
  /* a part of the display of the tower, and when it is lit */
  lit?: { at: Speed };
  /* too close to the light, or too thin, to cast a shadow */
  clear?: boolean;
}
/* bars of the display that are lit at this speed; 0 at both, null never */
type Speed = 12 | 6 | 0 | null;
interface Place {
  n: string;
  /* from the middle of the case; to one side of it, x is counted for the monitor and follows the
     edge of a wider case */
  x: number;
  z: number;
  turn?: number;
  /* above the desk, for what hangs on the wall or stands on something */
  y?: number;
  /* it touches the desk over its whole outline: shadow in the corner, and what it hides of the
     screen. Round ones have their radius rounded all the way */
  rest?: 'box' | 'round';
}
/* a lamp: where it hangs in its group, where it points, how wide its cone is, how strong it is */
interface Lamp {
  of: string;
  at: Rgb;
  to: Rgb;
  angle: number;
  soft: number;
  power: number;
  c: Rgb;
}
/* light without a shadow, from a tube or a lampshade: its two ends, on the wall or in a group */
interface Glow {
  of: string;
  a: Rgb;
  b: Rgb;
  c: Rgb;
}
interface Room {
  things: Place[];
  lamp?: Lamp;
  glows: Glow[];
  wall: Rgb;
}
const WALL = -3.6,
  WARM: Rgb = [1, 0.62, 0.3],
  /* beside the monitor in every room, near enough for its lights to be in the frame, and on a
     telephone directory, or the keyboard would hide them */
  LINE: Place[] = [
    { n: 'directory', x: 2.36, z: -0.57, turn: -2, rest: 'box' },
    { n: 'modem', x: 2.34, z: -0.55, y: 0.31 },
  ],
  /* the computer, on the other side */
  TOWER_: Place = { n: 'tower', ...TOWER.place, rest: 'box' };

const ROOMS: Record<number, Room> = {
  1: {
    wall: [0.085, 0.075, 0.066],
    things: [
      { n: 'keyboard', x: 0, z: 1.9, rest: 'box' },
      TOWER_,
      { n: 'mug', x: -4.05, z: 0.45, turn: 215, rest: 'round' },
      { n: 'manuals', x: -4.75, z: -1.35, turn: 9, rest: 'box' },
      ...LINE,
      { n: 'floppies', x: 3.95, z: 0.1 },
      { n: 'pencil', x: -2.55, z: 1.45, turn: 62 },
      { n: 'lamp', x: 3.05, z: -2.1, rest: 'round' },
      { n: 'poster', x: -4.95, z: WALL, y: 2.75 },
      { n: 'calendar', x: 3.35, z: WALL, y: 2.75 },
    ],
    lamp: {
      of: 'lamp',
      at: [-0.55, 3.09, 0.39],
      to: [-0.5, -0.8, 0.33],
      angle: 1,
      soft: 0.75,
      power: 7,
      c: WARM,
    },
    glows: [],
  },
  2: {
    wall: [0.17, 0.112, 0.058],
    things: [
      TOWER_,
      /* on the computer: there is no other room for them */
      { n: 'tapes', x: -2.78, z: -1.05, turn: 14, y: TOWER.size[1] },
      { n: 'remote', x: 1.95, z: 1.5, turn: 28, rest: 'box' },
      ...LINE,
      { n: 'photo', x: -4.35, z: -0.9, turn: 24, rest: 'box' },
      { n: 'tablelamp', x: 2.85, z: -2.35, rest: 'round' },
    ],
    lamp: {
      of: 'tablelamp',
      at: [0, 2.75, 0],
      to: [0, -1, 0.02],
      angle: 1.08,
      soft: 0.2,
      power: 5,
      c: WARM,
    },
    glows: [{ of: 'tablelamp', a: [0, 2.5, 0], b: [0, 3.2, 0], c: [1, 0.55, 0.23] }],
  },
  3: {
    wall: [0.13, 0.045, 0.032],
    things: [
      { n: 'stick', x: 0, z: 1.9, rest: 'box' },
      TOWER_,
      { n: 'cup', x: -4.0, z: 0.45, turn: 40, rest: 'round' },
      ...LINE,
      { n: 'tokens', x: 2.45, z: 0.75, turn: 20 },
      { n: 'flyer', x: 3.45, z: WALL, y: 1.55, turn: 0 },
      { n: 'neon', x: 0, z: WALL, y: 3.35 },
    ],
    glows: [
      { of: 'neon', a: [-7.5, 0.17, 0.16], b: [7.5, 0.17, 0.16], c: [1.3, 0.07, 0.5] },
      { of: 'neon', a: [-7.5, -0.17, 0.16], b: [7.5, -0.17, 0.16], c: [0.05, 0.5, 1.3] },
    ],
  },
};

/* ───────────────────────── Print ───────────────────────── */
type G = CanvasRenderingContext2D;
const FACE = '"Barlow Semi Condensed","Helvetica Neue",Arial,sans-serif',
  paint =
    (w: number, h: number, f: (g: G, w: number, h: number) => void) => (): HTMLCanvasElement => {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      /* drawn by the processor: on some cards, a canvas as thin as the pencil's came out now and
         then with rows of the one painted before it */
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      g.textBaseline = 'middle';
      f(g, w, h);
      return cv;
    },
  box = (g: G, c: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  },
  text = (
    g: G,
    s: string,
    x: number,
    y: number,
    size: number,
    c: string,
    align: CanvasTextAlign = 'left',
    weight = 600,
  ) => {
    g.fillStyle = c;
    g.textAlign = align;
    g.font = `${weight} ${size}px ${FACE}`;
    g.fillText(s, x, y);
  };

/* the letters of the keyboard, as seen from above: decor.py lays this over all the keys */
const legends = paint(2048, 480, (g, w, h) => {
  box(g, '#fff', 0, 0, w, h);
  const blocks = KEYS.blocks as Record<string, number[]>,
    k = w / (blocks.pad[0] + blocks.pad[1]),
    ink = '#2b2a28';
  for (const [block, x, row, kw, , s] of KEYS.keys as [
    string,
    number,
    number,
    number,
    number,
    string,
  ][]) {
    const X = (blocks[block][0] + x) * k + k * 0.27,
      Y = (row * h) / KEYS.rows + k * 0.2,
      lines = s.split('\n');
    if (lines.length > 1) {
      text(g, lines[0], X, Y + k * 0.08, k * 0.24, ink);
      text(g, lines[1], X, Y + k * 0.38, k * 0.24, ink);
    } else if (s.length > 5) {
      const [a, b] = s.split(' ');
      text(g, a, X, Y + k * 0.1, k * 0.2, ink);
      text(g, b, X, Y + k * 0.32, k * 0.2, ink);
    } else if (s.length > 1)
      text(g, s, kw > 1.2 ? X : X - k * 0.02, Y + k * 0.14, k * (s.length > 4 ? 0.18 : 0.23), ink);
    else text(g, s, X, Y + k * 0.18, k * 0.34, ink);
  }
});
/* stoneware, from the rim down: glaze, two bands, then bare clay */
const glaze = paint(8, 512, (g, w, h) => {
  box(g, '#d9d0ba', 0, 0, w, h);
  box(g, '#7b5a3c', 0, 0, w, h * 0.03);
  box(g, '#3d5872', 0, h * 0.2, w, h * 0.05);
  box(g, '#3d5872', 0, h * 0.27, w, h * 0.015);
  box(g, '#8d6a4b', 0, h * 0.8, w, h * 0.2);
});
const books = paint(1024, 1416, (g, w, h) => {
  const k = w / 1.62;
  let x = 0;
  for (const [wide, c, title, sub] of [
    [0.5, '#5a2320', 'Disk Operating System', '2.10'],
    [0.42, '#26384a', 'BASIC', 'Reference'],
    [0.56, '#4a4438', 'Guide to Operations', 'CM-14 · Model B'],
  ] as const) {
    const W = wide * k;
    box(g, c, x, 0, W, h);
    /* the weave of the cloth */
    for (let i = 0; i < 2600; i++)
      box(
        g,
        i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)',
        x + ((i * 97.3) % W),
        (i * 61.7) % h,
        i % 3 ? 14 : 2,
        i % 3 ? 2 : 14,
      );
    box(g, '#cfc6b0', x + W * 0.16, h * 0.09, W * 0.68, h * 0.5);
    g.save();
    g.translate(x + W / 2, h * 0.34);
    g.rotate(Math.PI / 2);
    /* as large as the label lets it be */
    text(g, title, 9e3, 0, 100, '#2a2622');
    const size = Math.min(W * 0.26, (h * 0.45 * 100) / g.measureText(title).width);
    text(g, title, -h * 0.225, -W * 0.1, size, '#2a2622');
    text(g, sub, -h * 0.225, W * 0.17, W * 0.15, '#5b5346', 'left', 500);
    g.restore();
    text(g, 'Orison', x + W / 2, h * 0.9, W * 0.24, '#cfc6b0', 'center');
    x += W;
  }
});
/* two disks side by side, as seen from above */
const disks = paint(1024, 512, (g, w, h) => {
  for (let i = 0; i < 2; i++) {
    const x = (i * w) / 2,
      cx = x + h / 2;
    box(g, '#17171a', x, 0, h, h);
    box(g, i ? '#d8d2c2' : '#b8452e', x + 26, 22, 268, 128);
    box(g, '#efeadd', x + 26, 62, 268, 88);
    text(g, i ? 'Orison' : 'ORISON DOS', x + 38, 43, 25, i ? '#333' : '#fff');
    if (i) {
      /* written by hand */
      g.font = 'italic 500 30px "Segoe Script","Comic Sans MS",cursive';
      g.fillStyle = '#27407a';
      g.fillText('games + letters', x + 38, 92);
      g.fillText('backup 3 / 84', x + 38, 128);
    } else {
      text(g, 'System disk', x + 38, 88, 27, '#333');
      text(g, 'Version 2.10   Double sided', x + 38, 124, 19, '#555', 'left', 500);
    }
    g.fillStyle = '#3a3a3e';
    g.beginPath();
    g.arc(cx, h * 0.54, 56, 0, 7);
    g.fill();
    g.fillStyle = '#77777c';
    g.beginPath();
    g.arc(cx, h * 0.54, 48, 0, 7);
    g.fill();
    g.fillStyle = '#101012';
    g.beginPath();
    g.arc(cx, h * 0.54, 37, 0, 7);
    g.fill();
    /* where the head reads the disk */
    g.fillStyle = '#4b3a2e';
    g.beginPath();
    g.roundRect(cx - 17, h * 0.71, 34, 122, 17);
    g.fill();
    g.beginPath();
    g.arc(cx + 78, h * 0.54, 9, 0, 7);
    g.fill();
  }
});
const pencil = paint(512, 4, (g, w, h) => {
  const at = (a: number, b: number, c: string) => box(g, c, a * w, 0, (b - a) * w, h);
  at(0, 0.035, '#222');
  at(0.035, 0.115, '#cfa671');
  at(0.115, 0.87, '#e0a015');
  at(0.87, 0.93, '#9c9a8c');
  at(0.93, 1, '#c96f6a');
});
/* the poster of the maker: its own rainbow of scan lines */
const poster = paint(716, 1024, (g, w, h) => {
  box(g, '#e6dcc4', 0, 0, w, h);
  const c = ['#23314d', '#2f6f7e', '#7fa88b', '#e2b14a', '#d9713a', '#b23a35'];
  g.save();
  g.beginPath();
  g.arc(w / 2, h * 0.41, w * 0.36, 0, 7);
  g.clip();
  box(g, c[0], 0, 0, w, h);
  for (let i = 0; i < 26; i++)
    box(g, c[Math.min(5, 1 + Math.floor(i / 5))], 0, h * 0.21 + i * 21, w, 4 + i * 0.62);
  g.restore();
  text(g, 'ORISON', w / 2, h * 0.79, 128, c[0], 'center', 700);
  text(g, 'The picture, line by line.', w / 2, h * 0.875, 38, c[0], 'center', 500);
  text(g, 'CM-14 data display', w / 2, h * 0.94, 24, '#6b624f', 'center', 500);
});
/* March 1984, the month the clock of the machine starts in: the 1st was a Thursday */
const calendar = paint(712, 1024, (g, w, h) => {
  box(g, '#f1ede2', 0, 0, w, h);
  const sky = g.createLinearGradient(0, 0, 0, h * 0.42);
  sky.addColorStop(0, '#6d9cc0');
  sky.addColorStop(1, '#e7c9a0');
  g.fillStyle = sky;
  g.fillRect(24, 40, w - 48, h * 0.4);
  for (let i = 0; i < 3; i++) {
    g.fillStyle = ['#8a8f9c', '#5f6d74', '#37493f'][i];
    g.beginPath();
    g.moveTo(24, h * 0.43);
    for (let x = 24; x <= w - 24; x += 8)
      g.lineTo(
        x,
        h * (0.25 + i * 0.055) -
          (46 - i * 9) * Math.sin(x * (0.011 + i * 0.004) + i * 2) -
          14 * Math.sin(x * 0.041 + i),
      );
    g.lineTo(w - 24, h * 0.43);
    g.fill();
  }
  text(g, 'March', 36, h * 0.49, 72, '#b23a35', 'left', 700);
  text(g, '1984', w - 36, h * 0.49, 72, '#333', 'right', 500);
  const cw = (w - 72) / 7,
    y0 = h * 0.565;
  'MTWTFSS'
    .split('')
    .forEach((d, i) => text(g, d, 36 + cw * (i + 0.5), y0, 30, '#8a8374', 'center'));
  for (let d = 1; d <= 31; d++) {
    const i = d + 2,
      x = 36 + cw * ((i % 7) + 0.5),
      y = y0 + 68 * (Math.floor(i / 7) + 1);
    text(g, String(d), x, y, 42, i % 7 > 4 ? '#b23a35' : '#333', 'center', 500);
    if (d === 12) {
      g.strokeStyle = '#27407a';
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(x, y - 2, 36, 29, -0.2, 0.3, 6.9);
      g.stroke();
    }
  }
});
const tapes = paint(1024, 512, (g, w, h) => {
  const H = h / 4;
  (
    [
      ['#1b1b1f', '#efe9d8', 'Holidays 83 / Birthday', '#27407a', true],
      ['#1b1b1f', '#d9713a', 'E-180   High Grade', '#fff', false],
      ['#26282e', '#efe9d8', 'Film, Sunday night. DO NOT ERASE', '#8c2b25', true],
      ['#1b1b1f', '#2f6f7e', 'E-240   Standard', '#fff', false],
    ] as const
  ).forEach(([c, label, s, ink, hand], i) => {
    const y = i * H;
    box(g, c, 0, y, w, H);
    box(g, label, w * 0.16, y + H * 0.2, w * 0.68, H * 0.58);
    if (hand) {
      g.font = `italic 500 ${H * 0.36}px "Segoe Script","Comic Sans MS",cursive`;
      g.fillStyle = ink;
      g.textAlign = 'left';
      g.fillText(s, w * 0.18, y + H * 0.5);
    } else {
      text(g, s, w * 0.19, y + H * 0.5, H * 0.4, ink);
      box(g, 'rgba(255,255,255,.5)', w * 0.62, y + H * 0.2, w * 0.03, H * 0.58);
      box(g, 'rgba(255,255,255,.3)', w * 0.67, y + H * 0.2, w * 0.03, H * 0.58);
    }
  });
});
const remote = paint(256, 816, (g, w, h) => {
  box(g, '#1d1d20', 0, 0, w, h);
  box(g, '#8b8a86', 14, 14, w - 28, h * 0.2);
  box(g, '#28282c', 14, h * 0.24, w - 28, h * 0.72);
  text(g, 'Orison', w / 2, h * 0.93, 34, '#a9a69c', 'center');
});
/* a holiday by the sea, faded as prints of the time are */
const photo = paint(512, 676, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h * 0.58);
  sky.addColorStop(0, '#7f8fae');
  sky.addColorStop(0.6, '#e0a37a');
  sky.addColorStop(1, '#f4d59a');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff1c4';
  g.beginPath();
  g.arc(w * 0.62, h * 0.49, 34, 0, 7);
  g.fill();
  box(g, '#5d7484', 0, h * 0.57, w, h * 0.22);
  for (let i = 0; i < 60; i++)
    box(
      g,
      'rgba(255,226,170,.55)',
      w * 0.62 + (((i * 53) % 100) - 50) * (0.3 + i * 0.02) - 12,
      h * 0.575 + i * 2.4,
      24,
      1.5,
    );
  g.fillStyle = '#b08a63';
  g.beginPath();
  g.moveTo(0, h * 0.8);
  g.quadraticCurveTo(w * 0.5, h * 0.74, w, h * 0.79);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();
  /* a sail, and a parasol on the beach */
  g.fillStyle = '#f3ead8';
  g.beginPath();
  g.moveTo(w * 0.25, h * 0.6);
  g.lineTo(w * 0.25, h * 0.47);
  g.lineTo(w * 0.33, h * 0.6);
  g.fill();
  g.strokeStyle = '#5b4634';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(w * 0.79, h * 0.9);
  g.lineTo(w * 0.75, h * 0.7);
  g.stroke();
  g.fillStyle = '#b5483a';
  g.beginPath();
  g.arc(w * 0.75, h * 0.72, 74, Math.PI * 0.97, Math.PI * 1.97);
  g.fill();
});
const panel = paint(1024, 368, (g, w, h) => {
  box(g, '#0c0c14', 0, 0, w, h);
  const c = ['#e0338a', '#f08a24', '#f3cf3c', '#29a7d8'];
  c.forEach((q, i) => {
    g.strokeStyle = q;
    g.lineWidth = 15;
    g.beginPath();
    g.moveTo(0, h * 0.82 + i * 21 - 40);
    g.lineTo(w * 0.42, h * 0.82 + i * 21 - 40);
    g.lineTo(w * 0.62, h * 0.12 + i * 21 - 40);
    g.lineTo(w, h * 0.12 + i * 21 - 40);
    g.stroke();
  });
  text(g, '1 PLAYER', w * 0.06, h * 0.13, 34, '#f3ead8');
});
const cup = paint(1024, 420, (g, w, h) => {
  box(g, '#ece6d8', 0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    const x = (i * w) / 4;
    g.fillStyle = '#c2322b';
    g.beginPath();
    g.moveTo(x, h);
    g.bezierCurveTo(x + 70, h * 0.55, x + 120, h * 0.8, x + 256, h * 0.36);
    g.lineTo(x + 256, h);
    g.fill();
    text(g, 'COLA', x + 128, h * 0.3, 70, '#c2322b', 'center', 700);
  }
});
const flyer = paint(734, 1024, (g, w, h) => {
  box(g, '#0a0a1c', 0, 0, w, h);
  g.strokeStyle = '#e0338a';
  g.lineWidth = 3;
  for (let i = -9; i <= 9; i++) {
    g.beginPath();
    g.moveTo(w / 2 + i * 14, h * 0.55);
    g.lineTo(w / 2 + i * 120, h * 0.86);
    g.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const y = h * (0.55 + 0.31 * (i / 6) ** 2);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  const sun = g.createLinearGradient(0, h * 0.24, 0, h * 0.55);
  sun.addColorStop(0, '#f7d84a');
  sun.addColorStop(1, '#e0338a');
  g.fillStyle = sun;
  g.beginPath();
  g.arc(w / 2, h * 0.47, 190, Math.PI * 1.13, Math.PI * 1.87 + 0.0);
  g.lineTo(w / 2 + 190, h * 0.545);
  g.lineTo(w / 2 - 190, h * 0.545);
  g.fill();
  text(g, 'HIGH', w / 2, h * 0.11, 170, '#29d0e8', 'center', 700);
  text(g, 'SCORE', w / 2, h * 0.23, 128, '#f7d84a', 'center', 700);
  text(g, 'TOURNAMENT  ·  SATURDAY 8 PM', w / 2, h * 0.925, 36, '#f3ead8', 'center');
});

/* the front of the modem: decor.py puts its lights over these letters */
const front = paint(1120, 310, (g, w, h) => {
  const [x0, y0, x1, y1] = MODEM.front,
    k = w / (x1 - x0),
    X = (x: number) => (x - x0) * k,
    Y = (y: number) => (y1 - y) * k,
    ink = '#c9c5bb';
  box(g, '#141416', 0, 0, w, h);
  for (const [s, x] of MODEM.lights as [string, number][])
    text(g, s, X(x), Y(MODEM.y - 0.085), 0.055 * k, ink, 'center', 500);
  text(g, 'Orison', X(x1 - 0.06), Y(y0 + 0.2), 0.115 * k, ink, 'right');
  text(g, '56 modem', X(x1 - 0.06), Y(y0 + 0.095), 0.055 * k, '#8d897f', 'right', 500);
});

const spine = paint(1320, 290, (g, w, h) => {
  box(g, '#d9a72c', 0, 0, w, h);
  box(g, '#2a2622', 0, h * 0.14, w, h * 0.05);
  box(g, '#2a2622', 0, h * 0.81, w, h * 0.05);
  text(g, 'Telephone directory', w * 0.05, h * 0.51, h * 0.32, '#2a2622');
  text(g, '1984', w * 0.95, h * 0.51, h * 0.32, '#2a2622', 'right', 500);
  /* the folds of a book that is opened often */
  for (let i = 0; i < 5; i++) box(g, 'rgba(70,45,0,.16)', 0, h * (0.27 + i * 0.115), w, 3);
});

/* The front of the tower. Its panel is smoked plastic, with the lights and the two buttons. */
const [PX0, PY0, PX1, PY1] = [-0.71, 1.41, 0.71, 1.93],
  dash = paint(1420, 520, (g, w, h) => {
    const X = (x: number) => (x - PX0) * 1000,
      Y = (y: number) => (PY1 - y) * 1000,
      ink = '#c9c5bb';
    box(g, '#1b1b1e', 0, 0, w, h);
    for (const [s, x, y] of TOWER.lights as [string, number, number][])
      if (s) text(g, s, X(x), Y(y - 0.075), 52, ink, 'center', 500);
    for (const n of ['turbo', 'reset'] as const) {
      const [x, y, , hh] = TOWER.buttons[n];
      text(g, n.toUpperCase(), X(x), Y(y - hh - 0.05), 52, ink, 'center', 500);
    }
    /* a hairline around it */
    g.strokeStyle = '#3a3a3e';
    g.lineWidth = 4;
    g.strokeRect(14, 14, (PX1 - PX0) * 1000 - 28, (PY1 - PY0) * 1000 - 28);
  }),
  /* the window of the display: red glass, almost black */
  window_ = paint(520, 280, (g, w, h) => {
    box(g, '#2a0b0a', 0, 0, w, h);
    text(g, 'MHz', w - 24, h - 48, 54, '#8d4a40', 'right', 500);
  }),
  rocker = paint(340, 520, (g, w, h) => {
    box(g, '#fff', 0, 0, w, h);
    const c = '#3a0503';
    text(g, 'ON', w / 2, h * 0.36, 74, c, 'center', 700);
    text(g, 'OFF', w / 2, h * 0.64, 74, c, 'center', 700);
    box(g, c, w / 2 - 8, h * 0.1, 16, 82);
    g.strokeStyle = c;
    g.lineWidth = 16;
    g.beginPath();
    g.arc(w / 2, h * 0.84, 38, 0, 7);
    g.stroke();
  }),
  badge = paint(1140, 240, (g, w, h) => {
    const m = g.createLinearGradient(0, 0, w, h);
    m.addColorStop(0, '#d8d8d6');
    m.addColorStop(0.5, '#a9a9aa');
    m.addColorStop(1, '#cfcfce');
    g.fillStyle = m;
    g.fillRect(0, 0, w, h);
    box(g, '#23314d', 0, h * 0.86, w, h * 0.14);
    text(g, 'ORISON', 44, h * 0.45, 142, '#23314d', 'left', 700);
    text(g, '286 AT', w - 44, h * 0.45, 142, '#b23a35', 'right', 700);
  }),
  /* The Energy Star sticker as it was in the nineties: the Earth from above a curved horizon, a
     word written by hand, a star at its end. */
  star = paint(512, 512, (g, w, h) => {
    box(g, '#f4f4ef', 0, 0, w, h);
    g.save();
    g.beginPath();
    g.rect(22, 22, w - 44, h * 0.7);
    g.clip();
    const sky = g.createLinearGradient(0, 0, 0, h * 0.74);
    sky.addColorStop(0, '#0a2d5e');
    sky.addColorStop(1, '#1f78a8');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    /* the planet, its seas and lands */
    g.fillStyle = '#2f9fbf';
    g.beginPath();
    g.arc(w * 0.5, h * 1.28, h * 0.82, 0, 7);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#3f9a5b';
    for (const [x, y, a, b, t] of [
      [0.25, 0.62, 0.15, 0.06, -0.4],
      [0.36, 0.7, 0.1, 0.07, 0.2],
      [0.62, 0.55, 0.12, 0.05, 0.15],
      [0.78, 0.66, 0.16, 0.07, 0.5],
    ]) {
      g.beginPath();
      g.ellipse(x * w, y * h, a * w, b * h, t, 0, 7);
      g.fill();
    }
    g.restore();
    /* an arc of light over it */
    g.strokeStyle = '#f4f4ef';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(w * 0.5, h * 0.56, w * 0.37, Math.PI * 1.08, Math.PI * 1.86);
    g.stroke();
    g.fillStyle = '#ffe14a';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2 + 0.2,
        r = i % 2 ? 19 : 48;
      g.lineTo(w * 0.8 + Math.cos(a) * r, h * 0.3 + Math.sin(a) * r);
    }
    g.fill();
    g.restore();
    g.save();
    g.translate(w * 0.43, h * 0.42);
    g.rotate(-0.1);
    g.font = 'italic 600 128px "Segoe Script","Brush Script MT","Comic Sans MS",cursive';
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('energy', 0, 0, w * 0.68);
    g.restore();
    g.font = `700 44px ${FACE}`;
    const small = Math.min(44, (44 * w * 0.9) / g.measureText('EPA POLLUTION PREVENTER').width);
    text(g, 'EPA POLLUTION PREVENTER', w / 2, h * 0.83, small, '#0a2d5e', 'center', 700);
    text(g, 'Saves energy when idle', w / 2, h * 0.92, 32, '#0a2d5e', 'center', 500);
  });

/* ───────────────────────── Matter ───────────────────────── */
const STEEL: Rgb = [0.55, 0.55, 0.56],
  WHITE: Rgb = [0.8, 0.8, 0.8],
  BEIGE: Rgb = [0.55, 0.51, 0.42],
  SEGMENT: Rgb = [0.045, 0.007, 0.006],
  RED: Rgb = [1.5, 0.035, 0.012],
  FINISH: Record<string, Finish> = {
    'keyboard/case': { c: [0.55, 0.51, 0.42], r: 0.5 },
    'keyboard/keys': { c: [0.62, 0.59, 0.51], r: 0.42, map: legends },
    'keyboard/mods': { c: [0.33, 0.315, 0.28], r: 0.42, map: legends },
    'keyboard/cable': { c: [0.05, 0.048, 0.045], r: 0.5 },
    'mug/body': { c: WHITE, r: 0.16, map: glaze },
    'mug/coffee': { c: [0.018, 0.008, 0.004], r: 0.06, clear: true },
    'manuals/books': { c: WHITE, r: 0.8, map: books },
    'floppies/jacket': { c: WHITE, r: 0.45, map: disks },
    'pencil/body': { c: WHITE, r: 0.35, map: pencil },
    'lamp/arm': { c: [0.02, 0.02, 0.021], r: 0.3 },
    'lamp/spring': { c: STEEL, r: 0.35, metal: true },
    'lamp/shade': { c: [0.022, 0.022, 0.024], r: 0.28, clear: true },
    'lamp/inner': { c: [0.7, 0.7, 0.68], r: 0.5, glow: [2.4, 1.6, 0.85], clear: true },
    'lamp/bulb': { c: [0.7, 0.7, 0.66], r: 0.4, glow: [16, 11, 6], clear: true },
    'poster/sheet': { c: WHITE, r: 0.55, map: poster, clear: true },
    'calendar/sheet': { c: WHITE, r: 0.7, map: calendar, clear: true },
    'calendar/bar': { c: [0.05, 0.05, 0.05], r: 0.4 },
    'tapes/boxes': { c: WHITE, r: 0.4, map: tapes },
    'remote/body': { c: WHITE, r: 0.45, map: remote },
    'remote/buttons': { c: [0.28, 0.27, 0.25], r: 0.6 },
    'photo/frame': { c: [0.6, 0.43, 0.2], r: 0.3, metal: true },
    'photo/print': { c: WHITE, r: 0.12, map: photo, clear: true },
    'tablelamp/base': { c: [0.2, 0.075, 0.02], r: 0.16 },
    'tablelamp/stem': { c: [0.6, 0.45, 0.22], r: 0.3, metal: true },
    'tablelamp/shade': { c: [0.55, 0.45, 0.31], r: 0.95, glow: [0.62, 0.34, 0.14], clear: true },
    'stick/box': { c: [0.02, 0.02, 0.022], r: 0.35 },
    'stick/top': { c: WHITE, r: 0.25, map: panel, clear: true },
    'stick/buttons': { c: [0.55, 0.03, 0.02], r: 0.25 },
    'stick/rings': { c: [0.03, 0.03, 0.032], r: 0.3 },
    'stick/shaft': { c: STEEL, r: 0.25, metal: true },
    'stick/ball': { c: [0.6, 0.025, 0.015], r: 0.12 },
    'cup/body': { c: WHITE, r: 0.5, map: cup },
    'cup/lid': { c: [0.7, 0.7, 0.7], r: 0.3 },
    'cup/straw': { c: [0.65, 0.05, 0.04], r: 0.4 },
    'directory/cover': { c: [0.62, 0.36, 0.028], r: 0.6 },
    'directory/pages': { c: [0.56, 0.52, 0.42], r: 0.95 },
    'directory/spine': { c: WHITE, r: 0.6, map: spine, clear: true },
    'modem/case': { c: [0.5, 0.5, 0.5], r: 0.42, metal: true },
    'modem/front': { c: [0.02, 0.02, 0.021], r: 0.35 },
    'modem/print': { c: WHITE, r: 0.3, map: front, clear: true },
    'modem/feet': { c: [0.02, 0.02, 0.02], r: 0.8, clear: true },
    'modem/cable': { c: [0.05, 0.048, 0.045], r: 0.5 },
    'modem/frames': { c: [0.018, 0.018, 0.019], r: 0.3, clear: true },
    'modem/light': { c: [0.1, 0.012, 0.01], r: 0.25, dot: [2.3, 0.07, 0.035], clear: true },
    'tower/case': { c: BEIGE, r: 0.6 },
    'tower/front': { c: BEIGE, r: 0.5 },
    'tower/cover': { c: BEIGE, r: 0.5, clear: true },
    'tower/dark': { c: [0.008, 0.008, 0.008], r: 0.9, clear: true },
    'tower/feet': { c: [0.02, 0.02, 0.02], r: 0.8, clear: true },
    'tower/drive0': { c: [0.028, 0.028, 0.03], r: 0.45, clear: true },
    'tower/lever': { c: [0.035, 0.035, 0.037], r: 0.4, clear: true },
    'tower/drive1': { c: [0.46, 0.43, 0.36], r: 0.5, clear: true },
    'tower/flap': { c: [0.05, 0.05, 0.05], r: 0.5, clear: true },
    'tower/eject': { c: [0.36, 0.34, 0.29], r: 0.45, clear: true },
    'tower/panel': { c: [0.011, 0.011, 0.013], r: 0.35, clear: true },
    'tower/print': { c: WHITE, r: 0.35, map: dash, clear: true },
    'tower/window': { c: WHITE, r: 0.1, map: window_, clear: true },
    'tower/sticker': { c: WHITE, r: 0.25, map: star, clear: true },
    'tower/badge': { c: WHITE, r: 0.35, map: badge, clear: true },
    'tower/seg0': { c: SEGMENT, r: 0.1, clear: true, lit: { at: null } },
    'tower/seg1': { c: SEGMENT, r: 0.1, clear: true, lit: { at: 0 } },
    'tower/seg2': { c: SEGMENT, r: 0.1, clear: true, lit: { at: 12 } },
    'tower/seg3': { c: SEGMENT, r: 0.1, clear: true, lit: { at: 6 } },
    'tower/collars': { c: [0.018, 0.018, 0.02], r: 0.28, clear: true },
    'tower/light0': { c: [0.02, 0.1, 0.02], r: 0.2, dot: [0.12, 1.9, 0.16], clear: true },
    'tower/light1': { c: [0.13, 0.09, 0.01], r: 0.2, dot: [2.0, 1.15, 0.06], clear: true },
    'tower/light': { c: [0.1, 0.012, 0.01], r: 0.2, dot: [2.3, 0.07, 0.035], clear: true },
    'tower/light3': { c: [0.02, 0.1, 0.02], r: 0.25, dot: [0.12, 1.9, 0.16], clear: true },
    'tower/light4': { c: [0.02, 0.1, 0.02], r: 0.25, dot: [0.12, 1.9, 0.16], clear: true },
    'tower/frame': { c: [0.022, 0.022, 0.024], r: 0.4, clear: true },
    'tower/turbo': { c: [0.4, 0.375, 0.31], r: 0.45, clear: true },
    'tower/reset': { c: [0.4, 0.375, 0.31], r: 0.45, clear: true },
    'tower/power': { c: [0.6, 0.035, 0.02], r: 0.3, map: rocker, clear: true },
    'tokens/coins': { c: [0.62, 0.43, 0.17], r: 0.32, metal: true },
    'flyer/sheet': { c: WHITE, r: 0.4, map: flyer, clear: true },
    'neon/pink': { c: [0.5, 0.4, 0.45], r: 0.2, glow: [7, 0.55, 2.9], clear: true },
    'neon/blue': { c: [0.4, 0.45, 0.5], r: 0.2, glow: [0.35, 2.9, 7], clear: true },
    'neon/clips': { c: [0.02, 0.02, 0.02], r: 0.5, clear: true },
  };

/* how many things on the desk, and glowing lines, the shaders know at most: see matter.glsl */
export const RESTS = 8,
  GLOWS = 2,
  DOTS = MODEM.lights.length + TOWER.lights.length,
  /* the first light of the tower: its supply, which the display follows */
  SUPPLY = MODEM.lights.length;

/* The display of the tower: the size of its window, then every bar that can be lit, from one end
   to the other as seen from the top left corner of the window, and at which speed. */
const [WX0, WY0, WX1, WY1] = TOWER.display,
  AT: Speed[] = [null, 0, 12, 6];
export const PANE = [WX1 - WX0, WY1 - WY0] as const,
  BARS = TOWER.groups.flatMap((digits, k) =>
    digits.flatMap((letters, n) =>
      [...letters].map((s) => {
        const { x, y, w, h, lean } = TOWER.digits,
          [xa, ya, xb, yb] = TOWER.segments[s as keyof typeof TOWER.segments],
          end = (u: number, v: number) => {
            const up = (v - 0.5) * h;
            return [x[n] + (u - 0.5) * w + up * lean - WX0, WY1 - y - up];
          };
        return {
          at: [...end(xa, ya), ...end(xb, yb)] as [number, number, number, number],
          on: AT[k],
        };
      }),
    ),
  );

/* a place on a light, from -1 to 1 across it and up it, kept where a picture's would be */
function faced(g: BufferGeometry): void {
  const p = g.getAttribute('position');
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!,
    at = (v: number, a: number, b: number) => (b - a ? (2 * v - a - b) / (b - a) : 0);
  g.setAttribute(
    'uv',
    new Float32BufferAttribute(
      Array.from({ length: p.count }, (_, i) => [
        at(p.getX(i), min.x, max.x),
        at(p.getY(i), min.y, max.y),
      ]).flat(),
      2,
    ),
  );
}

interface Made {
  all: Group;
  things: {
    at: Place;
    g: Group;
    size: [x0: number, z0: number, x1: number, z1: number, h: number];
  }[];
  glowing: { m: MeshStandardMaterial; c: Rgb }[];
  /* the lights of the modem, in the order of Computer.lamps, then those of the tower, in that of
     Computer.leds */
  dots: { o: Mesh; m: MeshStandardMaterial; c: Rgb }[];
  segments: { m: MeshStandardMaterial; at: Speed }[];
  buttons: Record<Button, Mesh>;
}
type Matter = (
  roughness: number,
  kind: 'prop' | 'light' | 'segment' | 'window',
) => MeshStandardMaterial;
export class Decor {
  root = new Group();
  parts: Record<string, Model> | null = null;
  made: Record<number, Made> = {};
  prints: { t: CanvasTexture; map: () => HTMLCanvasElement }[] = [];
  texCache = new Map<() => HTMLCanvasElement, CanvasTexture>();
  /* for the shaders: the things on the desk, and the lines of light */
  restA = Array.from({ length: RESTS }, () => new Vector4());
  restB = Array.from({ length: RESTS }, () => new Vector4());
  rests = 0;
  glowA = Array.from({ length: GLOWS }, () => new Vector4());
  glowB = Array.from({ length: GLOWS }, () => new Vector4());
  glowC = Array.from({ length: GLOWS }, () => new Vector4());
  glows = 0;
  dotP = Array.from({ length: DOTS }, () => new Vector3());
  dotC = Array.from({ length: DOTS }, () => new Color());
  dots = 0;
  /* how much each bar of the display gives, and its light */
  barK = BARS.map(() => 0);
  barC = new Color();
  material: Matter;
  constructor(material: Matter) {
    this.material = material;
  }
  build(n: number): Made {
    this.parts ??= models(MODELS);
    const all = new Group(),
      glowing: Made['glowing'] = [],
      dots: Made['dots'] = [],
      segments: Made['segments'] = [],
      buttons = {} as Made['buttons'],
      things = ROOMS[n].things.map((at) => {
        const g = new Group(),
          size: Made['things'][number]['size'] = [9, 9, -9, -9, 0];
        for (const [name, { g: shape, at: from }] of Object.entries(this.parts!)) {
          if (!name.startsWith(at.n + '/')) continue;
          const part = name.slice(at.n.length + 1),
            f = FINISH[name] ?? FINISH[name.replace(/\d$/, '')],
            m = this.material(
              f.r,
              f.dot ? 'light' : f.lit ? 'segment' : name === 'tower/window' ? 'window' : 'prop',
            ),
            o = new Mesh(shape, m);
          m.color.setRGB(...f.c);
          if (f.metal) m.metalness = 1;
          if (f.map) {
            let t = this.texCache.get(f.map);
            if (!t) {
              t = new CanvasTexture(f.map());
              t.colorSpace = SRGBColorSpace;
              t.anisotropy = 8;
              /* the exporter counts the height of a picture from its top */
              t.flipY = false;
              this.texCache.set(f.map, t);
              this.prints.push({ t, map: f.map });
            }
            m.map = t;
          }
          if (f.glow) glowing.push({ m, c: f.glow });
          if (f.dot) {
            /* the shaders of scene.ts read it, and where each point is on its face */
            m.userData.dot = new Color();
            faced(shape);
            dots[+name.slice(-1) + (at.n === 'tower' ? MODEM.lights.length : 0)] = {
              o,
              m,
              c: f.dot,
            };
          }
          if (f.lit) {
            m.userData.dot = new Color();
            segments.push({ m, ...f.lit });
          }
          if (at.n === 'tower' && part in TOWER.buttons) buttons[part as Button] = o;
          o.castShadow = !f.clear;
          o.receiveShadow = true;
          o.position.copy(from);
          g.add(o);
          /* a cable runs far from what it belongs to */
          if (name.endsWith('/cable')) continue;
          shape.computeBoundingBox();
          const { min, max } = shape.boundingBox!;
          size[0] = Math.min(size[0], min.x);
          size[1] = Math.min(size[1], min.z);
          size[2] = Math.max(size[2], max.x);
          size[3] = Math.max(size[3], max.z);
          size[4] = Math.max(size[4], max.y);
        }
        g.rotation.y = ((at.turn ?? 0) * Math.PI) / 180;
        all.add(g);
        return { at, g, size };
      });
    this.root.add(all);
    return { all, things, glowing, dots, segments, buttons };
  }
  /* the font has come: what was printed before had another */
  reprint(): void {
    for (const { t, map } of this.prints) {
      t.image = map();
      t.needsUpdate = true;
    }
  }
  /* show the room of the settings around this case; returns its lamp, in the units of the scene */
  arrange(P: Settings, shape: Shape): (Lamp & { from: Vector3; aim: Vector3 }) | null {
    const n = +P.decor,
      { floor } = shape;
    if (ROOMS[n]) this.made[n] ??= this.build(n);
    for (const [k, m] of Object.entries(this.made)) m.all.visible = +k === n;
    this.rests = this.glows = this.dots = 0;
    const now = ROOMS[n];
    if (!now) return null;
    for (const { at, g, size } of this.made[n].things) {
      const x = beside(at.x, shape);
      /* a case that stands lower has its knobs nearer the desk: what lies in front of it moves
         away, or it would hide them */
      const low = at.x || at.y ? 0 : Math.min(1, (floor + 1.705) * 6);
      g.position.set(x, floor + (at.y ?? 0), at.z + low);
      g.updateMatrixWorld(true);
      if (!at.rest || this.rests === RESTS) continue;
      /* a lamp spreads out above its foot, the handle of a mug does not touch the desk */
      const foot = { lamp: 0.72, mug: 0.38, tablelamp: 0.45, cup: 0.32 }[at.n],
        hx = foot ?? (size[2] - size[0]) / 2,
        hz = foot ?? (size[3] - size[1]) / 2,
        c = g.localToWorld(
          foot ? new Vector3() : new Vector3((size[0] + size[2]) / 2, 0, (size[1] + size[3]) / 2),
        ),
        a = g.rotation.y;
      this.restA[this.rests].set(c.x, c.z, hx, hz);
      this.restB[this.rests++].set(
        at.n === 'lamp' ? 0.12 : size[4],
        Math.cos(a),
        Math.sin(a),
        at.rest === 'round' ? hx : 0.03,
      );
    }
    const find = (k: string) => this.made[n].things.find((t) => t.at.n === k)!.g;
    this.made[n].dots.forEach(({ o }, i) => {
      o.geometry.boundingBox!.getCenter(this.dotP[i]);
      o.localToWorld(this.dotP[i]);
      this.dots = i + 1;
    });
    for (const { of, a, b } of now.glows) {
      if (this.glows === GLOWS) break;
      const g = find(of),
        i = this.glows++,
        p = g.localToWorld(new Vector3(...a)),
        q = g.localToWorld(new Vector3(...b));
      this.glowA[i].set(p.x, p.y, p.z, 0);
      this.glowB[i].set(q.x, q.y, q.z, 0);
    }
    if (!now.lamp) return null;
    const g = find(now.lamp.of);
    return {
      ...now.lamp,
      from: g.localToWorld(new Vector3(...now.lamp.at)),
      aim: g.localToWorld(new Vector3(...now.lamp.at).add(new Vector3(...now.lamp.to))),
    };
  }
  /* the lamps of the room burn this bright, in each colour */
  light(P: Settings, k: number[]): void {
    const n = +P.decor,
      now = ROOMS[n];
    if (!now) return;
    for (const { m, c } of this.made[n].glowing)
      m.emissive.setRGB(c[0] * k[0], c[1] * k[1], c[2] * k[2]);
    now.glows.forEach(({ a, b, c }, i) =>
      /* whether it is a long tube, whose light falls off with the distance, or a short lamp */
      this.glowC[i].set(c[0] * k[0], c[1] * k[1], c[2] * k[2], Math.abs(b[0] - a[0]) > 2 ? 1 : 0),
    );
  }
  /* The front of the tower: its display, from 0 to 1, and its buttons. The one for the speed stays
     in while it is full, and the switch leans to the side that was pressed. */
  front(P: Settings, { on, turbo, held }: Front, lit: number): void {
    const made = this.made[+P.decor];
    if (!made) return;
    const shows = (at: Speed) => +(at === 0 || at === (turbo ? 12 : 6));
    this.barC.setRGB(RED[0] * lit, RED[1] * lit, RED[2] * lit);
    BARS.forEach((b, i) => (this.barK[i] = shows(b.on)));
    for (const { m, at } of made.segments)
      (m.userData.dot as Color).copy(this.barC).multiplyScalar(shows(at));
    const { turbo: t, reset, power } = made.buttons;
    t.position.z = held === 'turbo' ? -0.045 : turbo ? -0.03 : 0;
    reset.position.z = held === 'reset' ? -0.035 : 0;
    power.rotation.x = on ? -0.17 : 0.17;
  }
  /* The lights of the modem and of the tower, from 0 to 1. They may change at every picture: the
     part of the scene that is kept has them all dark, and light() in scene.ts adds them. */
  blink(P: Settings, on: readonly number[]): void {
    this.made[+P.decor]?.dots.forEach(({ m, c }, i) => {
      const k = on[i] ?? 0;
      this.dotC[i].setRGB(c[0] * k, c[1] * k, c[2] * k);
      (m.userData.dot as Color).copy(this.dotC[i]);
    });
  }
  wall(P: Settings): Rgb {
    return (ROOMS[+P.decor] ?? ROOMS[1]).wall;
  }
}
