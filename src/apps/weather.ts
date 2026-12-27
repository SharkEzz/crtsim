import { app } from '#/os/app.ts';
import { plain } from '#/os/plain.ts';

/* what open-meteo.com answers, for what is asked below */
interface Place {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}
interface Forecast {
  current: {
    time: string;
    temperature_2m: number;
    weather_code: number;
    wind_speed_10m: number;
    relative_humidity_2m: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
  };
}
/* the codes of the World Meteorological Organization: up to this one, words, sky and ink */
type Sky = 'sun' | 'part' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';
const CODES: [to: number, words: string, sky: Sky][] = [
  [0, 'Clear', 'sun'],
  [1, 'Mostly clear', 'sun'],
  [2, 'Partly cloudy', 'part'],
  [3, 'Overcast', 'cloud'],
  [48, 'Fog', 'fog'],
  [55, 'Drizzle', 'rain'],
  [57, 'Freezing drizzle', 'rain'],
  [61, 'Light rain', 'rain'],
  [63, 'Rain', 'rain'],
  [65, 'Heavy rain', 'rain'],
  [67, 'Freezing rain', 'rain'],
  [71, 'Light snow', 'snow'],
  [73, 'Snow', 'snow'],
  [77, 'Heavy snow', 'snow'],
  [81, 'Showers', 'rain'],
  [82, 'Violent showers', 'rain'],
  [86, 'Snow showers', 'snow'],
  [99, 'Thunderstorm', 'storm'],
];
const INK: Record<Sky, number> = {
  sun: 14,
  part: 14,
  cloud: 7,
  fog: 8,
  rain: 9,
  snow: 15,
  storm: 13,
};
/* five rows of twelve; the ink of each is that of the sky, clouds stay grey */
const ART: Record<Sky, string[]> = {
  sun: ['   \\  |  /', '    .---.', ' -- (   ) --', "    `---'", '   /  |  \\'],
  part: ['   \\  /', '  _ .--.', '    \\_(  ).', '    (___(__)', ''],
  cloud: ['', '     .--.', '  .-(    ).', ' (___.__)__)', ''],
  fog: ['', ' _ - _ - _ -', '  _ - _ - _', ' _ - _ - _ -', ''],
  rain: ['     .--.', '  .-(    ).', ' (___.__)__)', "   ' ' ' '", "  ' ' ' '"],
  snow: ['     .--.', '  .-(    ).', ' (___.__)__)', '   *  *  *', '  *  *  *'],
  storm: ['     .--.', '  .-(    ).', ' (___.__)__)', '   /_  /_', '    /   /'],
};
const sky = (code: number) => CODES.find(([to]) => code <= to) ?? CODES[3];

export default app({
  kind: 'command',
  group: 'Work',
  help: 'The weather over a town, and the days to come: WEATHER PARIS. It comes by telephone, from open-meteo.com. Without a town, it takes the one of SET TOWN=PARIS.',
  async main(os, args) {
    const town = args.join(' ') || os.c.sh.env.TOWN || (await os.ask('Which town? ')).trim();
    if (!town) return;
    const read = async <T>(page: string, q: Record<string, string>) => {
        const r = await os.fetch(`https://${page}?${new URLSearchParams(q)}`);
        if (!r.ok) throw Error(`the weather office answers ${r.status}`);
        try {
          return r.json() as T;
        } catch {
          throw Error('unreadable weather reply');
        }
      },
      found = await read<{ results?: Place[] }>('geocoding-api.open-meteo.com/v1/search', {
        name: town,
        count: '1',
      }),
      at = found.results?.[0];
    if (!at) return os.error(`No town called ${town}.`);
    const { current: now, daily } = await read<Partial<Forecast>>(
      'api.open-meteo.com/v1/forecast',
      {
        latitude: String(at.latitude),
        longitude: String(at.longitude),
        current: 'temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum',
        timezone: 'auto',
        forecast_days: '5',
      },
    );
    if (!now || !daily?.time?.length) throw Error('incomplete weather reply');
    const [, words, kind] = sky(now.weather_code ?? 0),
      about = [
        plain(at.name + (at.country ? ', ' + at.country : '')),
        words,
        Number.isFinite(now.temperature_2m) ? `${Math.round(now.temperature_2m)}\xb0C` : '--',
        Number.isFinite(now.wind_speed_10m)
          ? `Wind ${Math.round(now.wind_speed_10m)} km/h`
          : 'Wind --',
        Number.isFinite(now.relative_humidity_2m)
          ? `Humidity ${now.relative_humidity_2m}%`
          : 'Humidity --',
      ];
    os.print();
    ART[kind].forEach((r, i) => {
      const cloud = ['rain', 'snow', 'storm'].includes(kind) && i < 3;
      os.put(r.padEnd(16), cloud ? 7 : INK[kind]);
      os.print(about[i], i ? 7 : 15);
    });
    os.print();
    daily.time.forEach((d, i) => {
      const [, w, k] = sky(daily.weather_code[i]),
        /* noon, so that no time zone makes it the day before */
        day = new Date(d + 'T12:00').toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
        }),
        deg = (n: number) => String(Math.round(n)).padStart(3) + '\xb0',
        rain = daily.precipitation_sum[i];
      os.put(' ' + day.padEnd(8), 7);
      os.put(deg(daily.temperature_2m_min[i]), 11);
      os.put(deg(daily.temperature_2m_max[i]) + '  ', 12);
      os.put(w.slice(0, 16).padEnd(17), INK[k]);
      os.print(rain >= 0.1 ? `${rain.toFixed(1)} mm` : '', 9);
    });
  },
});
