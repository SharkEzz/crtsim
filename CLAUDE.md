# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The README describes the folders and the TypeScript rules; this file adds what requires having read several modules. Everything in the repository is in English: documentation, commit messages, comments, and the text shown by the page.

## Commands

```sh
npm run dev         # development server
npm run build       # dist/crt-workbench.html, a single self-contained file
npm run typecheck   # tsc twice: src/, then test/ and vite.config.ts
npm run format      # Prettier, .glsl shaders included; no other linter
npm test            # typecheck, build, then the whole suite in Chromium
```

Part of the tests (the names are in `SECTIONS`, at the top of `test/smoke.ts`):

```sh
npm run build && node test/smoke.ts dist/crt-workbench.html --only=basic,desk
TIMES=1 node test/smoke.ts dist/crt-workbench.html    # duration of each section
```

The test reads the built file: run the build again first, otherwise it judges the old code. It needs `/usr/bin/chromium`, or the `CHROMIUM` variable.

To judge a rendering change by eye, the gallery photographs each preset at three distances on the graphics card (one minute):

```sh
npm run build && npm run gallery -- --out=gallery/before      # before
npm run build && npm run gallery -- --before=gallery/before   # after: gallery/current/index.html
npm run gallery -- --only=vhs,off --out=<folder>              # a few presets or scenes
npm run gallery -- --set=ae=1,camGrain=0.6 --out=<folder>     # a setting forced on all, to try
```

The gallery also gives the mean time of a frame. To know which pass costs what:

```sh
npm run build && npm run bench                 # milliseconds per pass, in RGB and in composite
npm run bench -- <another built file>          # the same measurement on an old version
```

## Constraints

- Node ≥ 26 runs the `.ts` files directly, without transpiling: erasable syntax only (no `enum`, no `namespace`, no property declared in constructor parameters), `.ts` extension in imports, `import type` for types, `#/` for `src/`.
- Shaders are imported with `with { type: 'text' }`, which only the small plugin of `vite.config.ts` makes possible. A module that imports them (`tube.ts`) therefore does not load as it is in Node.
- From Vite 8.5 on, `experimental: { importAttributes: true }` should replace this plugin (seen in the beta, not tried).

## Architecture

On every frame, `step()` in `src/main.ts` chains: music, `Computer.tick()` (the machine paints `px`, an RGBA image), `Tube.frame()` (turns it into a cathode-ray screen), then sound, which depends on the state of the tube.

**Machine and page.** `src/machine/` does not touch the page: everything goes through the `Host` interface (`machine/types.ts`), implemented by `ui/host.ts`. A new capability requires both. The only exception is `localStorage` (disk, high scores), read and written on the spot.

**`Computer`** (`machine/computer.ts`) is a state machine without `await`:

- `out` is the queue of what remains to be displayed: characters, pauses, functions to run. `say`, `wait` and `do` add to it; `tick()` empties it at the pace of the `baud` setting. A command that must follow some output goes through `do()`.
- `rd` waits for a line at the prompt (`ask`), `job` is a process that advances through `step()` (BASIC, chat), `prog` is the program that occupies the screen.
- `idle()` brings back the prompt. Every command must return to it, otherwise the machine stays mute.
- `choose(keys, cb)` waits for a key (Y/N, "Abort, Retry, Fail?", `-- More --`): it is a `job`, and `idle()` resumes afterwards.
- The attribute byte of a cell is that of the PC: ink (bits 0 to 3), background (4 to 6), blink (7). Bit 8, added, underlines; the test harness brings attributes down to one byte when nothing is underlined, to keep the earlier hashes. ANSI sequences are only read by `put()` if `ANSI.SYS` is loaded by `CONFIG.SYS`.

**Shell** (`machine/shell.ts`): variables (`%NAME%`, `%1`), redirection (`>`, `>>`), filters (`| MORE`, `SORT`, `FIND`), batch files (`IF`, `GOTO`, `CALL`, `SHIFT`, `FOR`) and command lookup. A redirection takes back from `out` what the command has just put there: only what is displayed right away is captured, not what a `do()` will display later. Commands are in `machine/commands.ts`: `INTERNAL` for those of the shell, `COMMANDS` for those that are files of `C:\DOS`. A program file starts with a line that says what it launches (`runs()`), so renaming it breaks nothing and erasing it removes the command. A new command requires an entry in `COMMANDS` (or `INTERNAL`) and its text in `HELP` (`machine/help.ts`), without which `HELP` and the Tab key ignore it.

