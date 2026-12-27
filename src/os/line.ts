import { lasts, talk } from '#/audio/modem.ts';
import type { Got, Stage } from '#/machine/types.ts';
import type { Os } from './os.ts';

/* ───────────────────────── The telephone line ─────────────────────────
   One line for the whole machine. The Modem window holds it for as long as it is open, or DIAL
   from the prompt; a command that finds nobody there makes its own call. */
/* what the machine calls when it does not know the modem of this computer */
export const EXCHANGE = '5551984';
export const pretty = (n: string) =>
  n.length === 10 ? n.replace(/(...)(...)(....)/, '$1 $2 $3') : n.replace(/(...)(....)/, '$1-$2');

/* why nothing came; said is what the modem would say */
export const cut = (said: string) =>
  Object.assign(
    Error(
      said +
        (said === 'NO CARRIER'
          ? '. Open MODEM and leave it open, or type DIAL.'
          : '. HELP DIAL tells how to reach the whole Web.'),
    ),
    { said },
  );
/* An answer from outside. */
export class Reply {
  /* where it was in the end, and the status: 200 when all is well */
  url: string;
  status: number;
  ok: boolean;
  /* such as text/html, without the rest */
  type: string;
  body: ArrayBuffer;
  charset: string;
  constructor(g: Extract<Got, { body: ArrayBuffer }>) {
    this.url = g.url;
    this.status = g.status;
    this.ok = g.status >= 200 && g.status < 300;
    this.type = g.type.split(';')[0].trim().toLowerCase();
    this.body = g.body;
    this.charset = /charset="?([\w-]+)/i.exec(g.type)?.[1] ?? '';
  }
  text(): string {
    /* a page may say it inside instead */
    const head = new TextDecoder('latin1').decode(this.body.slice(0, 2048)),
      name = this.charset || (/<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8');
    try {
      return new TextDecoder(name).decode(this.body);
    } catch {
      return new TextDecoder().decode(this.body);
    }
  }
  json(): unknown {
    return JSON.parse(this.text());
  }
}
export interface Call {
  /* the whole conversation of the two modems, rather than a summary */
  full?: boolean;
  /* told of the keys typed meanwhile */
  key?(k: string): void;
}
/* Dials. why gives '' once the other end has picked up, or what stands in the way; the ringing
   lasts until then. A key cuts the noise short, Esc hangs up. Gives what stood in the way. */
export async function dial(
  os: Os,
  number: string,
  why: Promise<string>,
  { full = false, key }: Call = {},
): Promise<string> {
  const { c } = os,
    bps = c.cmos.line,
    hush = () => c.h.phone(null);
  let said: string | null = null,
    quick = false;
  void why.then(
    (s) => (said = s),
    () => (said = 'NO CARRIER'),
  );
  os.task.defer(hush);
  const stage = async (s: Stage) => {
    if (quick) return;
    c.call = s;
    c.h.phone({ stage: s, digits: number, bps });
    /* a sound lasts as long whatever the speed of the machine */
    const k = await os.pause(lasts(s, number, bps) * 1000 * c.pace);
    if (!k) return;
    key?.(k);
    quick = true;
    hush();
    if (k === 'Escape') throw Error('The call was cancelled');
  };
  try {
    c.h.relay();
    os.modem('ATDT ' + pretty(number));
    await stage('dial');
    await stage('ring');
    while (said === null)
      if (quick) {
        const k = await os.pause(100);
        if (k === 'Escape') throw Error('The call was cancelled');
        if (k) key?.(k);
      } else await stage('ring');
    if (said === '') for (const s of talk(bps, full)) await stage(s);
    else if (said === 'BUSY') await stage('busy');
  } finally {
    c.call = null;
    hush();
    const i = os.task.after.indexOf(hush);
    if (i >= 0) os.task.after.splice(i, 1);
  }
  c.h.relay();
  c.online = said === '';
  c.since = Date.now();
  c.bytes = 0;
  os.modem(said || 'CONNECT ' + bps);
  return said;
}
