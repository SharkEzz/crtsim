import type { Computer } from '#/machine/computer.ts';
import type { PixelProgram } from '#/machine/types.ts';

/* a still, a video or the webcam, scaled into the frame with the tube's 4:3 shape */
export class Media implements PixelProgram {
  el: HTMLImageElement | HTMLVideoElement;
  name: string;
  stop: (() => void) | undefined;
  c!: Computer;
  cv!: HTMLCanvasElement;
  x!: CanvasRenderingContext2D;
  /* 0 whole picture, 1 fill, 2 stretch */
  fitM = 0;
  /* a still is drawn once */
  dn = false;
  constructor(el: HTMLImageElement | HTMLVideoElement, name: string, stop?: () => void) {
    this.el = el;
    this.name = name;
    this.stop = stop;
  }
  get vid(): HTMLVideoElement | null {
    return this.el instanceof HTMLVideoElement ? this.el : null;
  }
  init(s: Computer): void {
    this.c = s;
    this.cv = document.createElement('canvas');
    this.cv.width = s.W;
    this.cv.height = s.H;
    this.x = this.cv.getContext('2d', { willReadFrequently: true })!;
    this.x.imageSmoothingQuality = 'high';
    this.dn = false;
  }
  key(k: string): void {
    if (k === 'Escape' || k === 'Break') {
      this.c.quit();
      return;
    }
    const v = this.vid;
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      this.fitM = (this.fitM + 1) % 3;
      this.dn = false;
    } else if (v?.duration && isFinite(v.duration)) {
      if (k === 'ArrowLeft') v.currentTime = Math.max(0, v.currentTime - 5);
      if (k === 'ArrowRight') v.currentTime = Math.min(v.duration, v.currentTime + 5);
      if (k === 'Enter') this.text(' ');
    }
  }
  text(s: string): void {
    const v = this.vid;
    if (!v || !s.includes(' ')) return;
    if (v.paused) void v.play();
    else v.pause();
  }
  draw(s: Computer): void {
    this.c = s;
    const v = this.el,
      [w, h] =
        v instanceof HTMLVideoElement
          ? [v.videoWidth, v.videoHeight]
          : [v.naturalWidth, v.naturalHeight];
    if (!w || !h || (!this.vid && this.dn)) return;
    const a = w / h / (4 / 3),
      W = s.W,
      H = s.H;
    let dw = W,
      dh = H;
    if (this.fitM === 0) {
      if (a > 1) dh = H / a;
      else dw = W * a;
    } else if (this.fitM === 1) {
      if (a > 1) dw = W * a;
      else dh = H / a;
    }
    this.x.fillStyle = '#000';
    this.x.fillRect(0, 0, W, H);
    try {
      let src: CanvasImageSource = v;
      const k = w / dw;
      if (!this.vid && k > 2) {
        let cw = w,
          chh = h;
        while (cw / dw > 2 && cw > 2 && chh > 2) {
          const q = document.createElement('canvas');
          q.width = cw = cw >> 1;
          q.height = chh = chh >> 1;
          const z = q.getContext('2d')!;
          z.drawImage(src, 0, 0, cw, chh);
          src = q;
        }
      }
      this.x.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
      s.px.set(this.x.getImageData(0, 0, W, H).data);
      this.dn = true;
    } catch {
      this.dn = true;
    }
  }
  end(): void {
    this.vid?.pause();
    if (this.cv) this.cv.width = this.cv.height = 0;
    const s = this.stop;
    this.stop = undefined;
    s?.();
  }
}