**Applications** (`src/apps/`, one file each). This is the way to add something; the earlier commands, programs and windows stay as they are and move to this style when they are touched.

- `os/found.ts` finds them (`import.meta.glob`) and gives them to `os/registry.ts`, which `commands.ts` listens to with `watch()` to fill `COMMANDS`, `HELP`, `ALIAS` and the ROM. In development, `found.ts` runs again on every change; `registry.ts` never does. Keep nothing of an application anywhere else than through `watch()` or `applications`.
- `main()` is an `async` function. It only awaits promises made by `Task.wait()` (`os/task.ts`): that is where the application is stopped, by a `Stop` exception. A new function of `os/os.ts` that waits must go through `wait()`, and one that displays through `check()`, otherwise a stopped application keeps acting.
- `os/launch.ts` turns a command into a `job`. What it displays does not exist yet when `exec()` returns: with a filter or a redirection, the shell receives it at the end through `launched`.
- `program()` (same file) turns it into a `Program` for those that take the screen. `tick()` wakes `frame()` and `sleep()` there; the application therefore draws between two frames, not in `draw()`. `key()` returns `Resize` when the video mode changes: redraw everything. `os.run(p)` lends the screen to another program and takes it back.
- On the desktop, `desktop/running.ts` puts the application in a window. It draws in its own image (`os/pane.ts`), between two frames of the desktop, which only shows the last finished one (`shown`, copied by `frame()`). A click counts for a single frame: `press` is reset on each `frame()`.
- The desktop icons are read again every second (`Desk.look()`): those of `APPS`, then the applications that still have their file in `C:\DOS`. A file `C:\ICONS\<name>.ICN` replaces any of them.
- An `.EXE` made by `tools/app.ts` has a first line `OX:app {…}` (name, kind, help, icon), read without running anything; the rest is its code, run by `Host.evaluate()` on opening only. `os/installed.ts` finds them on the disk: go through `sh.apps()`, which gathers them with those of `src/apps/`, rather than through `applications`.
- Network: `Computer.online` says whether the line is open. The `apps/modem.ts` window holds it and hangs up when closing, however that happens (`task.after`); `DIAL` takes it from the prompt. `Computer.call` says which step of a call is being heard, and `received()` counts what arrives. Without a line, `os.fetch()` (`os/os.ts`) fails (`cut()`, `said` is `NO CARRIER`), except for a command (`dials`): the real request goes out right away and `dial()` (`os/line.ts`) plays the call while it advances, rings until the answer, then hangs up at the end. On the page side, `ui/net.ts` goes through the modem (`tools/modem.ts`, number in `cmos.phone`), otherwise directly. An answer from the modem itself carries the `x-modem` header; without it, it is the site's. `os.pause()` waits, but a key cuts it short. The sounds are in `audio/modem.ts`, which Node loads on its own: `talk()` gives the steps of the negotiation, whole (V.8bis, V.8, V.34, V.90; `full`) or summed up in a single one.
- `WEB` (`apps/web.ts`): `apps/web/layout.ts` turns HTML, read by `DOMParser`, into boxes on a character grid (`lay()`), redone when the mode changes or when an image without a size arrives; `apps/web/picture.ts` dithers images. The files of a subfolder of `src/apps/` are not applications. Wikipedia articles go through its API, which accepts any page; `os/plain.ts` brings a text down to the letters of the font. The 1984 pages are in `machine/pages.ts`.
- `WRITER` (`apps/writer.ts`): `apps/writer/text.ts` holds the text, paragraphs never modified in place. An edit makes new ones, so undoing goes back to an earlier list, and the lines of a paragraph are only computed once. Pages are always counted over 62 columns, even when the screen has 40. What is not saved is kept in `UNSAVED.DOC` after three seconds, and offered at the next launch.
- `ctrl: 'bz'` gives an application Ctrl+B and Ctrl+Z (`^B`, `^Z`). With `c`, Ctrl+C no longer stops it; with `v`, pasted text arrives in one block, behind `^V`.
- The wheel moves closer to the screen, except for a program that has `wheel`; Ctrl gives it back to the zoom.
- `os.tube` goes through `Host.lend()` (`ui/settings.ts`): `lent` keeps what each setting was worth, gives it back at the end unless the person has touched it since, and `save()` never records a lent value.
- A promise does not advance during a synchronous loop: `T.run()` therefore does not advance an application, the harness will need an `async` variant.

