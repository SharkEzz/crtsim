import type { Message } from '#/machine/types.ts';
import { state, store } from './state.ts';

/* what claude.ai puts in its pages; absent from a saved copy */
interface Sample {
  (
    messages: Message[],
    options: { onText: (e: { text: string }) => void; signal: AbortSignal; cache: boolean },
  ): Promise<{ text: string }>;
}
interface Downloads {
  save(file: { filename: string; data: string }): Promise<void>;
}
declare global {
  interface Window {
    claude?: {
      use?: {
        (name: 'sample'): Promise<Sample | null>;
        (name: 'downloads'): Promise<Downloads | null>;
      };
    };
  }
}
/* one event of an OpenAI-style stream */
interface Chunk {
  error?: { message?: string };
  choices?: { delta?: { content?: string } }[];
}
const REFUSALS: Record<string, string | undefined> = {
  not_granted: 'Permission was not given.',
  rate_limited: 'Too many requests. Try again in a while.',
};

/* CHAT talks to Claude on claude.ai, to a local server elsewhere */
const MAX_LINE = 65_536,
  MAX_TEXT = 262_144;
let url: string | undefined, local: boolean | undefined;
function validUrl(raw: string): string {
  const s = raw.trim().replace(/\/+$/, '').replace(/\/v1$/, ''),
    withProto = /^https?:\/\//i.test(s) ? s : 'http://' + s;
  try {
    const u = new URL(withProto);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href.replace(/\/+$/, '');
  } catch {}
  return 'http://localhost:8080';
}
export function llm(u?: string): string {
  if (u) {
    url = validUrl(u);
    store.set('crt.llm', url);
    local = true;
  } else local = !window.claude?.use;
  if (url === undefined) {
    const saved = store.get<unknown>('crt.llm', 'http://localhost:8080');
    url = typeof saved === 'string' ? validUrl(saved) : 'http://localhost:8080';
  }
  return local ? url : 'Claude';
}
export async function ask(
  m: Message[],
  on: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  if (local === undefined || url === undefined) llm();
  const sys = `You are the resident program of the ORISON-16, a 1984 personal computer. Answer in the user's language, in plain text with no Markdown, tables or emoji, in under 120 words unless asked for more. The screen is ${state.comp.c} columns wide.`;
  if (!local) {
    const s = await window.claude?.use?.('sample');
    if (!s) throw Error('Claude is not available in this view.');
    try {
      const r = await s(
        [{ role: 'user', content: sys }, { role: 'assistant', content: 'Ready.' }, ...m],
        { onText: ({ text }) => on(text), signal, cache: false },
      );
      return r.text;
    } catch (x) {
      const e = x as Error & { code?: string };
      throw Error(REFUSALS[e.code ?? ''] || e.message || 'The line dropped.', { cause: x });
    }
  }
  let r: Response;
  try {
    r = await fetch(url + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
      body: JSON.stringify({
        model: 'default',
        stream: true,
        messages: [{ role: 'system', content: sys }, ...m],
      }),
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw Error(
      window.claude
        ? 'This page may not reach other servers on claude.ai. Save the page and open the file to use ' +
            url +
            '.'
        : 'No answer from ' + url + '. Is the server running?',
    );
  }
  if (!r.ok) throw Error(`The server answered ${r.status}.`);
  if (!r.body) throw Error('Empty response from server.');
  const rd = r.body.getReader(),
    dec = new TextDecoder();
  let b = '',
    t = '';
  const handle = (line: string): boolean => {
    const l = line.trim();
    if (!l.startsWith('data:')) return false;
    const j = l.slice(5).trim();
    if (j === '[DONE]') return true;
    let o: Chunk;
    try {
      o = JSON.parse(j);
    } catch {
      return false;
    }
    if (o.error) throw Error(o.error.message || 'Server error');
    const d = o.choices?.[0]?.delta?.content;
    if (d) {
      t = (t + d).slice(0, MAX_TEXT);
      on(t);
    }
    return t.length >= MAX_TEXT;
  };
  try {
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      b += dec.decode(value, { stream: true });
      let i: number;
      while ((i = b.indexOf('\n')) >= 0) {
        if (i > MAX_LINE) throw Error('Server stream too long.');
        const line = b.slice(0, i);
        b = b.slice(i + 1);
        if (handle(line)) return t;
      }
      if (b.length > MAX_LINE) throw Error('Server stream too long.');
    }
    b += dec.decode();
    if (b.length > MAX_LINE) throw Error('Server stream too long.');
    if (b) handle(b);
    return t;
  } finally {
    await rd.cancel().catch(() => {});
    rd.releaseLock();
  }
}
