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
uniform vec3 uGun, uBar, uWear, uStuck;
uniform int uFrame, uScr, uKey;
out vec4 o;
void main() {
  float ln = floor(gl_FragCoord.y),
    u = gl_FragCoord.x / SW,
    v = (ln + 0.5) / N;
  const float VA = 0.925,
    HA = 0.84;
  float tv = fract(v * VA + uRoll);
  float sl = floor(tv / VA * N);
  bool blank = tv > VA;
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
    float e = p_hhold;
    float w = uTime * 0.9;
    dx +=
      e * (v - 0.5) * (2.6 + 2.2 * sin(w) + 1.4 * sin(w * 2.7)) +
      e * e * 0.35 * sin(v * 23.0 + uTime * 9.0) +
      e * gs(hs) * 0.12;
  }
  dx += uArc * (0.5 * exp(-pow((v - uArcV) * 14.0, 2.0)) * (hh.x - 0.3) + 0.03 * gs(hh));
  float th = fract(u * HA + dx + 4.0);
  blank = blank || th > HA;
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
      for (int k = -9; k <= 9; k++) {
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
      for (int k = -28; k <= 28; k++) {
        float f = float(k);
        int xx = X + k;
        bool in_ = xx >= 0 && xx < int(SW);
        float s = in_ ? texelFetch(tEnc, ivec2(xx, Y), 0).r : 0.0;
        if (k == 0) s0 = s;
        float ak = abs(f);
        if (ak < 4.5) Y1 += s * (ak > 3.5 ? 0.5 : 1.0) * 0.125;
        /* colour turns half a cycle from one line to the next: their sum has none left */
        float sy = s;
        if (uComb > 0.0 && in_)
          sy = mix(s, 0.5 * (s + texelFetch(tEnc, ivec2(xx, Yu), 0).r), uComb);
        float g = exp(-0.5 * f * f / 2.6);
        Y2 += sy * g;
        if (uLp > 0.0) {
          float g3 = exp(-0.5 * f * f / (6.0 + uLp));
          Y3 += s * g3;
          w3 += g3;
        }
        w2s += g;
        float d = exp(-0.5 * (f + 5.0) * (f + 5.0) / 14.0);
        yd += s * d;
        wd += d;
        float w = exp(-0.5 * f * f / (sc * sc));
        int xc = xx - int(p_chromaD * 4.0);
        float s3 = xc < 0 || xc >= int(SW) ? 0.0 : texelFetch(tEnc, ivec2(xc, Y), 0).g;
        /* and their difference has nothing else */
        if (uComb > 0.0 && xc >= 0 && xc < int(SW))
          s3 = mix(s3, 0.5 * (s3 - texelFetch(tEnc, ivec2(xc, Yu), 0).g), uComb);
        float ph = TAU * ((float(xc) + 0.5) / SW * uCyc + 0.5 * sl + 0.5 * uPar + p_phase / 360.0);
        iq += s3 * vec2(cos(ph), sin(ph)) * w * 2.0;
        ws += w;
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
  c = c * p_contrast * uPump + uBright + uArc * 0.25 * uGate;
  /* a knock on the case sets the gun ringing: bars that run up the picture and die away */
  c *= 1.0 + uTap * 0.3 * sin(TAU * (v * 7.0 - uTime * 21.0));
  c = pow(clamp(c, 0.0, 1.6), vec3(p_gamma)) * uGun;
  /* a worn cathode runs out of electrons: the more it is asked for, the less it adds */
  c /= 1.0 + uWear * c;
  /* a gun with a short inside ignores the signal, blanking included */
  c = max(c, uStuck);
  o = vec4(c, 1);
}
