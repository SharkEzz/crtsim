import type { CommandOs } from './os.ts';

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

   The system finds the file by itself: HELP, Tab and A:\DOS know the command from then on. */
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
export type App = CommandApp;
/* gives main() the right types; the system does the rest */
export const app = (a: App): App => a;
