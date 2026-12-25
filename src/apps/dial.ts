import { app } from '#/os/app.ts';
import { dial, pretty } from '#/os/line.ts';

export default app({
  kind: 'command',
  group: 'System',
  help:
    'The modem. Without it the machine only reaches the few sites that let any page read them. ' +
    'For the others, type "npm run modem" where this page was built: it gives a number of ten ' +
    'digits, and DIAL 234 567 8901 calls it and keeps it. DIAL calls again, DIAL /H hangs up, ' +
    'DIAL /F forgets the number. SETUP has the speed.',
  async main(os, args) {
    const { c } = os,
      { cmos } = c,
      opt = args.find((a) => a.startsWith('/'))?.toUpperCase(),
      typed = args.join('').replace(/\D/g, ''),
      number = typed || cmos.phone;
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
    if (!number) return os.print('No number yet. HELP DIAL tells where to find one.', 7);
    c.online = false;
    const why = await dial(
      os,
      number,
      number.length === 10 ? c.h.modem(number, os.signal) : Promise.resolve('NO ANSWER'),
    );
    if (why === 'NO ANSWER') os.print('Is "npm run modem" running on this computer?', 7);
    if (why === 'BUSY') os.print('The modem is there, but that is not its number.', 7);
    if (why) return;
    if (cmos.phone !== number) os.print(`The machine keeps ${pretty(number)}.`, 7);
    cmos.phone = number;
    c.keep();
  },
});
