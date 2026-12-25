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
let url: string | undefined, local: boolean;
export function llm(u?: string): string {
  if (u) {
    url = u.replace(/\/+$/, '').replace(/\/v1$/, '');
    if (!/^https?:/.test(url)) url = 'http://' + url;
    store.set('crt.llm', url);
    local = true;
  } else local = !window.claude?.use;
  url ??= store.get('crt.llm', 'http://localhost:8080');
  return local ? url : 'Claude';
}
export async function ask(
  m: Message[],
  on: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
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
  const rd = r.body!.getReader(),
    dec = new TextDecoder();
  let b = '',
    t = '';
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    b += dec.decode(value, { stream: true });
    let i: number;
    while ((i = b.indexOf('\n')) >= 0) {
      const l = b.slice(0, i).trim();
      b = b.slice(i + 1);
      if (!l.startsWith('data:')) continue;
      const j = l.slice(5).trim();
      if (j === '[DONE]') return t;
      let o: Chunk;
      try {
        o = JSON.parse(j);
      } catch {
        continue;
      }
      if (o.error) throw Error(o.error.message || 'Server error');
      const d = o.choices?.[0]?.delta?.content;
      if (d) {
        t += d;
        on(t);
      }
    }
  }
  return t;
}