**Startup** (`boot()`, `post()`, then `load()`): `machine/post.ts` displays the tests and the configuration table, then `load()` reads `ORISON.SYS` and `COMMAND.COM` from the disk (missing: "Non-system disk"), `CONFIG.SYS`, `AUTOEXEC.BAT`. As long as `Computer.post` is true, Del opens the setup (`machine/setup.ts`), and nothing else opens it: even the quick boot therefore waits one second. It works on a copy of the settings (`Values`), written only on saving, and restarts the machine on leaving. It can restore the original files: it is the way out for a formatted disk. It is always in 80 columns. `setup.ts` and `computer.ts` import each other: nothing of one must be used by the other when the module loads.

- The computer has its power supply (`Computer.on`, `turn()`), the monitor its own (`pow()`). `pc()` (`ui/actions.ts`) is the only one to call it: it also takes care of the sound. When off, `key()`, `text()` and `tick()` do nothing. `boot()` starts with `halt()`, which stops everything that was running.
- Without `turbo`, `tick()` does nothing on one frame out of two: everything is therefore twice as slow, without anything else needing to know. What must keep real-world duration and is counted in machine time is multiplied by `pace` (the modem call). Timers and music have their own clock.
- `Host.disk()` also turns on the drive light, through `work()`: `leds` gives the lights of the front panel.
- A cold boot takes 18 seconds: black screen (`dark`), video card, BIOS, memory, drives, table, DOS. At the end of the black, `light()` (`post.ts`) warns the monitor (`Host.signal()`) if the power has just arrived (`fresh`). Esc cuts the memory count short. `boot(true)` takes one second, without any of that.
- The machine waits for its disk: a command that reads or writes goes through `Computer.read(seconds)`, which makes the noise and holds back the rest in `out`. The noise lasts exactly what is asked, `PIECE` per chunk, and what opens waits for silence: `reading` says what is left of it, `settle()` waits for it in `out`, `busy` then `after` on the desktop. So nothing must call `snd.disk()` without going through `Host.disk()`, nor make the disk scratch once displayed. `Shell.loads()` gives the loading time of a program from the size of its file.
- BASIC runs `SPEED` instructions per second of the machine (`machine/basic.ts`), not as many as the browser can.
- Nothing must loop without limit in a `tick()`, the tab would freeze: `Basic.slice()` stops after a few milliseconds and `tick()` limits the functions run per frame.

**Programs** (`Program` in `machine/types.ts`). A `CellProgram` writes characters (the editor, the BIOS setup) with the functions of `machine/cells.ts`; `fkeys` gives it the function keys, which the page otherwise leaves to the browser. A program that opens another one and wants to come back gives it a `then` and itself returns the original screen in `end()` (`os.run()` does it for an application); a `PixelProgram` paints `px` itself (games, effects, media, desktop). The graphic commands are in `PROGS` (`programs/effects.ts`), the games in `programs/games.ts` (`SNAKE` is an application; what the games share is in `os/arcade.ts`). `init(c, again)` is called again with `again` when the video mode changes along the way.

**Desktop.** `Desk` is a `PixelProgram`. It only has the sixteen colours of the machine: `Gx.rect()` dithers the others, text takes the closest one. Every call to an application goes through `guard()`, which closes the window and shows a bomb if it fails. It ignores the mouse while loading. Its windows are `App` classes (`desktop/apps.ts`, except for applications) that keep a reference to the `Desk` that opened them: do not hand them to another one. Clickable areas are declared again on each frame by `zone()` and `btn()`.

