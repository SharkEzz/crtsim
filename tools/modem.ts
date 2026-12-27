/* npm run modem: the ORISON-16's modem.
   A page may only read the sites that are willing to be read. This program fetches the others
   for it, and nothing more: it keeps nothing and changes nothing. It only listens to this
   computer, only answers whoever knows its number, and does not go to the local network.
   npm run modem -- --new changes the number. */
import { randomInt, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as http } from 'node:http';
import type { IncomingMessage, RequestOptions, ServerResponse } from 'node:http';
import { request as https } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const PORT = 1984,
  /* bytes of an answer, once decompressed, and time to get it */
  MAX = 8_000_000,
  WAIT = 20_000,
  HOPS = 6,
  FILE = resolve(import.meta.dirname, '../.modem');

/* ── the number: ten digits, kept from one run to the next ── */
function loadNumber(): string {
  if (!process.argv.includes('--new'))
    try {
      const n = readFileSync(FILE, 'utf8').trim();
      if (/^\d{10}$/.test(n)) return n;
    } catch {}
  const n = [randomInt(2, 10), ...Array.from({ length: 9 }, () => randomInt(10))].join('');
  writeFileSync(FILE, n + '\n', { mode: 0o600 });
  chmodSync(FILE, 0o600);
  return n;
}
const number = loadNumber(),
  good = (n: unknown) =>
    typeof n === 'string' &&
    /^\d{10}$/.test(n) &&
    timingSafeEqual(Buffer.from(n), Buffer.from(number));

/* ── where it does not go: this computer, the local network, reserved addresses ── */
const closed = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  closed.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 96],
  ['::ffff:0:0:0', 96],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const)
  closed.addSubnet(net, bits, 'ipv6');
const barred = (ip: string) => closed.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const LOCAL = 'That address is on the local network';
/* The address that is checked is the one connected to: a name cannot switch to another in
   between. */
const safe: RequestOptions['lookup'] = (host, options, done) =>
  lookup(host, { ...options, all: true }, (e, L) => {
    if (!e && (!L.length || L.some((a) => barred(a.address)))) e = Error(LOCAL);
    if (e) done(e, '');
    else if (options.all) done(null, L);
    else done(null, L[0].address, L[0].family);
  });

/* ── fetching ── */
interface Got {
  url: string;
  status: number;
  type: string;
  body: Buffer;
}
function open(u: URL, signal: AbortSignal): Promise<IncomingMessage> {
  if (u.protocol !== 'http:' && u.protocol !== 'https:')
    throw Error('Only http and https go through');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && barred(host)) throw Error(LOCAL);
  return new Promise((ok, no) =>
    (u.protocol === 'https:' ? https : http)(u, {
      lookup: safe,
      signal,
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; ORISON-16)',
        accept: '*/*',
        'accept-language': 'en, fr;q=0.8',
        'accept-encoding': 'gzip, br, deflate',
      },
    })
      .on('response', ok)
      .on('error', no)
      .end(),
  );
}
async function get(from: string, signal: AbortSignal): Promise<Got> {
  let u = new URL(from);
  for (let hop = 0; hop < HOPS; hop++) {
    const r = await open(u, signal),
      status = r.statusCode ?? 0,
      to = r.headers.location;
    if (status >= 300 && status < 400 && to) {
      r.destroy();
      u = new URL(to, u);
      continue;
    }
    const pack = r.headers['content-encoding']?.trim().toLowerCase(),
      unpack =
        pack === 'gzip' || pack === 'x-gzip'
          ? createGunzip({ maxOutputLength: MAX + 1 })
          : pack === 'br'
            ? createBrotliDecompress({ maxOutputLength: MAX + 1 })
            : pack === 'deflate'
              ? createInflate({ maxOutputLength: MAX + 1 })
              : null,
      L: Buffer[] = [];
    let n = 0,
      ok = false;
    if (unpack) r.on('error', (e) => unpack.destroy(e));
    try {
      for await (const b of (unpack ? r.pipe(unpack) : r) as Readable & AsyncIterable<Buffer>) {
        n += b.length;
        if (n > MAX) throw Error('Too long for this line');
        L.push(b);
      }
      ok = true;
    } finally {
      if (!ok) {
        r.destroy();
        unpack?.destroy();
      }
    }
    return { url: u.href, status, type: r.headers['content-type'] ?? '', body: Buffer.concat(L) };
  }
  throw Error('That address goes round in circles');
}
/* what the page will say about a request that failed */
function why(e: unknown): string {
  const { code, name, message } = (e ?? {}) as { code?: string; name?: string; message?: string };
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'No such host, or no network';
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'The host refused the call';
  if (name === 'TimeoutError' || name === 'AbortError' || code === 'ABORT_ERR')
    return 'The host does not answer';
  if (code === 'ERR_INVALID_URL') return 'That is not an address';
  if (code?.includes('CERT') || code?.includes('SSL') || /certificate/.test(message ?? ''))
    return 'The certificate of that host is not valid';
  return code ? `The call failed (${code})` : (message ?? 'The call failed');
}

