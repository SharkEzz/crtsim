import type { Computer } from './computer.ts';

/* ── what the full-screen text programs share: writing straight into the character cells ── */
export function put(c: Computer, x: number, y: number, s: string, at: number): void {
  if (y < 0 || y >= c.r) return;
  for (let i = 0; i < s.length; i++) {
    if (x + i < 0 || x + i >= c.c) continue;
    c.cells[y * c.c + x + i] = s.charCodeAt(i);
    c.at[y * c.c + x + i] = at;
  }
}
/* a whole line, padded to the right edge */
export function row(c: Computer, y: number, s: string, at: number): void {
  put(c, 0, y, s.slice(0, c.c).padEnd(c.c), at);
}
export function frame(c: Computer, x: number, y: number, w: number, h: number, at: number): void {
  put(c, x, y, '┌' + '─'.repeat(w - 2) + '┐', at);
  for (let j = 1; j < h - 1; j++) put(c, x, y + j, '│' + ' '.repeat(w - 2) + '│', at);
  put(c, x, y + h - 1, '└' + '─'.repeat(w - 2) + '┘', at);
}
/* lines in a box in the middle of the screen */
export function card(c: Computer, lines: string[], at: number): void {
  const w = Math.max(...lines.map((l) => l.length)) + 4,
    x = (c.c - w) >> 1,
    y = (c.r - lines.length - 2) >> 1;
  frame(c, x, y, w, lines.length + 2, at);
  lines.forEach((l, i) => put(c, x + 2, y + 1 + i, l, at));
}
/* a line being typed at the bottom of the screen */
export interface Ask {
  label: string;
  v: string;
  ok(v: string): void;
}
/* true when the key or the text was for the question */
export function askKey(a: Ask, k: string, close: () => void): void {
  if (k === 'Escape') close();
  else if (k === 'Backspace') a.v = a.v.slice(0, -1);
  else if (k === 'Enter') {
    close();
    a.ok(a.v.trim());
  }
}
export function askText(a: Ask, s: string, close: () => void): void {
  for (const ch of s) {
    if (ch === '\n') return askKey(a, 'Enter', close);
    if (ch.codePointAt(0)! >= 32 && a.v.length < 60) a.v += ch;
  }
}
