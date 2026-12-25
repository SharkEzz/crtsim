import type { Player } from '#/audio/music.ts';
import type { Sound } from '#/audio/sound.ts';
import type { Preset } from '#/config/presets.ts';
import { PRESETS } from '#/config/presets.ts';
import type { Settings } from '#/config/settings.ts';
import { DEF } from '#/config/settings.ts';
import type { Computer } from '#/machine/computer.ts';
import type { Tube, View } from '#/tube/tube.ts';

/* ───────────────────────── State shared by the page ───────────────────────── */
/* elements of index.html that are more than plain HTML elements */
interface Special {
  gl: HTMLCanvasElement;
  kbd: HTMLTextAreaElement;
  file: HTMLInputElement;
  preset: HTMLSelectElement;
  saveF: HTMLFormElement;
  saveN: HTMLInputElement;
  find: HTMLInputElement;
  json: HTMLTextAreaElement;
}
type Plain =
  | 'stage'
  | 'stat'
  | 'note'
  | 'bar'
  | 'panel'
  | 'ctl'
  | 'io'
  | 'iom'
  | `b${'Pow' | 'Deg' | 'Mag' | 'Ld' | 'Zoom' | 'Snd' | 'Pan' | 'Cls' | 'Reset' | 'Save' | 'IO' | 'Del' | 'Copy' | 'Load'}`;
type Elements = Special & Record<Plain, HTMLElement>;
export const $ = <K extends keyof Elements>(i: K) => document.getElementById(i) as Elements[K],
  store = {
    get<T>(k: string, d: T): T {
      try {
        return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d;
      } catch {
        return d;
      }
    },
    set(k: string, v: unknown): void {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
  };
/* current settings, by id */
export const P: Settings = { ...DEF };
/* everything several modules reassign; an import cannot be */
interface State {
  /* the machine, set by main.ts before anything reads it */
  tube: Tube;
  snd: Sound;
  comp: Computer;
  pl: Player;
  /* saved presets, current preset */
  user: Record<string, Preset>;
  cur: string;
  /* the view the camera is heading for */
  tv: View;
  /* the running program shows its own pointer */
  ptr: boolean;
  /* sound has been started */
  awake: boolean;
  magOn: boolean;
  /* seconds before the automatic degauss */
  autoD: number;
  /* picture sound: 0 idle, 1 changed, 2 sent */
  pic: 0 | 1 | 2;
  stop: boolean;
}
export const state: State = {
  tube: undefined!,
  snd: undefined!,
  comp: undefined!,
  pl: undefined!,
  user: store.get('crt.user', {}),
  cur: 'Colour monitor, well kept',
  tv: undefined!,
  ptr: false,
  awake: false,
  magOn: false,
  autoD: 0,
  pic: 0,
  stop: false,
};
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const all = (): Record<string, Preset> => ({ ...PRESETS, ...state.user });
export const base = (): Settings => ({ ...DEF, ...all()[state.cur] });
