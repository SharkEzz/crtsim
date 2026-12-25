import type { Player } from '#/audio/music.ts';
import type { Preset } from '#/config/presets.ts';
import type { SettingValue } from '#/config/settings.ts';
import type { Computer } from './computer.ts';

/* ───────────────────────── What the machine expects of others ───────────────────────── */

export type Point = [x: number, y: number];
export type Rgb = readonly [r: number, g: number, b: number];
/* a palette index, or a colour of its own */
export type Colour = number | Rgb;

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}
export interface Stats {
  preset: string;
  /* a setting differs from the preset */
  edited: boolean;
  tube: string;
  scan: string;
  display: string;
  render: string;
  load: string;
}
export type Voice = 'p50' | 'p25' | 'p12' | 'tri' | 'noise';

/* the settings of the monitor, lent to an application */
export interface Loan {
  set(id: string, v: unknown): boolean;
  preset(name: string): void;
  /* burns the picture of the moment into the phosphor */
  burn(): void;
  /* what the person has changed since stays as they put it */
  end(): void;
}
/* what is heard of a telephone call: tone and digits, ringing, then the two modems, or busy */
export type Stage =
  | 'dial'
  | 'ring'
  | 'busy'
  /* the two modems in a few seconds, then one after the other the stages of the whole thing */
  | 'quick'
  | 'greet'
  | 'answer'
  | 'probe'
  | 'echo'
  | 'exchange'
  | 'speed'
  | 'slow';
/* an answer from outside, or why there is none: NO CARRIER without a network, NO ANSWER from a
   site that does not let this page read it, BUSY from a modem that has another number */
export type Got =
  { url: string; status: number; type: string; body: ArrayBuffer } | { down: string };
/* the page, as the machine sees it: ui/host.ts implements this */
export interface Host {
  beep(freq: number, sec: number): void;
  tone(freq: number, sec: number, voice?: Voice): void;
  /* null stops the music */
  music(tune: string | null, loop?: boolean): void;
  playing(): boolean;
  player(): Player;
  /* what the sound chip is playing, or null when it is silent */
  wave(): Float32Array | null;
  /* the heads move over the hard disk, or in a diskette drive, and its light says so */
  disk(steps: number, drive?: 'a' | 'b'): void;
  relay(): void;
  /* the monitor gets a picture again, after none at all */
  signal(): void;
  get(id: string): SettingValue | undefined;
  set(id: string, v: unknown, quiet?: boolean): boolean;
  presets(): Record<string, Preset>;
  preset(name: string): void;
  /* the monitor for a while: end() puts back what was changed through it */
  lend(): Loan;
  degauss(): void;
  burn(): void;
  power(on: boolean): void;
  note(text: string, ms?: number): void;
  /* a timer: sounds and says so, even when the page is hidden */
  ring(text: string): Promise<void>;
  pointer(own: boolean): void;
  stats(): Stats;
  pick(kind: 'text' | 'media'): void;
  cam(): Promise<void>;
  save(name: string, text: string): Promise<void>;
  /* to the clipboard of the computer; false when the browser refuses */
  copy(text: string): Promise<boolean>;
  /* runs the code of an application from the disk, and gives what it defines */
  evaluate(code: string): unknown;
  /* the sound of a call; null cuts it */
  phone(call: { stage: Stage; digits: string; bps: number } | null): void;
  /* '' when the modem of this computer answers to that number, or BUSY, or NO ANSWER */
  modem(number: string, signal: AbortSignal): Promise<string>;
  /* reads an address, through that modem when there is a number */
  fetch(url: string, number: string, signal: AbortSignal): Promise<Got>;
  llm(url?: string): string;
  ask(messages: Message[], on: (text: string) => void, signal: AbortSignal): Promise<string>;
}

interface BaseProgram {
  /* machine time at the start, set by Computer.start() */
  t0?: number;
  /* again: the video mode changed under a running program */
  init?(c: Computer, again: boolean): void;
  text?(s: string): void;
  /* false: not handled, so Esc and Enter leave */
  key?(k: string): boolean | void;
  mouse?(x: number, y: number, b: number): void;
  /* the letters it takes with Ctrl, given as ^B */
  ctrl?: string;
  /* the wheel turned over the glass, by so many lines */
  wheel?(lines: number): void;
  end?(): void;
  /* something else is about to take the screen: save what would be lost */
  keep?(): void;
  /* runs once the person has left */
  then?: () => void;
  /* machine time goes by, whether or not there is something to draw */
  tick?(dt: number): void;
  /* opens an application next to what it shows, as the desktop does */
  start?(id: string, ...args: string[]): void;
  /* something it had launched failed: it says so in its own way */
  fault?(text: string): void;
  /* takes the function keys, which the browser otherwise keeps for itself (F5 reloads) */
  fkeys?: boolean;
}
/* writes character cells; the machine draws them */
export interface CellProgram extends BaseProgram {
  cells: true;
  draw(c: Computer): void;
}
/* paints the picture itself, every frame */
export interface PixelProgram extends BaseProgram {
  cells?: false;
  draw(c: Computer, t: number, dt: number): void;
}
export type Program = CellProgram | PixelProgram;

/* something that runs at the prompt: BASIC, chat */
export interface Job {
  step(dt: number): void;
  key?(k: string): void;
  /* characters typed while it runs; without this they wait for the next prompt */
  text?(s: string): void;
  /* text after "Break" */
  brk?(): string | void;
  /* the machine restarts under it */
  end?(): void;
}
