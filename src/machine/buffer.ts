/* ── text buffer shared by EDIT and the desktop Notes window ── */
export class Buf {
  l: string[];
  x: number;
  y: number;
  top: number;
  w: number;
  mod: boolean;
  rev = 0;
  private wordsRev = -1;
  private wordsN = 0;
  constructor(t: string, w: number) {
    this.l = t.replace(/\r/g, '').split('\n');
    this.x = 0;
    this.y = 0;
    this.top = 0;
    this.w = w;
    this.mod = false;
  }
  get t(): string {
    return this.l.join('\n');
  }
  get words(): number {
    if (this.wordsRev !== this.rev) {
      let n = 0;
      for (const s of this.l) n += s.match(/\S+/g)?.length ?? 0;
      this.wordsN = n;
      this.wordsRev = this.rev;
    }
    return this.wordsN;
  }
  ins(s: string): void {
    let changed = false;
    for (const c of s) {
      if (c === '\n') {
        const r = this.l[this.y];
        this.l.splice(this.y, 1, r.slice(0, this.x), r.slice(this.x));
        this.y++;
        this.x = 0;
        changed = true;
        continue;
      }
      if (c.codePointAt(0)! < 32) continue;
      const r = this.l[this.y];
      this.l[this.y] = r.slice(0, this.x) + c + r.slice(this.x);
      this.x += c.length;
      changed = true;
      if (this.x >= this.w && this.x === this.l[this.y].length) {
        let k = this.l[this.y].lastIndexOf(' ');
        if (k < this.w / 3) k = this.x - c.length;
        const q = this.l[this.y];
        this.l[this.y] = q.slice(0, k);
        const rest = q.slice(k).trimStart();
        this.l.splice(this.y + 1, 0, rest);
        this.y++;
        this.x = rest.length;
      }
    }
    if (changed) {
      this.mod = true;
      this.rev++;
    }
  }
  key(k: string, h = 20): boolean {
    const L = this.l,
      r = L[this.y];
    switch (k) {
      case 'Enter':
        this.ins('\n');
        break;
      case 'Tab':
        this.ins('  ');
        break;
      case 'Backspace':
        if (this.x) {
          L[this.y] = r.slice(0, this.x - 1) + r.slice(this.x);
          this.x--;
          this.mod = true;
          this.rev++;
        } else if (this.y) {
          this.x = L[this.y - 1].length;
          L[this.y - 1] += r;
          L.splice(this.y, 1);
          this.y--;
          this.mod = true;
          this.rev++;
        }
        break;
      case 'Delete':
        if (this.x < r.length) {
          L[this.y] = r.slice(0, this.x) + r.slice(this.x + 1);
          this.mod = true;
          this.rev++;
        } else if (this.y < L.length - 1) {
          L[this.y] += L[this.y + 1];
          L.splice(this.y + 1, 1);
          this.mod = true;
          this.rev++;
        }
        break;
      case 'ArrowLeft':
        if (this.x) this.x--;
        else if (this.y) {
          this.y--;
          this.x = L[this.y].length;
        }
        break;
      case 'ArrowRight':
        if (this.x < r.length) this.x++;
        else if (this.y < L.length - 1) {
          this.y++;
          this.x = 0;
        }
        break;
      case 'ArrowUp':
        this.y--;
        break;
      case 'ArrowDown':
        this.y++;
        break;
      case 'PageUp':
        this.y -= h - 1;
        break;
      case 'PageDown':
        this.y += h - 1;
        break;
      case 'Home':
        this.x = 0;
        break;
      case 'End':
        this.x = r.length;
        break;
      default:
        return false;
    }
    this.y = Math.max(0, Math.min(L.length - 1, this.y));
    this.x = Math.min(this.x, L[this.y].length);
    return true;
  }
  view(h: number): number {
    if (this.y < this.top) this.top = this.y;
    if (this.y >= this.top + h) this.top = this.y - h + 1;
    return this.top;
  }
}
