import type { Got } from '#/machine/types.ts';

/* ───────────────────────── The way out ─────────────────────────
   Through the modem of this computer (tools/modem.ts) when its number is known, straight
   otherwise: the browser then only lets through the sites that accept any page. */
const MODEM = 'http://127.0.0.1:1984/',
  MAX_BODY = 8_000_000,
  WAIT = 20_000;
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
async function readBounded(r: Response): Promise<ArrayBuffer> {
  const len = Number(r.headers.get('content-length'));
  if (Number.isFinite(len) && len > MAX_BODY) {
    await r.body?.cancel().catch(() => {});
    throw Error('Too long for this line');
  }
  if (!r.body) return r.arrayBuffer();
  const rd = r.body.getReader(),
    parts: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      n += value.byteLength;
      if (n > MAX_BODY) throw Error('Too long for this line');
      parts.push(value);
    }
  } finally {
    await rd.cancel().catch(() => {});
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out.buffer;
}
const got = async (r: Response, url: string): Promise<Got> => ({
  url,
  status: r.status,
  type: r.headers.get('content-type') ?? '',
  body: await readBounded(r),
});
export async function get(url: string, number: string, signal: AbortSignal): Promise<Got> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw Error('That is not an address');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:')
    throw Error('Only http and https go through');
  if (number) {
    let r: Response | null = null;
    try {
      r = await through(number, signal, '?' + new URLSearchParams({ url: u.href }));
    } catch (e) {
      /* it is not running: some sites can do without */
      if (signal.aborted) throw e;
    }
    const said = r?.headers.get('x-modem');
    if (said === 'BUSY') return { down: said };
    if (said) throw Error(said);
    if (r) return got(r, r.headers.get('x-url') ?? u.href);
  }
  const late = AbortSignal.timeout(WAIT);
  try {
    const r = await fetch(u.href, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, late]),
    });
    return await got(r, r.url || u.href);
  } catch (e) {
    if (signal.aborted) throw e;
    if (late.aborted) throw Error('The host does not answer');
    if (e instanceof Error && e.message === 'Too long for this line') throw e;
    return { down: navigator.onLine ? 'NO ANSWER' : 'NO CARRIER' };
  }
}
