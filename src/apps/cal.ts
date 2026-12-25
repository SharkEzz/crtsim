import { app } from '#/os/app.ts';

export default app({
  kind: 'command',
  group: 'Work',
  help: 'A calendar for this month, or CAL 3 2027.',
  main(os, a) {
    const n = new Date(),
      m = +a[0] >= 1 && +a[0] <= 12 ? +a[0] - 1 : n.getMonth(),
      y = +a[1] || n.getFullYear(),
      d = new Date(y, m, 1),
      k = (d.getDay() + 6) % 7,
      N = new Date(y, m + 1, 0).getDate();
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
