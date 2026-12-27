uniform sampler2D tSrc, tEnc;
uniform float N,
  SW,
  uCyc,
  uTime,
  uPar,
  uComp,
  uRoll,
  uArc,
  uArcV,
  uHs,
  uNoise,
  p_sharp,
  p_ring,
  p_bleed,
  p_hue,
  p_sat,
  p_hum,
  p_jitter,
  p_flag,
  p_hhold,
  p_contrast,
  p_gamma,
  uBright,
  uMono,
  uGate,
  uPal,
  p_phase,
  p_chromaD,
  p_tape,
  p_track,
  p_head,
  uSv,
  uComb,
  p_vbi,
  uPump,
  uLp,
  uTap;
uniform vec3 uGun, uBar, uWear, uStuck, uOff;
uniform int uFrame, uScr, uKey, uRgbTaps, uCompTaps;
/* half the length of the comb filter and of the tape low-pass: 28, or -1 while they are off */
uniform ivec2 uTaps;
out vec4 o;
void main() {
  float ln = floor(gl_FragCoord.y),
    u = gl_FragCoord.x / SW,
    v = (ln + 0.5) / N;
  const float VA = 0.925,
    HA = 0.84;
  float tv = fract(v * VA + uRoll);
  float sl = floor(tv / VA * N);
  bool blank = tv >= VA;
  vec3 hh = h3(int(ln), uFrame, 5),
    hs = h3(int(ln) / 9, uFrame / 3, 9);
  float dx = (gs(hh) * 0.9 + gs(hs) * 1.1) * p_jitter * 0.03;
  dx +=
    p_flag * 0.16 * exp(-v * 13.0) * (sin(uTime * 2.3) + 0.5 * sin(uTime * 7.7 + v * 20.0) + 0.3);
  if (p_tape > 0.0)
    dx +=
      p_tape *
      (0.0035 * gs(h3(int(ln) / 3, uFrame, 61)) +
        0.004 * sin(v * 9.0 + uTime * 3.1) * sin(uTime * 1.3 + v * 31.0));
  if (p_track > 0.0) {
    float c = fract(0.8 + 0.1 * sin(uTime * 0.6) + 0.05 * sin(uTime * 1.7));
    dx += p_track * 0.05 * smoothstep(0.12, 0.0, abs(v - c)) * gs(hs);
  }
  /* between two tracks the picture loses its timing */
  if (uBar.x > 0.0)
    dx +=
      0.03 *
      smoothstep(uBar.z * 2.5, 0.0, abs(fract(v * uBar.x + uBar.y) - 0.5) / uBar.x) *
      (0.4 + gs(hs));
  /* scrambled: each line starts late by none, one or two steps, or the whole line has lost
     the pulse that says where it starts */
  if (uScr == 1) dx -= floor(h3(int(ln), uKey, 33).x * 3.0) * 0.0135;
  if (uScr == 3)
    dx +=
      0.31 +
      0.09 * sin(uTime * 0.7) +
      0.035 * sin(v * 9.0 + uTime * 5.3) +
      0.05 * gs(hs) * step(0.6, sin(uTime * 1.1 + v * 3.0));
  if (p_head > 0.0) {
    float e = smoothstep(1.0 - 0.05 * p_head - 0.012, 1.0, v);
    dx += p_head * e * (0.1 + 0.05 * gs(hh) + 0.03 * sin(uTime * 7.0));
  }
  dx += p_hum * 0.006 * sin(TAU * (v * 1.0 - uTime * 0.31));
  if (p_hhold > 0.0) {
    /* The line oscillator off its frequency. While the loop still holds, the picture only
       sits to one side and its top bends, where the loop is pulling back after the vertical
       pulse. Past that it lets go: each line starts a little later than the one before, so
       the picture leans, then breaks into slanted bars that drift sideways. Neighbouring
       lines stay together: the bars are straight, not ragged. */
    float e = p_hhold;
    float w = uTime * 0.9;
    float un = max(0.0, e - 0.3) / 0.7;
    float lean = un * un * 9.0 * (1.0 + 0.2 * sin(w) + 0.1 * sin(w * 2.7));
    dx +=
      e * 0.05 +
      e * 0.14 * exp(-v * 9.0) * (1.0 + 0.35 * sin(w * 1.7)) +
      lean * v +
      un * (0.33 * uTime + 0.025 * sin(v * 5.0 + w * 2.1)) +
      e * 0.0025 * gs(hh);
  }
  dx += uArc * (0.5 * exp(-pow((v - uArcV) * 14.0, 2.0)) * (hh.x - 0.3) + 0.03 * gs(hh));
  float th = fract(u * HA + dx + 4.0);
  blank = blank || th >= HA;
  float x = th / HA;
  /* cut somewhere and the two parts swapped */
  if (uScr == 2) x = fract(x + 0.12 + 0.76 * h3(int(sl), uKey, 34).x);
  vec3 q = vec3(0);
  if (!blank) {
    vec3 rgbp = vec3(0);
    if (uComp < 1.0) {
      /* component path: amplifier bandwidth + overshoot */
      float s1 = mix(4.5, 0.55, p_sharp);
      vec3 a = vec3(0),
        b = vec3(0);
      float wa = 0.0,
        wb = 0.0;
      for (int k = -uRgbTaps; k <= uRgbTaps; k++) {
        float f = float(k);
        float w = exp(-0.5 * f * f / (s1 * s1)),
          w2 = exp(-0.5 * (f + 3.0) * (f + 3.0) / (s1 * s1 * 3.0 + 4.0));
        float xx = x + f / SW;
        vec3 c = xx < 0.0 || xx > 1.0 ? vec3(0) : texture(tSrc, vec2(xx, (sl + 0.5) / N)).rgb;
        a += c * w;
        b += c * w2;
        wa += w;
        wb += w2;
      }
      a /= wa;
      b /= wb;
      a += (a - b) * p_ring;
      a += uNoise * 0.6 * gs(h3(int(gl_FragCoord.x) / 2, int(ln), uFrame));
      rgbp = vec3(
        dot(a, vec3(0.299, 0.587, 0.114)),
        dot(a, vec3(0.596, -0.274, -0.322)),
        dot(a, vec3(0.211, -0.523, 0.312))
      );
    }
    vec3 cmp = vec3(0);
    if (uComp > 0.0) {
      /* composite path: notch luma, synchronous chroma demodulation */
      int X = int(x * SW),
        Y = int(sl),
        /* the line above, for the comb filter */
        Yu = Y > 0 ? Y - 1 : 1;
      float sc = mix(5.0, 22.0, p_bleed),
        s0 = 0.0,
        Y1 = 0.0,
        Y2 = 0.0,
        Y3 = 0.0,
        w3 = 0.0,
        w2s = 0.0,
        ws = 0.0,
        yd = 0.0,
        wd = 0.0;
      vec2 iq = vec2(0);
      for (int k = -uCompTaps; k <= uCompTaps; k++) {
        float f = float(k);
        int xx = X + k;
        float s = xx < 0 || xx >= int(SW) ? 0.0 : texelFetch(tEnc, ivec2(xx, Y), 0).r;
        if (k == 0) s0 = s;
        float ak = abs(f);
        if (ak < 4.5) Y1 += s * (ak > 3.5 ? 0.5 : 1.0) * 0.125;
        float g = exp(-0.5 * f * f / 2.6);
        Y2 += s * g;
        w2s += g;
        float d = exp(-0.5 * (f + 5.0) * (f + 5.0) / 14.0);
        yd += s * d;
        wd += d;
        float w = exp(-0.5 * f * f / (sc * sc));
        int xc = xx - int(p_chromaD * 4.0);
        float s3 = xc < 0 || xc >= int(SW) ? 0.0 : texelFetch(tEnc, ivec2(xc, Y), 0).g;
        float ph = TAU * ((float(xc) + 0.5) / SW * uCyc + 0.5 * sl + 0.5 * uPar + p_phase / 360.0);
        iq += s3 * vec2(cos(ph), sin(ph)) * w * 2.0;
        ws += w;
      }
      /* A comb filter. Colour turns half a cycle from one line to the next: the sum of two
         lines has none left, and their difference nothing else. The same sums over the line
         above, in a loop of their own, as long as a uniform says: a loop of fixed length is
         unrolled and run whether its filter is on or not. */
      if (uComb > 0.0) {
        float Yu2 = 0.0;
        vec2 iqu = vec2(0);
        for (int k = -uTaps.x; k <= uTaps.x; k++) {
          float f = float(k);
          int xx = X + k,
            xc = xx - int(p_chromaD * 4.0);
          if (xx >= 0 && xx < int(SW))
            Yu2 += texelFetch(tEnc, ivec2(xx, Yu), 0).r * exp(-0.5 * f * f / 2.6);
          if (xc >= 0 && xc < int(SW)) {
            /* the phase of this line, not of the one above */
            float ph =
              TAU * ((float(xc) + 0.5) / SW * uCyc + 0.5 * sl + 0.5 * uPar + p_phase / 360.0);
            iqu +=
              texelFetch(tEnc, ivec2(xc, Yu), 0).g *
              vec2(cos(ph), sin(ph)) *
              exp(-0.5 * f * f / (sc * sc)) *
              2.0;
          }
        }
        Y2 = mix(Y2, 0.5 * (Y2 + Yu2), uComb);
        iq = mix(iq, 0.5 * (iq - iqu), uComb);
      }
      if (uLp > 0.0)
        for (int k = -uTaps.y; k <= uTaps.y; k++) {
          int xx = X + k;
          float g3 = exp(-0.5 * float(k * k) / (6.0 + uLp));
          if (xx >= 0 && xx < int(SW)) Y3 += texelFetch(tEnc, ivec2(xx, Y), 0).r * g3;
          w3 += g3;
        }
      if (uPal > 0.5 && mod(sl, 2.0) > 0.5) iq.y = -iq.y;
      if (p_tape > 0.0)
        iq +=
          ws *
            p_tape *
            vec2(gs(h3(int(sl) / 2, uFrame, 71)), gs(h3(int(sl) / 2, uFrame, 72))) *
            0.05 +
          ws *
            p_tape *
            vec2(
              gs(h3(int(u * 18.0), int(sl) / 3, uFrame + 73)),
              gs(h3(int(u * 18.0), int(sl) / 3, uFrame + 74))
            ) *
            0.05;
      /* Composite has to notch the colour out of the brightness, and loses detail with it.
         A comb filter has already removed it, and S-Video never mixed them. */
      float L = mix(Y1, Y2 / w2s, max(p_sharp * 0.62, uComb));
      if (uSv > 0.5) L = mix(Y2 / w2s, s0, p_sharp * 0.75);
      /* a tape copied from a tape: each pass through a recorder narrows the band again */
      if (uLp > 0.0) L = mix(L, Y3 / w3, min(1.0, uLp / 8.0));
      L += (L - yd / wd) * p_ring * 0.8;
      cmp = vec3(L, iq / ws);
    }
    q = mix(rgbp, cmp, uComp);
    /* no sync, so no colour reference either: the hue wanders and the picture is negative */
    if (uScr == 3) q.x = 0.7 - q.x * 0.8;
    float a = (p_hue + (uScr == 3 ? uTime * 140.0 + v * 200.0 : 0.0)) * TAU / 360.0;
    q.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.yz * p_sat;
  } else q.x = -0.02;
  /* Data in the lines above the picture: a caption line of bits that change, a line of test
     signal that does not. They end the blanking interval, and spill onto the first two lines
     of the picture, where a set that shows the whole raster shows them. */
  if (p_vbi > 0.0 && th <= HA && (tv > 0.985 || !blank && sl < 2.0)) {
    float bit = floor(x * 44.0),
      on =
        mod(sl, 2.0) < 1.0
          ? bit < 9.0
            ? 0.5 + 0.5 * cos(TAU * x * 44.0)
            : step(0.55, h3(int(bit), uFrame / 3, 91).x)
          : step(x, 0.5) * step(0.4, h3(int(bit), 3, 92).x);
    q = mix(q, vec3(on * 0.72, 0, 0), p_vbi);
  }
  vec3 c =
    uMono > 0.5
      ? vec3(q.x)
      : vec3(
        q.x + 0.956 * q.y + 0.621 * q.z,
        q.x - 0.272 * q.y - 0.647 * q.z,
        q.x - 1.106 * q.y + 1.703 * q.z
      );
  c *= 1.0 + p_hum * 0.55 * sin(TAU * (v * 1.0 - uTime * 0.31));
  c = c * p_contrast * uPump + uBright + uOff + uArc * 0.25 * uGate;
  if (uArc > 0.0) {
    /* the crack of an arc gets into the video too: for a few lines around it, dashes that
       start anywhere and ring out to the right, most of them white, some black */
    vec3 hd = h3(int(ln), uFrame, 77);
    float near = exp(-pow((v - uArcV) * 7.0, 2.0));
    if (hd.x < near * 0.8) {
      float t0 = x - hd.y;
      float dash = step(0.0, t0) * exp(-t0 / (0.03 + 0.2 * hd.z)) * (0.6 + 0.4 * cos(t0 * 180.0));
      c += uArc * 1.6 * dash * (hd.z > 0.78 ? -1.0 : 1.0) * uGate;
    }
  }
  /* a knock on the case sets the gun ringing: bars that run up the picture and die away */
  c *= 1.0 + uTap * 0.3 * sin(TAU * (v * 7.0 - uTime * 21.0));
  c = pow(clamp(c, 0.0, 1.6), vec3(p_gamma)) * uGun;
  /* a worn cathode runs out of electrons: the more it is asked for, the less it adds */
  c /= 1.0 + uWear * c;
  /* a gun with a short inside ignores the signal, blanking included */
  c = max(c, uStuck);
  o = vec4(c, 1);
}
