uniform sampler2D tS0, tS1, tPrevS, tPrevA, tBurn, tNoise, tHeat;
uniform vec2 uRes, uC, uC0;
uniform float uS, uS0, N, uHs, uVs, uGain, uField;
uniform float p_linH,
  p_linV,
  p_bow,
  p_skew,
  p_swim,
  p_ion,
  p_shut,
  p_hpos,
  p_vpos,
  p_rot,
  p_pin,
  p_trap,
  p_spot,
  p_grow,
  p_cornerFocus,
  p_skirt,
  p_convX,
  p_convY,
  p_convC,
  p_purity,
  p_dome,
  uLv,
  p_mask,
  p_maskStr,
  p_pitch,
  p_minPx,
  p_grain,
  p_age,
  p_burn,
  p_aglow;
uniform float uMelt,
  uMono,
  uT0,
  uDT,
  uDt,
  uScan,
  uTa,
  uDeg,
  uTime,
  uLaceOff,
  uBright,
  uCov,
  p_matrix;
uniform vec3 uTau, uMag, uRes2, uRet;
uniform mat3 uFast, uSlow;
layout(location = 0) out vec4 oS;
layout(location = 1) out vec4 oA;
layout(location = 2) out vec4 oL;
/* band-limited stripe train: Fourier series, harmonics fade before they can alias */
float bl(float n, float f) {
  float x = 3.14159 * n * f;
  return (x < 1e-3 ? 1.0 : sin(x) / x) * smoothstep(0.5, 0.36, n * f);
}
float stripe(float x, float w, float f) {
  float s = w;
  for (float n = 1.0; n < 5.0; n++)
    s += 2.0 * sin(3.14159 * n * w) / (3.14159 * n) * cos(TAU * n * x) * bl(n, f);
  /* four harmonics leave soft edges: with pixels to spare, draw the stripe itself */
  float box = clamp((0.5 * w - abs(fract(x + 0.5) - 0.5)) / f + 0.5, 0.0, 1.0);
  return mix(s, box, smoothstep(0.12, 0.05, f)) / w;
}
/* What each beam can light here, 1 on average. cov is how much of the spot is phosphor rather
   than the black between: uCov on average. */
vec3 mask(vec2 mm, float pxmm, out float cov) {
  float P = max(p_pitch, p_minPx * pxmm),
    f = pxmm / P,
    /* from eight pixels a triad to twenty, the mask turns from a hint into the thing itself */
    near = smoothstep(0.12, 0.05, f);
  vec2 q = mm / P;
  vec3 m;
  if (p_mask < 1.5) {
    m = vec3(stripe(q.x, 0.27, f), stripe(q.x - 0.3333, 0.27, f), stripe(q.x - 0.6667, 0.27, f));
    cov = dot(m, vec3(0.27));
    /* damper wires */
    float dw = min(abs(mm.y - 35.0), abs(mm.y + 35.0));
    m *= 1.0 - 0.35 * smoothstep(max(0.09, pxmm), 0.0, dw);
  } else if (p_mask < 2.5) {
    m = vec3(stripe(q.x, 0.27, f), stripe(q.x - 0.3333, 0.27, f), stripe(q.x - 0.6667, 0.27, f));
    float col = mod(floor(q.x + 0.1667), 2.0) * 0.5;
    m *= mix(1.0, stripe(q.y * 0.72 + col, 0.8, f * 1.35), 0.9 * smoothstep(0.34, 0.24, f));
    cov = dot(m, vec3(0.2204));
  } else {
    /* Dot triads: rows of red, green and blue dots, each row one dot and a half along from the
       last. Each colour sits on a triangular lattice, a third of the way from the other two. */
    float hard = smoothstep(0.27, 0.12, f);
    /* no two dots are quite round */
    float rough = (texture(tNoise, mm * 0.12).g - 0.5) * 0.12 * hard;
    cov = 0.0;
    for (int c = 0; c < 3; c++) {
      vec2 d = q.yx * 1.1547;
      d.y -= float(c) * 0.66667;
      float k =
        (cos(TAU * d.y) * smoothstep(0.27, 0.17, f) +
          cos(TAU * (0.866 * d.x + 0.5 * d.y)) +
          cos(TAU * (0.866 * d.x - 0.5 * d.y))) *
        bl(1.0, f * 1.1547);
      float dot_ = smoothstep(0.44, 0.78, (k + 1.5) / 4.5 + rough);
      m[c] = mix(1.0 + 0.667 * k, dot_ * 5.14, hard * mix(0.85, 1.0, near));
      cov = max(cov, dot_);
    }
    cov = mix(uCov, cov, hard);
  }
  /* an unlit pattern a few pixels wide would only shimmer */
  cov = mix(uCov, clamp(cov, 0.0, 1.0), smoothstep(0.3, 0.14, f));
  /* below ~5 px per triad, ease off: clipping a barely sampled pattern makes moire */
  return mix(
    vec3(1),
    max(m, 0.0),
    mix(p_maskStr * mix(0.42, 1.0, smoothstep(0.33, 0.19, f)), 1.0, near)
  );
}
/* How much of a beam still lands on a phosphor dot it has drifted x dots away from: all of it
   inside the guard band, none past three quarters of the way to the next dot. Every third dot
   is the same colour again. */
