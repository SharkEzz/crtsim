/* ───────────────────────── Settings ───────────────────────── */
type NumItem = readonly [
  id: string,
  label: string,
  min: number,
  max: number,
  step: number,
  def: number,
  note?: string,
  scale?: 'log',
];
type SelItem = readonly [
  id: string,
  label: string,
  opts: Readonly<Record<string, string>>,
  def: string | number,
  note?: string,
];
type CheckItem = readonly [id: string, label: string, kind: 'check', def: boolean, note?: string];
type Item = NumItem | SelItem | CheckItem;

/* the one list of settings: the panel, the defaults and the types below all come from it */
export const GROUPS = [
  [
    'Tube',
    [
      [
        'mask',
        'Shadow mask',
        { 0: 'None (monochrome tube)', 1: 'Aperture grille', 2: 'Slot mask', 3: 'Dot triad' },
        3,
      ],
      ['maskStr', 'Mask contrast', 0, 1, 0.01, 0.62],
      [
        'matrix',
        'Black matrix',
        0,
        1,
        0.01,
        1,
        'Black between the phosphor dots, as tubes had from the seventies on. Without it the whole screen is pale phosphor: greyer when off, and more halation.',
      ],
      ['pitch', 'Phosphor pitch (mm)', 0.18, 1.6, 0.01, 0.28],
      [
        'minPx',
        'Smallest mask on your screen (px)',
        0,
        10,
        0.1,
        3.2,
        'Real pitch is finer than most displays can show. This keeps it visible; set 0 for true scale and scroll to zoom in.',
      ],
      ['curveX', 'Horizontal curvature', 0, 0.6, 0.01, 0.24],
      ['curveY', 'Vertical curvature', 0, 0.6, 0.01, 0.22],
      ['corner', 'Corner radius', 0.01, 0.4, 0.005, 0.09],
      [
        'tint',
        'Glass transmission',
        0.3,
        1,
        0.01,
        0.68,
        'Darker glass gives deeper blacks in a lit room.',
      ],
      [
        'thick',
        'Glass thickness (mm)',
        3,
        25,
        0.5,
        11,
        'Sets how far the halation ring sits from a bright shape, and how far dust on the front is from the picture: close up, the camera focuses past it.',
      ],
    ],
  ],
  [
    'Phosphor',
    [
      [
        'phos',
        'Phosphor type',
        {
          colour: 'P22 colour',
          green: 'P1 green',
          amber: 'P3 amber',
          white: 'P4 white',
          p7: 'P7 blue flash, yellow trail',
          p11: 'P11 deep blue',
          p31: 'P31 blue-green',
          p39: 'P39 long green',
          p45: 'P45 cold white',
          paper: 'Paper white',
          orange: 'Plasma orange',
          custom: 'Custom hue',
        },
        'colour',
      ],
      ['tintHue', 'Custom hue (°)', 0, 360, 1, 190],
      ['decay', 'Decay time (ms)', 0.05, 120, 0.05, 1.2, '', 'log'],
      ['aglow', 'Afterglow level', 0, 1, 0.002, 0.01],
      ['aglowT', 'Afterglow length (s)', 0.02, 8, 0.01, 0.35, '', 'log'],
      [
        'temp',
        'White point (K)',
        3200,
        14000,
        50,
        6500,
        'Colour phosphors only. Studio monitors sit at 6500, living-room sets near 9300.',
      ],
      [
        'prim',
        'Colour phosphors',
        {
          p22: 'P22, as most tubes',
          ntsc: '1953 NTSC: deep green and red',
          ebu: 'EBU, European sets',
          smptec: 'SMPTE C, studio: a little paler',
        },
        'p22',
        'The three colours the tube can make. The first colour sets had purer ones than any later tube, and were dim for it.',
      ],
      ['grain', 'Phosphor grain', 0, 1, 0.01, 0.12],
      ['age', 'Uneven wear', 0, 1, 0.01, 0],
      ['burn', 'Burn-in', 0, 1, 0.01, 0],
      [
        'burnRate',
        'Burn-in speed',
        0,
        1,
        0.01,
        0,
        'What stays on the screen marks the phosphor for good: in about a minute at full speed, hours on a real tube. Burn-in sets how much the marks show.',
      ],
    ],
  ],
  [
    'Beam',
    [
      ['bright', 'Brightness', -1, 1, 0.01, 0],
      ['contrast', 'Contrast', 0, 2, 0.01, 1],
      [
        'abl',
        'Beam current limiter',
        0,
        1,
        0.01,
        0.5,
        'Dims the whole picture when much of it is bright.',
      ],
      ['gamma', 'Gun gamma', 1.2, 3.2, 0.01, 2.35],
      [
        'g2',
        'Screen voltage (G2)',
        -1,
        1,
        0.01,
        0,
        'The service control behind brightness. Too high and blacks turn grey, with retrace lines; too low and the shadows drown.',
      ],
      [
        'offR',
        'Red cutoff',
        -1,
        1,
        0.01,
        0,
        'Where each gun starts to light. Out of step, the three tint the shadows and leave the highlights alone.',
      ],
      ['offG', 'Green cutoff', -1, 1, 0.01, 0],
      ['offB', 'Blue cutoff', -1, 1, 0.01, 0],
      ['spot', 'Spot size (mm)', 0.08, 3, 0.01, 0.18],
      ['grow', 'Spot growth with brightness', 0, 2, 0.01, 0.32],
      [
        'skirt',
        'Spot halo',
        0,
        1,
        0.01,
        0,
        'A faint, wide skirt around the spot, from electrons that miss the focus: bright text glows a little on a tired or cheap tube.',
      ],
      [
        'astig',
        'Spot shape, wide or tall',
        0.3,
        3,
        0.01,
        1,
        'Astigmatism: above 1 the spot stretches sideways.',
        'log',
      ],
      ['cornerFocus', 'Corner defocus', 0, 2, 0.01, 0.22],
      [
        'svm',
        'Scan velocity modulation',
        0,
        1,
        0.01,
        0,
        'A coil hurries the beam across every edge: bright shapes come out thinner and crisper than they are.',
      ],
      [
        'streak',
        'Streaking',
        -1,
        1,
        0.01,
        0,
        'A tired video amplifier drags bright areas out to the right: as a pale smear above zero, as a dark one below.',
      ],
      ['convX', 'Convergence, horizontal (mm)', -3, 3, 0.01, 0.05],
      ['convY', 'Convergence, vertical (mm)', -3, 3, 0.01, 0.03],
      ['convC', 'Corner convergence (mm)', -3, 3, 0.01, 0.09],
      ['field', 'Refresh rate (Hz)', 24, 120, 0.1, 60],
      [
        'scan',
        'Rolling beam',
        0,
        1,
        0.01,
        0.4,
        'Draws each field top to bottom, as the beam does. Needs a display above 90 Hz, or slow motion.',
      ],
      [
        'match',
        'Match display rate',
        'check',
        true,
        'Shifts the tube to an even fraction of your display rate (144 Hz becomes 72) so the beam does not beat against it.',
      ],
      [
        'slow',
        'Slow motion (×)',
        1,
        3000,
        1,
        1,
        'Slows tube time. Past 100× you can watch single lines being drawn.',
        'log',
      ],
    ],
  ],
  [
    'Raster geometry',
    [
      [
        'mode',
        'Video mode',
        {
          cga80: '80 columns, 200 lines',
          cga40: '40 columns, 200 lines',
          hi80: '80 columns, 400 lines',
          tv40: '40 columns, 240 lines',
          vga: '80 columns, 480 lines',
        },
        'cga80',
      ],
      ['lace', 'Interlaced fields', 'check', false],
      ['hsize', 'Width', 0.02, 1.3, 0.005, 0.93],
      ['vsize', 'Height', 0.02, 1.3, 0.005, 0.92],
      ['hpos', 'Horizontal position', -0.5, 0.5, 0.005, 0],
      ['vpos', 'Vertical position', -0.5, 0.5, 0.005, 0],
      ['rot', 'Rotation (°)', -15, 15, 0.05, -0.15],
      ['pin', 'Pincushion', -1, 1, 0.01, 0.04],
      ['trap', 'Trapezoid', -0.5, 0.5, 0.005, 0],
      ['linH', 'Horizontal linearity', -1, 1, 0.01, 0],
      ['linV', 'Vertical linearity', -1, 1, 0.01, 0],
      ['bow', 'Bow', -1, 1, 0.01, 0],
      ['skew', 'Skew', -1, 1, 0.01, 0],
      [
        'regul',
        'High-voltage sag',
        0,
        1,
        0.01,
        0.14,
        'Bright pictures load the supply, so the image swells.',
      ],
    ],
  ],
  [
    'Signal',
    [
      [
        'conn',
        'Connection',
        { rgb: 'RGB', svideo: 'S-Video', composite: 'Composite video', rf: 'Aerial (RF)' },
        'rgb',
        'S-Video carries brightness and colour on two wires: the soft colour of composite, without its rainbows. RGB has no video signal to spoil: the settings that need one are dimmed.',
      ],
      [
        'std',
        'Colour system',
        { ntsc: 'NTSC', pal: 'PAL' },
        'ntsc',
        'Not on RGB. A phase error shifts hue on NTSC and stripes the lines on PAL.',
      ],
      [
        'comb',
        'Comb filter',
        0,
        1,
        0.01,
        0,
        'NTSC composite and aerial. Tells colour from detail by comparing each line with the one above: no rainbows on fine detail, but dots hang under colour edges.',
      ],
      ['phase', 'Colour phase error (°)', -90, 90, 1, 0],
      ['sharp', 'Bandwidth', 0, 1, 0.01, 0.82],
      ['ring', 'Edge overshoot', 0, 2, 0.01, 0.22],
      ['bleed', 'Colour bleed', 0, 1, 0.01, 0.35],
      ['hue', 'Hue (°)', -180, 180, 1, 0],
      ['sat', 'Colour', 0, 2, 0.01, 1.05],
      ['chromaD', 'Colour delay (pixels)', -12, 12, 0.25, 0],
      ['noise', 'Snow', 0, 1, 0.005, 0.012],
      ['ghost', 'Ghost image', 0, 1, 0.01, 0],
      ['ghostD', 'Ghost distance', 0.005, 0.2, 0.001, 0.03],
      ['herr', 'Herringbone interference', 0, 1, 0.01, 0],
      ['hum', 'Hum bar', 0, 1, 0.01, 0.015],
      [
        'cochan',
        'Second station',
        0,
        1,
        0.01,
        0,
        'Another transmitter on the same channel: fine drifting bars, and its picture sliding across yours.',
      ],
      ['spark', 'Satellite sparklies', 0, 1, 0.01, 0, 'A dish that is too small, or rain.'],
      [
        'sbar',
        'Sound in the picture',
        0,
        1,
        0.01,
        0,
        'Bars that follow what the computer is playing. They need the sound to be on.',
      ],
      [
        'vbi',
        'Data lines at the top',
        0,
        1,
        0.01,
        0,
        'Captions and test signals on the first lines of the picture, which a living-room set hides behind its bezel.',
      ],
      [
        'scram',
        'Scrambled channel',
        {
          off: 'No',
          delay: 'Lines delayed',
          rotate: 'Lines cut and rotated',
          sync: 'Sync suppressed',
        },
        'off',
        'Pay television without the decoder. Not on RGB.',
      ],
    ],
  ],
  [
    'Video tape',
    [
      ['tape', 'Tape wear', 0, 1, 0.01, 0, 'None of these shows on an RGB connection.'],
      ['track', 'Tracking error', 0, 1, 0.01, 0],
      ['head', 'Head-switching tear', 0, 1, 0.01, 0],
      ['drop', 'Dropouts', 0, 1, 0.01, 0],
      [
        'gen',
        'Copy of a copy',
        0,
        4,
        1,
        0,
        'Each generation loses detail and colour, and adds noise.',
      ],
      [
        'vcr',
        'Transport',
        { play: 'Play', pause: 'Pause', ff: 'Search forward', rew: 'Search back' },
        'play',
        'Pause holds one picture under a noise bar. Search runs bars across it.',
      ],
      [
        'guard',
        'Copy protection',
        0,
        1,
        0.01,
        0,
        'Pulses hidden on the tape upset the gain of whatever records it: the picture darkens and comes back in slow waves.',
      ],
    ],
  ],
  [
    'Faults',
    [
      [
        'safe',
        'Limit flicker',
        'check',
        false,
        'Softens full-screen flashing. Turn it on for anyone with photosensitive epilepsy: without it, some settings and the switch make the whole screen flash.',
      ],
      ['vhold', 'Vertical hold slip', 0, 1, 0.01, 0],
      ['hhold', 'Horizontal hold slip', 0, 1, 0.01, 0],
      ['jitter', 'Line jitter', 0, 1, 0.005, 0.006],
      ['flag', 'Top flagging', 0, 1, 0.01, 0],
      ['flick', 'Brightness flicker', 0, 1, 0.01, 0.01],
      ['arc', 'High-voltage arcing', 0, 1, 0.01, 0],
      ['purity', 'Colour impurity', 0, 1, 0.01, 0],
      ['collapse', 'Vertical collapse', 0, 1, 0.005, 0],
      ['hcoll', 'Horizontal collapse', 0, 1, 0.005, 0],
      ['swim', 'Picture swim', 0, 1, 0.01, 0],
      ['bounce', 'Vertical bounce', 0, 1, 0.01, 0],
      [
        'cut',
        'Loose connection',
        0,
        1,
        0.01,
        0,
        'The picture cuts in and out. A tap on the case brings it back for a while.',
      ],
      ['ion', 'Ion burn at centre', 0, 1, 0.01, 0],
      ['retrace', 'Retrace lines', 0, 1, 0.01, 0],
      [
        'fold',
        'Vertical foldover',
        0,
        1,
        0.01,
        0,
        'The bottom of the picture stops short and folds back up over itself.',
      ],
      [
        'dome',
        'Mask doming',
        0,
        1,
        0.01,
        0,
        'The shadow mask warms and bulges behind bright areas, which lose their colour after a few seconds.',
      ],
      [
        'cold',
        'Cold start drift',
        0,
        1,
        0.01,
        0,
        'For a minute or so after power on the colours are off and the picture soft and large. Switch off and on to see it again.',
      ],
      ['gunR', 'Red gun', 0, 1.5, 0.01, 1],
      ['gunG', 'Green gun', 0, 1.5, 0.01, 1],
      ['gunB', 'Blue gun', 0, 1.5, 0.01, 1],
      [
        'wear',
        'Worn cathodes',
        0,
        1,
        0.01,
        0,
        'Guns that can no longer give full current: highlights flatten, smear and lose their red.',
      ],
      [
        'stuck',
        'Gun stuck on',
        { off: 'None', r: 'Red', g: 'Green', b: 'Blue' },
        'off',
        'A short inside the gun: one colour floods the screen, retrace lines and all.',
      ],
      ['crack', 'Cracked safety glass', 0, 1, 0.01, 0],
    ],
  ],
  [
    'Glass and room',
    [
      ['ambient', 'Room light', 0, 2, 0.01, 0.42],
      ['reflect', 'Reflections', 0, 2, 0.01, 0.55],
      ['winL', 'Window in the reflection', 0, 3, 0.01, 1],
      ['lampL', 'Lamp', 0, 3, 0.01, 1, 'The lamp of the room, and its reflection in the glass.'],
      ['sun', 'Sun through the blinds', 0, 1, 0.01, 0],
      ['matte', 'Etched anti-glare', 0, 1, 0.01, 0],
      [
        'roomC',
        'Room light colour',
        {
          neutral: 'Neutral',
          warm: 'Warm lamp',
          cool: 'Overcast',
          moon: 'Moonlight',
          red: 'Darkroom red',
          neon: 'Neon sign',
        },
        'neutral',
      ],
      ['bias', 'Light behind the monitor', 0, 2, 0.01, 0],
      ['biasHue', 'Its hue (°)', 0, 360, 1, 265],
      ['halo', 'Halation', 0, 1, 0.01, 0.24, 'Light bouncing inside the thick faceplate.'],
      ['haloR', 'Halation radius (mm)', 0.3, 14, 0.1, 2.6],
      ['bloom', 'Lens bloom', 0, 2, 0.01, 0.4],
      ['bezel', 'Light on bezel and desk', 0, 2, 0.01, 1],
      ['dust', 'Dust', 0, 1, 0.01, 0.16],
      ['smudge', 'Fingerprints', 0, 1, 0.01, 0.12],
      ['scratch', 'Scratches', 0, 1, 0.01, 0.05],
      [
        'shape',
        'Case shape',
        {
          monitor: 'Desk monitor',
          tv: 'Living-room television',
          portable: 'Portable with a handle',
        },
        'monitor',
      ],
      [
        'caseCol',
        'Case',
        {
          0: 'Beige',
          1: 'Charcoal',
          2: 'Black',
          3: 'Light grey',
          4: 'Wood',
          5: 'White',
          6: 'Avocado',
          7: 'Red',
          8: 'Orange',
        },
        0,
      ],
      [
        'decor',
        'Things around',
        { 0: 'None', 1: 'Office', 2: 'Living room', 3: 'Arcade' },
        1,
        'What stands on the desk and hangs on the wall. Its lamp follows the setting above.',
      ],
      ['desk', 'Desk', { 0: 'Wood', 1: 'Black', 2: 'White laminate', 3: 'Brushed steel' }, 0],
      [
        'led',
        'Power light',
        { green: 'Green', red: 'Red', amber: 'Amber', blue: 'Blue', off: 'Dead' },
        'green',
      ],
      ['yellow', 'Yellowed plastic', 0, 1, 0.01, 0.12],
      ['exposure', 'Exposure', 0.2, 4, 0.01, 1.45],
      [
        'ae',
        'Auto exposure',
        0,
        1,
        0.01,
        0,
        'How far the camera follows the picture: a dark screen brightens the room, a bright one dims it.',
      ],
      [
        'wb',
        'Camera white balance (K)',
        2500,
        10000,
        50,
        6500,
        'What the camera takes for white. Set for lamplight, near 3200, it turns a television blue.',
      ],
      [
        'fnum',
        'Aperture (f-number)',
        1.4,
        22,
        0.1,
        5.6,
        'Wide open, only what is as far as the middle of the picture is sharp, and the corners darken. At 22 everything is.',
        'log',
      ],
      ['shut', 'Camera shutter bar', 0, 1, 0.01, 0, 'The dark band you get when you film a tube.'],
      ['ca', 'Lens colour fringing', 0, 1, 0.01, 0],
      ['vign', 'Lens vignette', 0, 1, 0.01, 0.3],
      ['camGrain', 'Film grain', 0, 1, 0.01, 0.08],
      ['shake', 'Hand-held camera', 0, 1, 0.01, 0, 'The picture drifts and trembles a little.'],
      [
        'camYaw',
        'Camera to the side (°)',
        -60,
        60,
        1,
        0,
        'Or drag the set itself. Up close, hold Shift or use the middle button.',
      ],
      ['camPitch', 'Camera above (°)', -5, 45, 1, 0],
    ],
  ],
  [
    'Tube and room sound',
    [
      ['vol', 'Master volume', 0, 1, 0.01, 0.7],
      ['aWhine', 'Flyback whine', 0, 1, 0.01, 0.22, 'About 15.7 kHz. Many adults can’t hear it.'],
      ['whineT', 'Whine tuning (cents)', -1200, 1200, 10, 0],
      ['aHum', 'Mains hum', 0, 1, 0.01, 0.35],
      ['mains', 'Mains frequency', { 50: '50 Hz (Europe)', 60: '60 Hz (Americas)' }, 50],
      ['aDefl', 'Deflection buzz', 0, 1, 0.01, 0.22],
      [
        'aBuzz',
        'Picture buzz',
        0,
        1,
        0.01,
        0.25,
        'Generated from the lines on screen, so it changes with the picture.',
      ],
      ['aHiss', 'Signal hiss', 0, 1, 0.01, 0.4, 'Follows the snow level.'],
      ['aStat', 'Static crackle', 0, 1, 0.01, 0.3],
      ['aPow', 'Power and relay', 0, 1, 0.01, 0.8],
      ['aDeg', 'Degauss', 0, 1, 0.01, 0.8],
      ['aFan', 'Computer fan', 0, 1, 0.01, 0.16],
      ['aRoom', 'Room echo', 0, 1, 0.01, 0.3],
      ['aTape', 'Tape transport', 0, 1, 0.01, 0],
      ['aRain', 'Rain on the window', 0, 1, 0.01, 0],
      ['aClock', 'Wall clock', 0, 1, 0.01, 0],
      ['tone', 'Tone', -1, 1, 0.01, 0, 'Left is duller, right is brighter.'],
    ],
  ],
  [
    'Keyboard and computer',
    [
      [
        'keys',
        'Key switches',
        {
          spring: 'Buckling spring',
          clicky: 'Clicky',
          tactile: 'Heavy terminal',
          dome: 'Rubber dome',
        },
        'spring',
      ],
      ['aKey', 'Keyboard and mouse volume', 0, 1, 0.01, 0.6],
      ['aBeep', 'Speaker volume', 0, 1, 0.01, 0.4],
      ['aMus', 'Sound chip volume', 0, 1, 0.01, 0.55],
      ['aMed', 'Video volume', 0, 1, 0.01, 0.8],
      ['medFx', 'Play video through the small speaker', 0, 1, 0.01, 0.7],
      ['aHdd', 'Hard disk', 0, 1, 0.01, 0.45, 'It hums as long as the computer has a fan.'],
      ['aDisk', 'Diskette drives', 0, 1, 0.01, 0.45],
      [
        'baud',
        'Text speed (baud)',
        { 300: '300', 1200: '1200', 2400: '2400', 9600: '9600', 38400: '38400' },
        9600,
      ],
    ],
  ],
  [
    'Start-up and performance',
    [
      ['warm', 'Warm-up time (s)', 0.1, 12, 0.1, 2.2],
      [
        'strike',
        'Flicker at power on and off',
        0,
        1,
        0.01,
        0.6,
        'The picture flashes and wavers until the tube is warm, and leaves a dot behind when it goes. Limit flicker slows this down.',
      ],
      ['autoDeg', 'Degauss at power-on', 'check', true],
      ['fast', 'Skip the memory test', 'check', false],
      ['res', 'Render scale', 0.4, 1, 0.05, 1],
      ['auto', 'Lower render scale if slow', 'check', true],
      ['stats', 'Show frame statistics', 'check', false],
    ],
  ],
] as const satisfies readonly (readonly [title: string, items: readonly Item[]])[];

