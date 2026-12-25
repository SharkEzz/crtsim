import { INK, PAPER } from '#/desktop/gfx.ts';
import { LINES } from '#/machine/computer.ts';
import { app } from '#/os/app.ts';
import { EXCHANGE, dial, pretty } from '#/os/line.ts';
import type { Stage } from '#/machine/types.ts';

const RED = [255, 60, 45] as const,
  DARK = [70, 20, 20] as const;
/* what the noise means */
const HEARD: Partial<Record<Stage, string>> = {
  dial: 'Dialling',
  ring: 'It is ringing',
  busy: 'Busy',
  greet: 'What can you do?',
  answer: 'Quiet, echo suppressors!',
  probe: 'Sounding the line',
  echo: 'Learning its own echo',
  exchange: 'Learning the exchange',
  speed: 'Full speed',
  slow: 'Matching carriers',
};
const clock = (s: number) =>
  [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');

export default app({
  kind: 'window',
  group: 'System',
  help: 'Holds the telephone line for WEB: leave its window open, closing it hangs up. It calls as soon as it opens. Type the number that "npm run modem" gives to reach the whole Web; without it, only a few sites answer. DIAL does the same from the prompt.',
  size: [33, 15],
  icon: '................|................|..............s.|..............s.|..............s.|.ssssssssssssss.|.s############s.|.s#r#r#g#y###s.|.s############s.|.ssssssssssssss.|..ss........ss..|................',
  async main(os) {
    const w = os.win,
      { c } = os,
      { cmos } = c;
    let number = cmos.phone,
      calling = false,
      stage: Stage = 'dial',
      log: string[] = [],
      /* the modem of this computer has answered: every site is in reach */
      whole = c.online && !!cmos.phone,
      had = c.bytes,
      lit = 0;
    os.modem = (s) => {
      log = [...log, s].slice(-5);
    };
    /* a digit after a whole number starts another one */
    const edit = (k: string) => {
      if (/^\d$/.test(k)) number = (number.length < 10 ? number : '') + k;
      else if (k === 'Backspace') number = number.slice(0, -1);
    };
    const how = {
        full: true,
        key: edit,
        on: (s: Stage) => {
          stage = s;
        },
      },
      hang = () => {
        if (c.online) c.h.relay();
        c.online = false;
      },
      call = async () => {
        calling = true;
        whole = false;
        /* what was typed before is not a key that cuts the call short */
        os.keys();
        try {
          if (number.length === 10) {
            const why = await dial(os, number, c.h.modem(number, os.signal), how);
            whole = !why;
            if (!why) {
              cmos.phone = number;
              c.keep();
              return;
            }
            os.modem(why === 'BUSY' ? 'Not the right number.' : 'Is "npm run modem" on?');
          } else if (number) os.modem('Ten digits, please.');
          /* the exchange always answers: a few sites are better than none */
          await dial(os, EXCHANGE, Promise.resolve(''), how);
        } catch (e) {
          if (os.task.state !== 'on') return;
          os.modem((e as Error).message);
        } finally {
          calling = false;
        }
      };
    /* the window is the line: they go together, however it is closed */
    os.task.after.push(hang);
    if (c.online) os.modem('CONNECT ' + cmos.line);
    else void call();

    while (await os.frame()) {
      if (!calling)
        for (const k of os.keys()) {
          if (k === 'Enter') {
            hang();
            void call();
            break;
          }
          edit(k);
        }
      if (c.bytes !== had) {
        had = c.bytes;
        lit = 1;
      }
      lit -= os.dt;
      w.clear([205, 205, 200]);

      /* the box, and its lights: ready, off the hook, carrier, data, high speed */
      w.rect(8, 6, w.w - 16, 25, 0);
      w.box(8, 6, w.w - 16, 25, 8);
      w.text(16, 10, 'ORISON 56', 7);
      const on: [string, boolean][] = [
        ['MR', true],
        ['OH', calling || c.online],
        ['CD', c.online],
        ['RD', (lit > 0 || (calling && !/dial|ring|busy/.test(stage))) && os.time % 0.16 < 0.1],
        ['HS', c.online && cmos.line > 9600],
      ];
      on.forEach(([s, v], i) => {
        const x = 112 + i * 27;
        w.rect(x + 3, 11, 10, 3, v ? RED : DARK);
        w.text(x, 18, s, 8);
      });

      /* what it says */
      w.rect(8, 35, w.w - 16, 42, 0);
      log.forEach((s, i) => w.text(12, 36 + i * 8, s.slice(0, 30), 10));

      w.text(8, 82, 'Number', INK);
      w.rect(64, 80, 108, 12, PAPER);
      w.box(64, 80, 108, 12, INK);
      w.text(68, 82, number ? pretty(number) : pretty(EXCHANGE), number ? INK : 8);
      if (!calling && os.front && os.time % 0.6 < 0.35)
        w.rect(68 + (number ? pretty(number).length * 8 : 0), 89, 8, 2, INK);
      if (
        w.button(180, 80, cmos.line > 9600 ? '56K' : cmos.line + ' baud', false, 76) &&
        !calling
      ) {
        hang();
        cmos.line = LINES[(LINES.indexOf(cmos.line) + 1) % LINES.length];
        c.keep();
        os.modem('Speed: ' + cmos.line);
      }
      w.text(
        8,
        97,
        c.online
          ? `${clock((Date.now() - c.since) / 1000)}  ${Math.round(c.bytes / 1000)} KB  ${whole ? 'whole Web' : 'a few sites'}`
          : calling
            ? (HEARD[stage] ?? '')
            : 'The line is free',
        INK,
      );
      if (w.button(8, 109, calling || c.online ? 'Hang up' : 'Call', false, 72)) {
        if (calling) os.push('Escape');
        else if (c.online) {
          hang();
          os.modem('NO CARRIER');
        } else void call();
      }
      if (c.online && w.button(88, 109, 'Web', false, 48)) os.desk.start('web');
      if (calling) w.text(88, 111, 'Any key: quicker', 8);
    }
  },
});
