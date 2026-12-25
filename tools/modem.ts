/* npm run modem : le modem de l'ORISON-16.
   Une page n'a le droit de lire que les sites qui le veulent bien. Ce programme va chercher les
   autres pour elle, et rien de plus : il ne garde rien et ne transforme rien. Il n'écoute que cet
   ordinateur, ne répond qu'à qui connaît son numéro, et ne va pas sur le réseau local.
   npm run modem -- --new change de numéro. */
import { randomInt, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as http } from 'node:http';
import type { IncomingMessage, RequestOptions, ServerResponse } from 'node:http';
import { request as https } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const PORT = 1984,
  /* octets d'une réponse, une fois décompressée, et temps pour l'obtenir */
  MAX = 8_000_000,
  WAIT = 20_000,
  HOPS = 6,
  FILE = resolve(import.meta.dirname, '../.modem');

/* ── le numéro : dix chiffres, gardés d'une fois sur l'autre ── */
function numero(): string {
  if (!process.argv.includes('--new'))
    try {
      const n = readFileSync(FILE, 'utf8').trim();
      if (/^\d{10}$/.test(n)) return n;
    } catch {}
  const n = [randomInt(2, 10), ...Array.from({ length: 9 }, () => randomInt(10))].join('');
  writeFileSync(FILE, n + '\n', { mode: 0o600 });
  return n;
}
const number = numero(),
  good = (n: unknown) =>
    typeof n === 'string' &&
    /^\d{10}$/.test(n) &&
    timingSafeEqual(Buffer.from(n), Buffer.from(number));

/* ── où il ne va pas : cet ordinateur, le réseau local, les adresses réservées ── */
const closed = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  closed.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 96],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const)
  closed.addSubnet(net, bits, 'ipv6');
const barred = (ip: string) => closed.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const LOCAL = 'That address is on the local network';
/* L'adresse vérifiée est celle à laquelle on se connecte : un nom ne peut pas en changer entre
   les deux. */
const safe: RequestOptions['lookup'] = (host, options, done) =>
  lookup(host, { ...options, all: true }, (e, L) => {
    if (!e && L.some((a) => barred(a.address))) e = Error(LOCAL);
    if (e) done(e, '');
    else if (options.all) done(null, L);
    else done(null, L[0].address, L[0].family);
  });

/* ── aller chercher ── */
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
    const pack = r.headers['content-encoding'],
      unpack =
        pack === 'gzip' || pack === 'x-gzip'
          ? createGunzip()
          : pack === 'br'
            ? createBrotliDecompress()
            : pack === 'deflate'
              ? createInflate()
              : null,
      L: Buffer[] = [];
    let n = 0;
    if (unpack) r.on('error', (e) => unpack.destroy(e));
    for await (const b of (unpack ? r.pipe(unpack) : r) as Readable & AsyncIterable<Buffer>) {
      n += b.length;
      if (n > MAX) {
        r.destroy();
        throw Error('Too long for this line');
      }
      L.push(b);
    }
    return { url: u.href, status, type: r.headers['content-type'] ?? '', body: Buffer.concat(L) };
  }
  throw Error('That address goes round in circles');
}
/* ce que la page dira d'une demande qui a échoué, en anglais comme le reste de la machine */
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

/* ── répondre à la page ── */
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`],
  CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'x-number',
    'access-control-allow-private-network': 'true',
    'access-control-expose-headers': 'x-url, x-modem',
    'access-control-max-age': '600',
    'cache-control': 'no-store',
    /* rien de ce qui passe ici ne doit s'ouvrir comme une page de cet ordinateur */
    'content-security-policy': "sandbox; default-src 'none'",
    'x-content-type-options': 'nosniff',
  };
/* les mauvais numéros font la queue, une seconde chacun : dix chiffres ne se devinent pas */
let queue: Promise<unknown> = Promise.resolve(),
  waiting = 0;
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
  const url = new URL(q.url ?? '/', 'http://modem').searchParams.get('url');
  /* sans adresse, c'est DIAL qui demande s'il y a quelqu'un */
  if (!url) return end(204);
  const gone = new AbortController(),
    late = AbortSignal.timeout(WAIT);
  r.on('close', () => gone.abort());
  let host = '?';
  try {
    host = new URL(url).host;
    const g = await get(url, AbortSignal.any([gone.signal, late]));
    console.log(`${time()}  ${host}  ${g.status}  ${Math.ceil(g.body.length / 1000)} Ko`);
    /* les réponses sans corps n'ont pas le droit d'en avoir un, même vide */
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
  }
}
const time = () => new Date().toLocaleTimeString('fr-FR');
createServer((q, r) => {
  answer(q, r).catch((e: unknown) => {
    console.error(e);
    r.destroy();
  });
})
  .on('error', (e: NodeJS.ErrnoException) => {
    console.error(
      e.code === 'EADDRINUSE'
        ? `Le port ${PORT} est déjà pris, sans doute par un autre npm run modem.`
        : e.message,
    );
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => {
    const n = number.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3');
    console.log(`Le modem attend. Sur l'ORISON-16, une seule fois :\n\n    DIAL ${n}\n`);
    console.log('Il ne répond qu’à cet ordinateur. Ctrl+C l’arrête.\n');
  });