**Tube** (`tube/tube.ts`). The passes chain like this: `enc` (composite signal), `dec`, `spot`, `phos`, `down`, `hal` (halation ring, at a quarter of the size), `fin` (the picture as it comes out of the glass, flat and seen from the front, in linear light), the 3D scene (`draw3()`, see below), then the camera: `mtr` and `met` (light meter and focusing), `coc`, `til` and `bok` (depth of field), `cam` (lens, exposure, sensor, encoding). `mrk` (`marks.glsl`) draws what is laid on the glass (dust, scratches, smudges, cracks), kept in cache. `room.glsl` holds what `mrk` and the glass share (reflection of the room, fingerprints). What belongs to the tube goes in `fin` or before, what surrounds it in the scene, what belongs to the shooting in `cam`. The sources are assembled in the constructor (`COMMON + GLASS + …`), so a pass file does not compile on its own. A uniform `p_xxx` automatically receives the `xxx` setting. A setting that changes the marks on the glass must be listed in `MARKS`. The flat passes draw the area given by `flatView()`, which covers what the camera sees of the phosphor and stays the same as long as possible while it turns (moving it blurs the persistence), and not the view itself: `uC` and `uS` are those of this area, and `toFlat()` goes from the final picture to it. `phos` writes in the alpha of its output what the screen sends back of light at this spot (phosphor or black matrix): `fin` uses it for the switched-off screen and for halation. The persistence (`Af`) keeps in its alpha the heat of the mask.

Switching on and off is in `tube/power.ts`, stateless functions of time, which Node can load on its own: `rising()` and `falling()` give high voltage, current of each gun, size of the raster and light of the bare tube (`glow`), which nothing switches off as long as the power supply is not stable. The `strike` setting doses them. With `safe`, the whole screen must never exceed three flashes per second. `tube.pt = 99` gives a warm tube; `left` is the heat that remained at the last switching on.

Depth of field follows the aperture (`fnum`); at 22, its passes do not run. `focus.glsl` derives the blur of each point from the depth of the scene, copied along with the picture by `Solid.draw()`. The alpha of this picture is 0 on the glass: there, it is the phosphor behind that counts, not the glass. Focusing is done on what is in the middle of the picture; it is kept in the alpha of `met`, as a fraction of the sighting distance, so as not to lose it during a zoom. `bok` works at half the size and separates what is behind the focus from what is in front. The dust on the glass has its own blur (`uDof`), because it is drawn flat, and the reflection of the room its own (`uSoft`).

A setting at zero must cost nothing. An `if` on a uniform is not enough when it surrounds a fixed-length loop: the driver unrolls it and runs it anyway (measured on Mesa radeonsi, where the decoder cost twice as much). Bound the loop by a uniform, like `uTaps` in `dec.glsl`, and check with `npm run bench`. What can be done in the signal passes (1280 dots per line) rather than in `phos` (the whole screen) is almost free there: the vertical foldover is in `spot`.

**3D scene** (`scene/scene.ts`, Three.js). `Solid` draws case, stand, desk and wall in the WebGL context of the tube, and lays the picture of `fin` on a thick, curved slab (`slab.frag.glsl`).

