/* ───────────────────────── Text from outside ─────────────────────────
   The machine only has the letters of Western Europe and the characters that draw frames. */
const OTHER: Record<string, string | undefined> = {
  '\u2010': '-',
  '\u2011': '-',
  '–': '-',
  '—': '-',
  '−': '-',
  '“': '"',
  '”': '"',
  '„': '"',
  '″': '"',
  '‘': "'",
  '’': "'",
  '‚': "'",
  '′': "'",
  '‹': '<',
  '›': '>',
  '…': '...',
  '•': '·',
  '●': '·',
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '⇒': '=>',
  '↑': '^',
  '↓': 'v',
  '≤': '<=',
  '≥': '>=',
  '≠': '<>',
  '≈': '~',
  '⁄': '/',
  '€': 'EUR',
  œ: 'oe',
  Œ: 'OE',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  ı: 'i',
  μ: 'µ',
  Ω: 'Ohm',
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  Δ: 'Delta',
  θ: 'theta',
  λ: 'lambda',
  π: 'pi',
  σ: 'sigma',
  φ: 'phi',
  ω: 'omega',
};
const KNOWN = /^[\n\t\x20-\x7e\u00a0-\u00ff\u2500-\u259f]*$/;
/* the same text in letters the machine has; other stands for what is left */
export function plain(s: string, other = '?'): string {
  if (s.includes('\r')) s = s.replace(/\r\n?/g, '\n');
  if (KNOWN.test(s) && !s.includes('\u00ad')) return s;
  return s
    .replace(/[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufe00-\ufe0f\ufeff]/g, '')
    .replace(/[\u2000-\u200a\u3000]/g, ' ')
    .replace(/\u202f/g, '\u00a0')
    .replace(/[^\n\t\x20-\x7e\u00a0-\u00ff\u2500-\u259f]+/gu, (w) => {
      let r = '',
        lost = false;
      for (const ch of w) {
        const k = OTHER[ch] ?? ch.normalize('NFKD').replace(/\p{M}/gu, '');
        if (k && KNOWN.test(k)) r += k;
        else if (!/\p{Extended_Pictographic}|\p{M}/u.test(ch)) {
          /* a word in another alphabet is a single mark */
          if (!lost) r += other;
          lost = true;
        }
      }
      return r;
    });
}
