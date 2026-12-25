import type { Got } from '#/machine/types.ts';

/* ───────────────────────── The way out ─────────────────────────
   Through the modem of this computer (tools/modem.ts) when its number is known, straight
   otherwise: the browser then only lets through the sites that accept any page. */
const MODEM = 'http://127.0.0.1:1984/';
const through = (number: string, signal: AbortSignal, q = '') =>
  fetch(MODEM + q, {
    headers: { 'x-number': number },
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
/* '' when the modem of that number answers, or what a telephone would say */
export async function ring(number: string, signal: AbortSignal): Promise<string> {
  try {
    /* a browser may ask the person first, which takes a moment */
    const r = await through(number, AbortSignal.any([signal, AbortSignal.timeout(30_000)]));
    return r.ok ? '' : 'BUSY';
  } catch {
    return 'NO ANSWER';
  }
}
const got = async (r: Response, url: string): Promise<Got> => ({
  url,
  status: r.status,
  type: r.headers.get('content-type') ?? '',
  body: await r.arrayBuffer(),
});
export async function get(url: string, number: string, signal: AbortSignal): Promise<Got> {
  if (number) {
    let r: Response | null = null;
    try {
      r = await through(number, signal, '?' + new URLSearchParams({ url }));
    } catch (e) {
      /* it is not running: some sites can do without */
      if (signal.aborted) throw e;
    }
    const said = r?.headers.get('x-modem');
    if (said === 'BUSY') return { down: said };
    if (said) throw Error(said);
    if (r) return got(r, r.headers.get('x-url') ?? url);
  }
  try {
    const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
    return await got(r, r.url || url);
  } catch (e) {
    if (signal.aborted) throw e;
    return { down: navigator.onLine ? 'NO ANSWER' : 'NO CARRIER' };
  }
}
