import { lasts } from '#/audio/modem.ts';
import type { Got, Stage } from '#/machine/types.ts';
import type { Os } from './os.ts';

/* ───────────────────────── The telephone line ─────────────────────────
   One call for the whole machine: the first application that wants something from outside makes
   it, and the line stays up until DIAL /H or a restart. */
/* what the machine calls when it does not know the modem of this computer */
export const EXCHANGE = '5551984';
export const pretty = (n: string) =>
  n.length === 10 ? n.replace(/(...)(...)(....)/, '$1 $2 $3') : n.replace(/(...)(....)/, '$1-$2');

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
/* Dials. why gives '' once the other end has picked up, or what stands in the way; the ringing
   lasts until then. A key cuts the noise short, Esc hangs up. Gives what stood in the way. */
export async function dial(os: Os, number: string, why: Promise<string>): Promise<string> {
  const { c } = os,
    bps = c.cmos.line,
    hush = () => c.h.phone(null);
  let said: string | null = null,
    quick = false;
  void why.then((s) => (said = s));
  os.task.after.push(hush);
  const stage = async (s: Stage) => {
    if (quick) return;
    c.h.phone({ stage: s, digits: number, bps });
    const k = await os.pause(lasts(s, number, bps) * 1000);
    if (!k) return;
    quick = true;
    hush();
    if (k === 'Escape') throw Error('The call was cancelled');
  };
  c.h.relay();
  os.modem('ATDT ' + pretty(number));
  await stage('dial');
  await stage('ring');
  while (said === null)
    if (quick) await os.pause(100);
    else await stage('ring');
  if (said === '') await stage('train');
  else if (said === 'BUSY') await stage('busy');
  hush();
  c.h.relay();
  c.online = said === '';
  os.modem(said || 'CONNECT ' + bps);
  return said;
}