/* ── answering the page ── */
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`],
  CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'x-number',
    'access-control-allow-private-network': 'true',
    'access-control-expose-headers': 'x-url, x-modem',
    'access-control-max-age': '600',
    'cache-control': 'no-store',
    /* nothing that goes through here may open as a page of this computer */
    'content-security-policy': "sandbox; default-src 'none'",
    'x-content-type-options': 'nosniff',
  };
/* wrong numbers wait in line, one second each: ten digits are not to be guessed */
let queue: Promise<unknown> = Promise.resolve(),
  waiting = 0,
  active = 0;
async function answer(q: IncomingMessage, r: ServerResponse): Promise<void> {
  const end = (status: number, more: Record<string, string> = {}, body?: Buffer) =>
    void r.writeHead(status, { ...CORS, ...more }).end(body);
  if (!HOSTS.includes(q.headers.host ?? '')) return end(421);
  if (q.method === 'OPTIONS') return end(204);
  if (q.method !== 'GET') return end(405);
  if (!good(q.headers['x-number'])) {
    if (waiting >= 8) return end(429, { 'x-modem': 'BUSY' });
    waiting++;
    await (queue = queue.then(() => sleep(1000)));
    waiting--;
    return end(403, { 'x-modem': 'BUSY' });
  }
  let url: string | null;
  try {
    url = new URL(q.url ?? '/', 'http://modem').searchParams.get('url');
  } catch {
    return end(400);
  }
  /* without an address, it is DIAL asking whether anyone is there */
  if (!url) return end(204);
  if (active >= 16) return end(503, { 'x-modem': 'BUSY' });
  const gone = new AbortController(),
    late = AbortSignal.timeout(WAIT);
  r.on('close', () => gone.abort());
  let host = '?';
  active++;
  try {
    host = new URL(url).host;
    const g = await get(url, AbortSignal.any([gone.signal, late]));
    console.log(`${time()}  ${host}  ${g.status}  ${Math.ceil(g.body.length / 1000)} KB`);
    /* bodyless answers are not allowed one, not even an empty one */
    end(
      g.status >= 200 && g.status < 600 ? g.status : 502,
      {
        'content-type': g.type || 'application/octet-stream',
        'x-url': g.url,
      },
      [204, 205, 304].includes(g.status) ? undefined : g.body,
    );
  } catch (e) {
    if (gone.signal.aborted) return;
    const s = why(late.aborted ? late.reason : e).replace(/[^\x20-\x7e]/g, '?');
    console.log(`${time()}  ${host}  ${s}`);
    end(502, { 'x-modem': s });
  } finally {
    active--;
  }
}
const time = () => new Date().toLocaleTimeString('en-GB');
createServer((q, r) => {
  answer(q, r).catch((e: unknown) => {
    console.error(e);
    r.destroy();
  });
})
  .on('error', (e: NodeJS.ErrnoException) => {
    console.error(
      e.code === 'EADDRINUSE'
        ? `Port ${PORT} is already taken, probably by another npm run modem.`
        : e.message,
    );
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => {
    const n = number.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
    console.log(`The modem is waiting. On the ORISON-16, just once:\n\n    DIAL ${n}\n`);
    console.log('It only answers this computer. Ctrl+C stops it.\n');
  });
