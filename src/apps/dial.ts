import { app } from '#/os/app.ts';
import { EXCHANGE, dial, pretty } from '#/os/line.ts';

export default app({
  kind: 'command',
  group: 'System',
  help:
    'Takes the line from the prompt, as MODEM does on the desktop; DIAL /H hangs up. On its own ' +
    'the machine only reaches the few sites that let any page read them. For the others, type ' +
    '"npm run modem" where this page was built: it gives a number of ten digits, and DIAL 234 567 ' +
    '8901 calls it and keeps it. DIAL /F forgets it.',
  async main(os, args) {
    const { c } = os,
      { cmos } = c,
      opt = args.find((a) => a.startsWith('/'))?.toUpperCase(),
      typed = args.join('').replace(/\D/g, ''),
      number = typed || cmos.phone || EXCHANGE;
    if (opt === '/H' || opt === '/F') {
      if (opt === '/F') {
        cmos.phone = '';
        c.keep();
      }
      if (c.online) c.h.relay();
      c.online = false;
      return os.print(opt === '/F' ? 'The number is forgotten.' : 'The line is free.', 7);
    }
    if (opt || (args.length && !typed)) return os.error('DIAL 234 567 8901, DIAL /H or DIAL /F');
    c.online = false;
    const why = await dial(
      os,
      number,
      number.length === 10
        ? c.h.modem(number, os.signal)
        : Promise.resolve(number === EXCHANGE ? '' : 'NO ANSWER'),
      { full: true },
    );
    if (why === 'NO ANSWER') os.print('Is "npm run modem" running on this computer?', 7);
    if (why === 'BUSY') os.print('The modem is there, but that is not its number.', 7);
    if (why) return;
    os.print('The line stays up until DIAL /H.', 7);
    if (number === EXCHANGE) return;
    if (cmos.phone !== number) os.print(`The machine keeps ${pretty(number)}.`, 7);
    cmos.phone = number;
    c.keep();
  },
});