- Three cases (`shape` setting): monitor, television, portable. Their shared measurements (front panel, opening, knobs, light, texts, desk) are in `scene/shapes.json`, read by Blender, the drawing, the mouse (`controlAt()`, `onCase()`) and the framing (`Tube.fit()`) alike: do not copy them elsewhere. Go through `caseOf(P)`.
- The models come from Blender: `blender --background --factory-startup --python blender/cases.py` remakes `src/scene/models.glb` entirely, a hand edit would be lost. To be run again after any change to `shapes.json` or to the script, then rebuild. `glb.ts` reads this file without waiting (the tests and the gallery count on it), but only the shapes and the place of each object: neither colours, nor textures, nor parents.
- The objects of the room (`decor` setting: office, living room, games room) are made by `blender/decor.py`, which remakes `src/scene/decor.glb`: each one around its own foot. `scene/decor.ts` decides where to put them, their material, what is printed on them (painted on a canvas) and the lamps; moving an object therefore does not require Blender. `primitives.py` holds the simple shapes common to both scripts. The letters of the keyboard and its keys come from `scene/keys.json`. A sheet without thickness is made with `piece(…, recalc_normals=False)`, otherwise it may come out inside out and stay invisible.
- The modem beside the screen is in every room (`LINE` in `decor.ts`), on a phone directory without which the keyboard would hide its lights. `scene/modem.json` gives the measurements of its front to Blender and to the print. Its lights follow `Computer.lamps`, which the Modem window also reads. They can change on every frame: `blink()` turns them off in the kept part, and `light()` adds them (`uOwn`, `uDot…`). `Tube.dotV` gives their brightness, from 0 to 1: POWER and TURBO go out slowly, with the power supply, the others follow the data.
- A diode, a segment and the red filter of the display are `prop` materials with one more word (`SORT` in `scene.ts`: `DIODE`, `SEGMENT`, `FILTER`). `chip()` (`matter.glsl`) makes them brighter in the middle; it reads `vP`, the spot on the face, from -1 to 1, which `faced()` computes for a diode and Blender for a segment.
- The tower is on the other side, in every room too (`TOWER_` in `decor.ts`). `scene/tower.json` gives Blender, the print, the lights and the mouse the measurements of its front. Its lights (`Computer.leds`) come after those of the modem. The display and the position of the buttons change rarely: `Shot.front` is in the `key` key. The segments are made in groups (`groups` in `tower.json`: `seg0` never lit, `seg1` always, `seg2` at 12 MHz, `seg3` at 6), at the bottom of a hollow; they follow the brightness of POWER and are, like the lights, outside the kept part.
- The front of the tower is tilted: the mouse looks for it with its own ray (`Tube.ray()`, `towerAt()`), not with `toTube()`. `press()` and `release()` (`ui/actions.ts`) do what the buttons do; `tube.finger` is the one being held, and pushes it in on the picture.
- The framing has three notches (`Tube.mode`): `glass`, `monitor`, `desk`, the last one to see the tower in a narrow window (`around()` in `scene/tower.ts`). `whole()` (`ui/view.ts`) says whether the whole monitor is in the frame.
- The `x` of an object is given for the monitor and follows the edge of a wider case. Those that have a `rest` darken the desk at their foot, hide the screen from it and soften their shadow: the shader knows eight at most (`RESTS`).
- Two Three lights, present even without decor (adding one would recompile every material): `sun` (window) and `lamp` (follows `lampL` and `ambient`, like its reflection in the glass). The neons and the lampshade light without shadow, in `picture()` (`uGlow…`). The `sun` setting cuts the light of the window into blinds, in `shadow.glsl`.
- An object is named "case/part"; `MATTER` gives its material from the part, and a part missing from this list takes the colour of the case.
- The glass and the inner edge of the bezel are built in code (`slab()`, `bezel()`), because their shape follows `curveX`, `curveY` and `corner`. `zGlass()` and `edge()` repeat `slab.frag.glsl` and `glass.glsl` there: keep them identical. Likewise `Tube.eye()` and the camera of `draw()`, `toTube()` and the refraction of `slab.frag.glsl`.
- The angle of the camera (`camYaw`, `camPitch`) is a personal choice (`KEEP`), like the zoom. The settings say where it is going, `tube.yaw` and `tube.pitch` where it is: `step()` brings it there, `CRT.view()` puts it there at once. `fit()` frames for the requested angle, and `aim()` reframes when it changes. `hold()` keeps a point of the tube under a point of the page.
- When nothing changes in the room or in the view, the scene is not redone. `keep()` keeps what does not move (one image, then the response to the sun alone, because the screen adds a little to it through `amb`), and `light()` only adds the glass and the light of the screen to it, with the lighter materials of `lit()`. A light that changes on every frame must therefore go through `picture()` and `lit()`, or be part of the `key` key, otherwise it stays frozen. Everything in `P` is already in it. `CRT.tube.solid.whole = true` redraws everything on every frame, to compare.
- `resetState()` before and after Three, then the tube binds its VAO again. Never assign `outputColorSpace`: the canvas would lose Display P3. Colours are given by `setRGB()`, already linear in P3; a hexadecimal colour would be converted.
- The reflection of the room and the grain of the frosted glass (`matte`) are in `slab.frag.glsl`, the haze of the frosting in `marks.glsl`.
- Three divides by pi what a surface sends back, the shaders of the tube do not: hence the `Math.PI` of the lights.
- The shadow map is only redone on `shadowMap.needsUpdate`, and the map of the room (`sky.frag.glsl`, read by the materials as ambient light and reflections) only if the light of the room changes.
- `surface()` grafts `matter.glsl` onto Three's standard material, after precise `#include` lines (it fails if a version of Three removes them): grain, wood, dust, occlusion, and the light of the screen, read in the `tP` pyramid. What the screen sends onto the desk is there in two parts, `scattered()` (diffuse light) and `mirrored()` (reflection stretched towards the eye, computed by rows of the picture); their level was tuned on a Cycles render, not by eye. `KIND` says which surface is compiled; its numbers are in `KINDS` and at the top of the file. `shadow.glsl` replaces `getShadow()` everywhere; on the desk, the wall and the objects, the shadow is softer there in the distance. It recognises the lamp by its negative `radius`.

