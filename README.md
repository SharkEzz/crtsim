# CRT workbench

A cathode-ray tube simulator, with an imaginary 1984 computer (the ORISON-16) running on it.

It needs Node 26 or newer.

    npm install
    npm run dev      # development server
    npm run build    # dist/crt-workbench.html, a single file, to open by double-clicking
    npm test         # checks the types, builds, then replays a whole scenario in Chromium
    npm run typecheck
    npm run format   # Prettier

## The tower

The computer is to the left of the screen, and is operated with the mouse. In a narrow window, the
Zoom button or the wheel pulls back until the whole desk is visible.

- **ON/OFF**: cuts the power to the computer, not to the monitor, which has its own button.
  Reloading the page always turns it back on.
- **RESET**: restarts, counting the memory again. Ctrl+Alt+Del is quicker.
- **TURBO**: 12 or 6 MHz. At 6, everything runs half as fast, except the music, the clock and the
  modem.

Booting takes 18 seconds, as on a machine of the time: Esc cuts the memory count short, and
"Skip the memory test", in the settings or in the setup, boots in one second. Del, during boot,
opens the BIOS setup. The C: disk keeps its files in the browser: its real room is therefore much
smaller than the 500 MB displayed.

## Layout

| Folder          | Contents                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `src/main.ts`   | startup and display loop                                                                       |
| `src/config/`   | monitor settings and presets                                                                   |
| `src/tube/`     | WebGL engine; `shaders/` has one file per pass                                                 |
| `src/scene/`    | cases, desk, wall and objects of the room (Three.js); models made by the scripts of `blender/` |
| `src/audio/`    | monitor sounds, music player                                                                   |
| `src/machine/`  | computer, shell, commands, disk, BIOS, editor, file manager, BASIC, chat, help                 |
| `src/programs/` | drawing, games, effects, pictures and videos                                                   |
| `src/desktop/`  | desktop, windows and applications                                                              |
| `src/apps/`     | applications: one file each, found on their own                                                |
| `src/os/`       | what the system lends to applications, and their life from launch to end                       |
| `src/ui/`       | page around the screen: shared state, panel, view, input, link with the machine                |

The machine only knows the page through `src/ui/host.ts`. The variables that several modules of
`src/ui/` reassign are in `state` (`src/ui/state.ts`).

## Writing an application

One file in `src/apps/`, and that is all: its name is that of the command. `HELP`, the Tab key and
`C:\DOS` know it right away. For example `src/apps/hello.ts`:

```ts
import { app } from '#/os/app.ts';

export default app({
  kind: 'command',
  help: 'HELLO name says hello.',
  async main(os, [name]) {
    name ??= await os.ask('Your name? ');
    os.print(`Hello, ${name}!`, 14);
  },
});
```

`main` reads from top to bottom: it waits for a line (`os.ask`), a key (`os.key`) or a moment
(`os.sleep`) with `await`, and the command is over when it returns. Ctrl+C stops it at the `await`
it has reached; a `finally` block still runs.

`kind` says where it lives: `command` at the prompt, `text` for the whole screen in characters
(`os.screen`), `pixels` for the whole screen in dots (`os.screen`, or `os.grid` in 320 x 200 for a
game). Those that take the screen draw, then wait for a key or for the next frame:

```ts
for (;;) {
  draw();
  const k = await os.key(); // a character, or a name: Enter, ArrowUp, Escape…
  if (!k || k === 'Escape') return; // '': the screen is going away, time to save
}
```

```ts
while (await os.frame()) {
  os.grid.clr();
  os.grid.disc(160 + 80 * Math.sin(os.time), 100, 12, 14);
}
```

Esc closes an application that never reads the keyboard. What it changes on the monitor with
`os.tube` goes back into place when it stops, even on an error.

`window` puts the application in a window of the desktop, which has its own coordinates. Its name,
typed at the prompt, opens the desktop on it. A button is drawn on every frame and says whether it
has just been pressed:

```ts
export default app({
  kind: 'window',
  help: 'Counts clicks.',
  size: [16, 5], // in characters
  async main(os) {
    const { win } = os;
    let n = 0;
    while (await os.frame()) {
      win.clear();
      if (win.button(8, 8, 'Count')) n++;
      win.text(8, 28, String(n));
    }
  },
});
```

`icon` is the desktop icon: draw it with `ICONS`, then copy the `.ICN` file (`EXPORT` gives it to
you). `opens` says which files the application opens, on the desktop, in `FILER` and at the prompt.

`src/apps/` holds an example of each kind: `cal.ts`, `filer.ts`, `snake.ts` and `mines.ts`.
Everything the system lends is in `src/os/os.ts`. During `npm run dev`, saving the file is enough:
the next command starts the new version, without restarting the machine.

