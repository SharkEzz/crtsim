import { app } from '#/os/app.ts';

export default app({
  kind: 'command',
  group: 'Work',
  help: 'A calendar for this month, or CAL 3 2027.',
  main(os, a) {
    const n = new Date(),
      am = a[0] !== undefined ? Number(a[0]) : NaN,
      ay = a[1] !== undefined ? Number(a[1]) : NaN,
      m = Number.isInteger(am) && am >= 1 && am <= 12 ? am - 1 : n.getMonth(),
      y = Number.isInteger(ay) && ay >= 1 && ay <= 9999 ? ay : n.getFullYear(),
      d = new Date(2000, 0, 1);
    d.setFullYear(y, m, 1);
    const k = (d.getDay() + 6) % 7,
      end = new Date(2000, 0, 1);
    end.setFullYear(y, m + 1, 0);
    const N = end.getDate();
    os.print(d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }).padStart(20), 15);
    os.print(' Mo Tu We Th Fr Sa Su', 7);
    os.put('   '.repeat(k), 7);
    for (let i = 1; i <= N; i++) {
      const today = i === n.getDate() && m === n.getMonth() && y === n.getFullYear();
      os.put(String(i).padStart(3), today ? 14 : (k + i - 1) % 7 > 4 ? 12 : 10);
      if ((k + i) % 7 === 0 || i === N) os.print();
    }
  },
});