**Settings.** `GROUPS` (`config/settings.ts`) is the only list: panel, default values and types derive from it. A preset only contains its differences from the default values; `KEEP` lists the personal choices it never changes. A layer (`LAYERS`, `config/presets.ts`) only sets one family, Tube, Signal, Condition or Room: choosing it puts the settings of its family (`OWNS`) back to their default values, then applies its own, and leaves the rest. A new scene is composed of four layers with `of()` rather than copying their values; layers are therefore declared before `PRESETS`. A new setting that depends on the tube, the signal, the condition or the room must be added to `OWNS`, otherwise no layer can touch it (the compiler refuses it). Every value coming from outside goes through `clean()` and `set()` (`ui/settings.ts`).

**Disk.** Everything is on C:. A: and B: are empty drives: `away()` recognises a name that targets another drive, and `Shell.elsewhere()` answers it. `Host.disk(n)` makes the hard disk scratch, `Host.disk(n, 'a')` a floppy drive. A disk saved when the system was on A: is taken over once (`fromA()`). `ROOM` is the displayed size; the real limit is that of the browser. `Disk.put()` and `move()` return `false` when the browser could not save; the file then stays in memory only and the caller must say so (`FULL`). `path()` normalises names (upper case, 20 characters): apply it to every name typed in.

## Tests

`test/smoke.ts` replays a scenario and compares each step with `test/golden.json` (screen text, hashes of the machine's colours and pixels). Each section runs in its own process and its own Chromium. In the page, randomness and the clock are frozen and the display loop is stopped: it is `T.run(seconds)` that advances the machine. The page exposes `window.CRT` for these tests and for the console.

- `live` is the only section that uses the real loop and the real clock. It can fail on a loaded machine: run it again alone with `--only=live`.
- The suite already launches up to three Chromium. To go faster, two `--only` groups in parallel at most, and `live` alone afterwards.
- `--write` replaces the whole reference. With `--only`, the file would then only contain those sections: then add `--golden=<another file>` and copy over the wanted steps.
- A step that changes without it being intended is a regression. After a `--write`, review `git diff test/golden.json`.
- Step names are shared between sections. A duplicate keeps the value of the last section in the order of `SECTIONS`; this is the case of `> SNAKE`, so running `programs` without `files` reports it wrongly.
- The harness installed in the page (`T`) is in `test/harness.ts`, which the gallery also uses. In the gallery, every series of frames goes through `frames()`, which waits for the graphics card: otherwise their cost falls on the next measurement.
- `--gl` adds the final picture of the tube to the pixel. It depends on the machine: to check a shader change, record a separate reference beforehand (`--write --gl --golden=<file>`), then compare afterwards.
- The `fixes` and `fixes-2` sections replay fixed defects: add a step there for each new fix.
- Check that an added step fails on the old code: `git archive HEAD | tar x -C <temporary folder>`, link `node_modules` into it, build, then run the new `test/smoke.ts` on that file.
- `requestAnimationFrame` never calls back in a frozen page: give `polling: 100` to `waitForFunction`. `T` does not exist in a page opened with `open(…, true)`, so neither `step()` nor `drive()`.
- An infinite loop in the page blocks the test forever: run it with `timeout 60` when touching `tick()` or BASIC.

## Commits

In English, conventional prefix (`fix:`, `refactor:`, `test:`…); earlier messages are in French. Directly on `main`, unless a pull request is asked for. The remote, `origin`, is the public GitHub repository `SharkEzz/crtsim`: what is pushed is visible to anyone.