`WRITER` (`src/apps/writer.ts`) is the most complete example of a text application: menus, mouse,
Ctrl shortcuts, questions, files. It is a word processor. Its `.DOC` files remain readable files,
which `TYPE` shows and `EDIT` changes, and `Export for Word` turns them into an `.RTF`.

### Going online

It takes a line: the `Modem` application of the desktop holds it as long as its window is open,
and closing it hangs up. The lights of the box set beside the screen are those of that window. At
the prompt, `DIAL` does the same until `DIAL /H`. `os.fetch()` then reads an address; a command,
like `WEATHER`, that finds no line places a brief call itself:

```ts
const page = await os.fetch('https://en.wikipedia.org/wiki/Minitel');
if (page.ok) os.print(page.text().length);
```

The browser only lets a page read the sites that accept it (the weather, Wikipedia). For the
others, it takes a relay, a small program to run on the same computer:

```sh
npm run modem              # gives a number, to type once into the Modem window
npm run modem -- --new     # changes the number
```

It fetches the pages and hands them over as they are. It only listens to this computer (port
1984), only answers whoever knows its number (kept in `.modem`, out of git) and refuses local
network addresses. Nothing else depends on it. The speed of the line is set in the BIOS setup.

`WEB` is the browser: `WEB` alone opens pages from 1984, which are `.HTM` files of `C:\WEB` to
change with `EDIT`; `WEB en.wikipedia.org/wiki/Minitel` opens an address and `WEB two words`
searches for them. Text, links, tables and pictures in sixteen colours, with no style sheet and no
JavaScript.

### Giving it to someone

```sh
npm run app -- icons        # exe/ICONS.EXE, with everything it imports
npm run app -- ~/test.ts    # a file from elsewhere works too
```

Dropped on the page, even one opened by double-clicking, the `.EXE` installs itself in `C:\DOS` in
place of the previous version. It really does contain its code: `COPY` copies it, `DEL` removes it.
It runs in the page without any barrier and can therefore read everything there: only install what
you know the author of.

If an application started by `AUTOEXEC.BAT` hangs the machine at every boot: Ctrl+Alt+Del, then
Del right away, opens the BIOS setup. In `ADVANCED CMOS SETUP`, set `Run AUTOEXEC.BAT` to
`Disabled`, and F10 saves.

## TypeScript and modules

Nothing is transpiled on the Node side: the test and `vite.config.ts` run as they are, and `tsc`
only checks the types. Hence a few rules, which `tsconfig.json` enforces:

- no syntax that produces code (`enum`, `namespace`, properties declared in a constructor);
- imports carry the `.ts` extension, and `import type` is used for types;
- `#/` stands for `src/` (`imports` field of `package.json`), to go from one folder to another;
- shaders are `.glsl` files, imported with `with { type: 'text' }`. Vite 8.4 does not read this
  attribute yet: a small plugin of `vite.config.ts` takes care of it. Node reads it with
  `--experimental-import-text`, but nothing it runs here loads the shaders.

The types of the settings are inferred from `GROUPS` (`src/config/settings.ts`): adding a line there
is enough. What the machine expects from the page is described by `Host` (`src/machine/types.ts`).

## Tests

`test/smoke.ts` compares the page with `test/golden.json`, recorded on the original single-file
version. It uses `/usr/bin/chromium`, or the path given in the `CHROMIUM` variable.

- `node test/smoke.ts <url|file> --only=basic,desk`: a few sections only.
- `--write`: records a new reference, after an intended change of behaviour.
- `--gl`: also compares the picture of the tube to the pixel. This depends on the machine: first
  record a separate reference with `--write --gl --golden=<file>`.

`test/gallery.ts` photographs each preset at three distances (monitor, glass, close-up), plus a few
separate scenes (switched off, warming up, degauss, magnet), on the graphics card:

    npm run build && npm run gallery -- --out=gallery/before     # before a rendering change
    npm run build && npm run gallery -- --before=gallery/before  # after: gallery/current/index.html

In `index.html`, a click on a picture switches between the old one and the new one, and each picture
shows its mean difference from the old one (from 0 to 255 per channel). `--only=vhs,off` limits to
the presets and scenes whose name contains one of these words; `--set=ae=1,camGrain=0.6` forces
settings on top of every preset, to try things out. The `gallery/` folder is not tracked by git.

`test/bench.ts` measures what each pass of the tube costs, in milliseconds per frame, for one preset
in RGB and one in composite: `npm run build && npm run bench`. Give it another built file to compare
two versions.