/* ── types read off the list ── */
type Row = (typeof GROUPS)[number][1][number];
type ValueOf<I> = I extends NumItem
  ? number
  : I extends CheckItem
    ? boolean
    : I extends readonly [string, string, infer O, ...unknown[]]
      ? `${keyof O & (string | number)}`
      : never;
export type Settings = { -readonly [I in Row as I[0]]: ValueOf<I> };
export type SettingId = keyof Settings;
export type SettingValue = Settings[SettingId];
/* settings of one kind, such as every slider */
export type IdOf<V> = {
  [K in SettingId]: [Settings[K]] extends [V] ? K : never;
}[SettingId];

interface MetaBase {
  id: SettingId;
  label: string;
  note?: string | undefined;
}
export interface NumMeta extends MetaBase {
  kind: 'num';
  min: number;
  max: number;
  step: number;
  def: number;
  log: boolean;
}
export interface CheckMeta extends MetaBase {
  kind: 'check';
  def: boolean;
}
export interface SelMeta<V extends string = string> extends MetaBase {
  kind: 'sel';
  opts: Readonly<Record<V, string>>;
  def: V;
}
export type Meta = NumMeta | CheckMeta | SelMeta;
type MetaOf<V> = [V] extends [number]
  ? NumMeta
  : [V] extends [boolean]
    ? CheckMeta
    : SelMeta<V & string>;