float land(float x) {
  x = abs(mod(x + 1.5, 3.0) - 1.5);
  return clamp((0.75 - x) / 0.6, 0.0, 1.0);
}
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * uS + uC;
  vec2 r = surf(p);
  float dG = glassD(r);
  oS = vec4(0);
  oA = vec4(0);
  oL = vec4(0, 0, 0, 1);
  if (dG > uS * 2.0) return;
  vec2 pv = ((p - uC0) / uS0 + 0.5 * uRes) / uRes;
  vec3 S = vec3(0),
    Af = vec3(0);
  /* how warm the shadow mask is here */
  float heat = 0.0;
  if (all(greaterThan(pv, vec2(0))) && all(lessThan(pv, vec2(1)))) {
    S = texture(tPrevS, pv).rgb;
    vec4 pa = texture(tPrevA, pv);
    Af = pa.rgb;
    heat = pa.a;
  }
  /* stray fields: hand magnet, residual magnetisation, degauss coil */
  vec2 q = r;
  float pur = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 m = i == 0 ? uMag : uRes2;
    if (m.z == 0.0) continue;
    vec2 d = r - m.xy;
    float g = m.z * exp(-dot(d, d) * (i == 0 ? 5.0 : 3.2));
    vec2 push = vec2(-d.y, d.x) * g * 0.55 + d * g * 0.3;
    q += push;
    /* what bends the picture also moves each beam across the mask, by far more dots */
    pur += dot(push, vec2(1.0, 0.5)) * 64.0;
  }
  if (uDeg > 0.0) {
    float w = uTime * 92.0;
    q +=
      uDeg *
      vec2(
        0.045 * sin(r.y * 3.1 + w) + 0.02 * sin(r.y * 9.0 - w * 1.7),
        0.035 * sin(r.x * 2.7 + w * 1.13)
      );
    pur += uDeg * (2.1 * sin(w * 0.31 + r.x * 2.0 + r.y * 1.4) + 1.2 * sin(w * 0.53 - r.y * 3.0));
  }
  /* Doming. The beams that the mask stops heat it, and the sheet bulges towards the screen
     where the picture is bright: every beam then lands a little further out. Midway between
     the centre and the edge it moves most; the frame holds the edge. */
  if (p_dome > 0.0) {
    /* the light of the last frame, blurred over a centimetre or so */
    float lod = clamp(log2(10.0 / (uS * MM)) - 1.0, 0.0, uLv - 1.0),
      /* 1 for a white field */
      hot = min(dot(textureLod(tHeat, gl_FragCoord.xy / uRes, lod).rgb, vec3(0.77)), 2.0);
    /* it warms in a few seconds and cools more slowly */
    heat += (hot - heat) * (1.0 - exp(-uDt / (hot > heat ? 4.0 : 9.0)));
    float rr = length(r / vec2(A, 1.0));
    pur += p_dome * heat * 1.9 * rr * (1.25 - rr);
  } else heat = 0.0;
  /* deflection */
  q -= vec2(p_hpos, p_vpos);
  float a = p_rot * TAU / 360.0;
  q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
  q.x *= 1.0 + p_trap * q.y * 0.5 + p_pin * 0.18 * (q.y * q.y - 0.5);
  q.y *= 1.0 + p_pin * 0.14 * (q.x * q.x * 0.56 - 0.5);
  q.x +=
    p_linH * 0.16 * (q.x * q.x * 0.56 - 0.5) +
    p_skew * 0.18 * q.y +
    p_swim * 0.035 * sin(q.y * 2.9 + uTime * 2.3);
  q.y +=
    p_linV * 0.2 * (q.y * q.y - 0.5) +
    p_bow * 0.13 * (q.x * q.x * 0.56 - 0.5) +
    p_swim * 0.012 * sin(uTime * 2.3 + 1.0);
  vec2 uv = q / vec2(A * uHs, uVs) * 0.5 + 0.5;
  uv.y = 1.0 - uv.y;
  float pxl = uS * N / (2.0 * uVs);
  float cf = clamp(dot(r, r) / 2.4, 0.0, 1.0);
  cf *= cf;
  /* Out in the corners the spot is not just bigger. The yoke that keeps the three beams
     together stretches it sideways, and what is lost of the focus up and down shows as a
     haze above and below a core that stays fairly thin. */
  float s0 = p_spot * (1.0 + p_cornerFocus * 1.1 * cf) / MM * N / (2.0 * uVs);
  float fc = clamp(p_cornerFocus * cf * 1.3, 0.0, 1.0);
  /* share of the light in the skirt, which is 2.6 times as tall as the core */
  float hz = min(0.6, p_skirt * 0.3 + fc * 0.34);
  vec3 dep = vec3(0),
    dl = vec3(0),
    tot = vec3(0);
  vec2 cv =
    vec2(p_convX, p_convY) / MM + vec2(p_convC * 1.6 / MM) * q * vec2(1.0, -0.8) * dot(q, q) * 0.8;
  vec2 sc = vec2(1.0 / (2.0 * A * uHs), -1.0 / (2.0 * uVs));
  float st = max(1.0, floor(s0 * (1.0 + p_grow) * 0.95));
  for (int c = 0; c < 3; c++) {
    if (uMono > 0.5 && c > 0) break;
    vec2 o = uMono > 0.5 ? vec2(0) : c == 0 ? cv : c == 2 ? -cv * vec2(1.1, 0.8) : vec2(0);
    vec2 w = uv + o * sc;
    if (w.x < -0.02 || w.x > 1.02) continue;
    float y = w.y * N - uLaceOff,
      k0 = floor((y - 0.5) / st + 0.5);
    for (int k = -2; k <= 2; k++) {
      float i = (k0 + float(k)) * st;
      if (i < 0.0 || i >= N) continue;
      vec2 t = vec2(w.x, (i + 0.5) / N);
      float I = texture(tS0, t)[c];
      if (fc > 0.0) I = mix(I, texture(tS1, t)[c], fc);
      if (st > 3.0) {
        for (int m = 1; m < 5; m++)
          I += texture(tS0, vec2(w.x, (i + 0.5 + st * float(m) * 0.2) / N))[c];
        I *= 0.2;
      }
      if (w.x < 0.0 || w.x > 1.0) I *= 0.0;
      if (uMelt > 0.0) {
        /* a raster on its way in or out has no edge: it is brightest in the middle */
        vec2 e = t * 2.0 - 1.0;
        I *= mix(1.0, exp(-6.5 * e.x * e.x - 4.5 * e.y * e.y), uMelt);
      }
      if (I < 1e-5) continue;
      float sg = s0 * (1.0 + p_grow * sqrt(min(I, 1.6)));
      sg = sqrt(sg * sg + 0.1 * pxl * pxl);
      float d = (y - i - 0.5) / sg;
      float pr = exp(-0.5 * d * d);
      if (hz > 0.0) pr = mix(pr, exp(-0.074 * d * d) / 2.6, hz);
      float g = I * st * pr / (sg * 2.5066);
      /* when did the beam last cross this spot? */
      float ph = (i + clamp(w.x, 0.0, 1.0) * 0.84) / N * 0.925;
      float t1 = uT0 + uDT - ph;
      float hits = floor(t1) - floor(uT0 - ph);
      float tl = fract(t1) / uField;
      float eR = hits * uScan,
        eS = uDT * (1.0 - uScan);
      float tau = uTau[c];
      float xh = exp(-tl / tau),
        xs = uDt / tau;
      float ms = xs < 1e-3 ? 1.0 - 0.5 * xs + xs * xs / 6.0 : (1.0 - exp(-xs)) / xs;
      dep[c] += g * (eR * xh + eS * ms);
      dl[c] += g * (eR * (1.0 - xh) + eS * (1.0 - ms));
      tot[c] += g * mix(1.0, min(hits, 1.0), uScan > 0.02 ? 1.0 : 0.0);
    }
  }
  if (uMono > 0.5) {
    dep = dep.xxx;
    dl = dl.xxx;
    tot = tot.xxx;
  }
  vec3 k = exp(-uDt / uTau);
  vec3 lf = S * (1.0 - k) + dl;
  S = S * k + dep;
  Af = Af / (1.0 + uDt / uTa * (0.12 + sqrt(Af)));
  Af = max(Af, min(tot, vec3(2.0)));
  vec3 L = lf * uGain;
  if (uRet.r + uRet.g + uRet.b > 0.0) {
    /* The beam on its way back up, left visible by a blanking fault. The climb takes nine
       lines' time, so each sweep rises steeply from left to right; it starts and ends slowly,
       which packs the strokes together at the bottom and at the top. Interlace draws them
       in two places, one field in two. */
    const float NR = 9.0;
    float yb = clamp(uv.y, 0.001, 0.999);
    /* how far into the climb the beam is at this height, and how fast that changes */
    float tc = mix(1.0 - yb, acos(2.0 * yb - 1.0) / 3.14159, 0.55);
    float sl = mix(1.0, 0.6366 / sqrt(1.0 - (2.0 * yb - 1.0) * (2.0 * yb - 1.0)), 0.55);
    float z = tc * NR - uv.x * 0.84 + uLaceOff * 2.0;
    float d = abs(fract(z + 0.5) - 0.5) / (NR * sl) * 2.0 * uVs;
    float w = 0.45 / MM + uS * 0.4;
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0)
      L += uRet * 0.045 * exp(-d * d / (w * w));
  }
  /* Purity. A stray field moves each beam off its own phosphor and onto the next: red light
     turns green, then blue, then red again, with a dim gap where the beam falls on the black
     between. The three guns do not move quite alike, so even white takes on colour. */
  /* a magnetised tube is off in broad patches, not in speckles */
  vec2 nq = r * 0.11 + 0.3;
  float pn = clamp((textureLod(tNoise, nq, 3.5).r - 0.5) * 3.2, -1.0, 1.0);
  vec3 ag = Af * p_aglow;
  if (uMono < 0.5) {
    vec3 z = (pur + p_purity * pn * 2.2) * vec3(1.15, 1.0, 0.85);
    L = vec3(
      L.r * land(z.r) + L.g * land(z.g + 1.0) + L.b * land(z.b - 1.0),
      L.g * land(z.g) + L.b * land(z.b + 1.0) + L.r * land(z.r - 1.0),
      L.b * land(z.b) + L.r * land(z.r + 1.0) + L.g * land(z.g - 1.0)
    );
  }
  /* a camera whose shutter stays open for less than one field catches only the part of the
     picture drawn meanwhile, plus what the phosphor was still giving off: a dark band, with an
     edge as soft as the decay is long. The band drifts, the two clocks not being locked. */
  if (p_shut > 0.0) {
    /* shutter time and decay time in fields; age of the beam's last pass here */
    float x = 1.0 - 0.4 * p_shut,
      age = fract(uT0 + uDT - (uv.y + uv.x * 0.84 / N) * 0.925 + uTime * 0.19);
    vec3 tf = uTau * uField,
      seen = age <= x ? 1.0 - exp(-age / tf) : exp((x - age) / tf) - exp(-age / tf);
    /* and of every pass before that one */
    seen += (exp((x - age - 1.0) / tf) - exp(-(age + 1.0) / tf)) / (1.0 - exp(-1.0 / tf));
    L *= seen / x;
  }
  vec3 col = uFast * L * (1.0 - 0.5 * p_aglow) + uSlow * ag;
  vec2 mm = r * MM;
  /* how well the screen sends light back, against its own average: the black matrix does not */
  float back = 1.0;
  if (p_mask > 0.5) {
    float cov;
    col *= mask(mm, uS * MM, cov);
    back = mix(1.0, cov, p_matrix) / (1.0 - p_matrix * (1.0 - uCov));
  }
  float gr = texture(tNoise, mm * 0.045).g + texture(tNoise, mm * 0.017 + 0.4).b - 1.0;
  /* and the grains of the powder itself, which only a close look resolves */
  gr += (texture(tNoise, mm * 0.33 + 0.7).g - 0.5) * 1.3;
  col *= max(0.0, 1.0 + gr * p_grain * 1.5);
  if (p_burn > 0.0) {
    float b = texture(tBurn, clamp(vec2(r.x / (A * 0.94), -r.y / 0.94) * 0.5 + 0.5, 0.0, 1.0)).r;
    col *= 1.0 - 0.62 * p_burn * b;
    /* burnt phosphor is browner: the ghost shows on a dark screen too */
    back *= 1.0 - 0.3 * p_burn * b;
  }
  if (p_age > 0.0) {
    float e =
      1.0 -
      p_age *
        (0.32 * smoothstep(0.2, 1.5, length(r * vec2(0.75, 1.0))) +
          0.3 * texture(tNoise, r * 0.16 + 0.1).r +
          0.12);
    col *= max(e, 0.05);
  }
  if (p_ion > 0.0) col *= 1.0 - p_ion * 0.86 * exp(-dot(r, r) * 16.0);
  col *= smoothstep(uS, -uS, dG);
  oS = vec4(min(S, vec3(60)), 1);
  oA = vec4(Af, heat);
  oL = vec4(clamp(col, 0.0, 40.0), back);
}
