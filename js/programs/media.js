/* a still, a video or the webcam, scaled into the frame with the tube's 4:3 shape */
export class Media {
  constructor(el, name, stop) {
    this.el = el;
    this.name = name;
    this.stop = stop;
    this.vid = el.tagName === 'VIDEO';
  }
  init(s) {
    this.cv = document.createElement('canvas');
    this.cv.width = s.W;
    this.cv.height = s.H;
    this.x = this.cv.getContext('2d', { willReadFrequently: true });
    this.x.imageSmoothingQuality = 'high';
    this.fitM ??= 0;
    this.dn = false;
  }
  key(k) {
    if (k === 'Escape' || k === 'Break') {
      this.c.quit();
      return;
    }
    const v = this.el;
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      this.fitM = (this.fitM + 1) % 3;
      this.dn = false;
    } else if (this.vid && v.duration && isFinite(v.duration)) {
      if (k === 'ArrowLeft') v.currentTime = Math.max(0, v.currentTime - 5);
      if (k === 'ArrowRight') v.currentTime = Math.min(v.duration, v.currentTime + 5);
      if (k === 'Enter') this.text(' ');
    }
  }
  text(s) {
    if (s.includes(' ') && this.vid) this.el.paused ? this.el.play() : this.el.pause();
  }
  draw(s) {
    this.c = s;
    const v = this.el,
      w = v.videoWidth || v.naturalWidth,
      h = v.videoHeight || v.naturalHeight;
    if (!w || (!this.vid && this.dn)) return;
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
      let src = v,
        k = w / dw;
      if (!this.vid && k > 2) {
        let cw = w,
          chh = h;
        while (cw / dw > 2) {
          const q = document.createElement('canvas');
          q.width = cw = cw >> 1;
          q.height = chh = chh >> 1;
          const z = q.getContext('2d');
          z.drawImage(src, 0, 0, cw, chh);
          src = q;
        }
      }
      this.x.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
      s.px.set(this.x.getImageData(0, 0, W, H).data);
      this.dn = true;
    } catch (e) {}
  }
  end() {
    this.stop?.();
  }
}