const isNum = (p: Item): p is NumItem => typeof p[2] === 'number',
  isCheck = (p: Item): p is CheckItem => p[2] === 'check';
function describe(p: Item): Meta {
  const id = p[0] as SettingId,
    label = p[1];
  if (isNum(p)) {
    const [, , min, max, step, def, note, scale] = p;
    return { id, label, kind: 'num', min, max, step, def, note, log: scale === 'log' };
  }
  if (isCheck(p)) return { id, label, kind: 'check', def: p[3], note: p[4] };
  return { id, label, kind: 'sel', opts: p[2], def: String(p[3]), note: p[4] };
}
const metas = GROUPS.flatMap(([, items]) => items.map(describe));
export const META = Object.fromEntries(metas.map((m) => [m.id, m])) as {
  [K in SettingId]: MetaOf<Settings[K]>;
};
export const DEF = Object.fromEntries(metas.map((m) => [m.id, m.def])) as Settings;
export const isSetting = (id: string): id is SettingId => Object.hasOwn(META, id);
/* what only a video signal can show: on an RGB connection these do nothing */
export const SIGNAL_ONLY: ReadonlySet<SettingId> = new Set([
  'std',
  'comb',
  'phase',
  'bleed',
  'chromaD',
  'ghost',
  'ghostD',
  'herr',
  'cochan',
  'spark',
  'sbar',
  'scram',
  'tape',
  'track',
  'head',
  'drop',
  'gen',
  'vcr',
  'guard',
]);
