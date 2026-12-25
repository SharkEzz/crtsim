import type { CommandOs, PixelOs, TextOs, WindowOs } from './os.ts';

/* ───────────────────────── What an application is ─────────────────────────
   One file of src/apps/ is one application, and the name of the file is its command:

     export default app({
       kind: 'command',
       help: 'HELLO name says hello.',
       async main(os, [name]) {
         name ??= await os.ask('Your name? ');
         os.print(`Hello, ${name}!`, 14);
       },
     });

   The system finds the file by itself: HELP, Tab and A:\DOS know the command from then on.

   One that takes the screen draws, then waits for a key or for the next frame:

     while (await os.frame()) os.grid.disc(160, 100, 40 + 20 * Math.sin(os.time), 14);

   frame() is false when it is time to leave. Esc leaves an application that never reads the
   keys; one that does decides for itself. */
interface About {
  /* what HELP says of it */
  help: string;
  /* the heading HELP lists it under; Apps when left out */
  group?: string;
  /* other names for the command */
  alias?: string[];
}
/* prints lines and asks for others, at the prompt */
export interface CommandApp extends About {
  kind: 'command';
  main(os: CommandOs, args: string[]): Promise<void> | void;
}
interface Visible extends About {
  /* its name on the desktop; the command, when left out */
  title?: string;
  /* Twelve rows of sixteen letters: . clear  # ink  w white  y yellow  c cyan  r red  g green
     b blue  s grey. ICONS draws them. One that takes the screen only shows on the desktop when
     it has an icon; it is in the Orison menu all the same. */
  icon?: string;
  /* the files it opens, such as .ICN: their name is its first argument */
  opens?: string[];
}
interface OnScreen extends Visible {
  /* wants the mouse, and shows its own pointer or what is under it */
  mouse?: boolean;
  /* wants the wheel, which otherwise moves the person closer to the screen */
  wheel?: boolean;
  /* takes F1 and F3 to F10, which the browser keeps for itself otherwise */
  fkeys?: boolean;
  /* The letters it takes with Ctrl, such as 'bz'; they come as ^B and ^Z. With c, Ctrl+C no longer
     stops it. With v, a text that is pasted comes in one piece, after ^V. */
  ctrl?: string;
}
/* takes the screen and writes characters */
export interface TextApp extends OnScreen {
  kind: 'text';
  main(os: TextOs, args: string[]): Promise<void> | void;
}
/* takes the screen and paints */
export interface PixelApp extends OnScreen {
  kind: 'pixels';
  main(os: PixelOs, args: string[]): Promise<void> | void;
}
export type ScreenApp = TextApp | PixelApp;
/* lives in a window of the desktop; its command opens the desktop on it */
export interface WindowApp extends Visible {
  kind: 'window';
  /* width and height in characters, and the least they can be when the window can be sized */
  size: [w: number, h: number];
  min?: [w: number, h: number];
  main(os: WindowOs, args: string[]): Promise<void> | void;
}
export type App = CommandApp | ScreenApp | WindowApp;
/* gives main() the right types; the system does the rest */
export const app = (a: App): App => a;
