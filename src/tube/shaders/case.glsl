uniform sampler2D tNoise, tDecal;
uniform vec2 uRes, uC, uKnob;
uniform float uS,
  p_reflect,
  p_dust,
  p_smudge,
  p_crack,
  p_yellow,
  p_caseCol,
  p_tint,
  uPow,
  p_winL,
  p_lampL,
  p_matte,
  p_scratch,
  p_desk,
  uDof;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
const vec2 CC = vec2(0.0, -0.17),
  CB = vec2(1.66, 1.37);
float nz(vec2 p) {
  return texture(tNoise, p).r;
}
float fb(vec2 p) {
  return nz(p) * 0.5 + nz(p * 2.1 + 0.3) * 0.27 + nz(p * 4.3 + 0.7) * 0.15 + nz(p * 9.1) * 0.08;
}
float knob(vec2 p, vec2 c, float a) {
  vec2 d = p - c;
  float l = length(d);
  float h = smoothstep(0.078, 0.066, l) * 0.05;
  float rib =
    sin(atan(d.y, d.x) * 36.0) * 0.003 * smoothstep(0.055, 0.065, l) * smoothstep(0.08, 0.07, l);
  vec2 u = vec2(sin(a), cos(a));
  float along = dot(d, u);
  float side = abs(dot(d, vec2(u.y, -u.x)));
  return h + rib - 0.012 * smoothstep(0.006, 0.003, side) * step(0.02, along) * step(along, 0.062);
}
float H(vec2 p) {
  float dc = sdR(p - CC, CB, 0.085);
  if (dc > 0.0) return -0.3;
  float e = clamp(1.0 + dc / 0.075, 0.0, 1.0);
  float h = -0.075 * (1.0 - sqrt(max(0.0, 1.0 - e * e)));
  float dB = sdR(p, vec2(A + 0.085, 1.09), 0.1),
    dG = glassD(surf(p));
  if (dB < 0.0) {
    float t = clamp(dG / max(dG - dB, 1e-4), 0.0, 1.0);
    h = -0.15 * (1.0 - t * t * 0.35 - t * 0.65);
  } else h -= 0.018 * exp(-dB * 60.0);
  float ch = p.y + 1.155;
  h -= 0.014 * smoothstep(0.007, 0.002, abs(ch));
  if (p.y < -1.19) {
    h += knob(p, vec2(0.42, -1.35), uKnob.x) + knob(p, vec2(0.68, -1.35), uKnob.y);
    float b = sdR(p - vec2(1.37, -1.35), vec2(0.115, 0.062), 0.018);
    h -= 0.014 * smoothstep(0.014, 0.004, abs(b - 0.006));
    h += (uPow > 0.5 ? -0.004 : 0.022) * smoothstep(0.0, -0.016, b);
    b = sdR(p - vec2(1.02, -1.35), vec2(0.065, 0.042), 0.014);
    h -= 0.012 * smoothstep(0.012, 0.003, abs(b - 0.006));
    h += 0.014 * smoothstep(0.0, -0.014, b);
    /* speaker slots */
    vec2 s = p - vec2(-0.42, -1.35);
    if (abs(s.x) < 0.36 && abs(s.y) < 0.09) {
      float g = abs(fract(s.x / 0.032) - 0.5) * 0.032;
      h -= 0.03 * smoothstep(0.008, 0.004, g) * smoothstep(0.09, 0.082, abs(s.y));
    }
  }
  return h;
}
vec3 plastic() {
  vec3 b =
    p_caseCol < 0.5
      ? vec3(0.62, 0.575, 0.475)
      : p_caseCol < 1.5
        ? vec3(0.115, 0.112, 0.108)
        : p_caseCol < 2.5
          ? vec3(0.03, 0.03, 0.032)
          : p_caseCol < 3.5
            ? vec3(0.4, 0.41, 0.4)
            : p_caseCol < 4.5
              ? vec3(0.3, 0.155, 0.07)
              : p_caseCol < 5.5
                ? vec3(0.72, 0.72, 0.7)
                : p_caseCol < 6.5
                  ? vec3(0.27, 0.31, 0.12)
                  : p_caseCol < 7.5
                    ? vec3(0.5, 0.045, 0.03)
                    : vec3(0.66, 0.22, 0.03);
  return mix(b, b * vec3(1.02, 0.8, 0.42) + vec3(0.02, 0.01, 0), p_yellow * 0.8);
}
/* what the glass faces: a window with a blind, a lamp, a dim room */
vec3 env(vec2 d) {
  vec3 c = vec3(0.03, 0.027, 0.024) * (1.0 + 0.8 * d.y);
  vec2 w =
    (d - vec2(-0.46, 0.4)) *
    mat2(
       1.0 ,  0.05,
      -0.1 ,  1.0
    );
  float s = 0.03 + 0.22 * p_matte;
  float win = smoothstep(s, -s, abs(w.x) - 0.19) * smoothstep(s, -s, abs(w.y) - 0.25);
  win *= 1.0 - 0.85 * smoothstep(0.018, 0.006, abs(w.x));
  win *= 1.0 - 0.85 * smoothstep(0.018, 0.006, abs(w.y - 0.02));
  float bl = mix(
    0.62 + 0.38 * smoothstep(-0.35, 0.35, sin(w.y * 150.0)),
    0.8,
    smoothstep(0.0, 0.25, p_matte)
  );
  win *= mix(1.0, bl, smoothstep(-0.02, 0.04, w.y));
  c += win * vec3(0.6, 0.74, 0.95) * (1.05 + w.y * 1.4) * p_winL;
  vec2 l = d - vec2(0.62, 0.52);
  c +=
    vec3(1.0, 0.66, 0.34) *
    (0.9 * exp(-dot(l, l) * mix(150.0, 9.0, p_matte)) * mix(1.0, 0.25, p_matte) +
      0.1 * exp(-dot(l, l) * 14.0)) *
    p_lampL;
  float hd = smoothstep(0.03, -0.03, length((d - vec2(0.05, -0.02)) * vec2(1.0, 0.8)) - 0.13);
  float sh = smoothstep(0.04, -0.04, length((d - vec2(0.05, -0.55)) * vec2(0.75, 1.0)) - 0.36);
  c *= 1.0 - 0.55 * max(hd, sh);
  return c;
}
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * uS + uC;
  vec2 r = surf(p);
  float dG = glassD(r);
  vec3 c;
  vec4 x = vec4(0);
  float dc = sdR(p - CC, CB, 0.085);
  if (dG < 0.0) {
    /* glass */
    vec2 n = vec2(p_curveX * 0.56 * p.x, p_curveY * p.y);
    vec2 d = n * 1.7 + p * 0.22;
    float sm = 0.0;
    if (p_smudge > 0.0) {
      float f = fb(r * 0.35 + 0.17);
      float sw = fb(vec2(r.x * 0.9 + r.y * 0.5, r.y * 0.16 - r.x * 0.05) + 0.4);
      vec2 fp = r - vec2(0.74, -0.42);
      float pr = 0.0,
        ridges = smoothstep(0.004, 0.001, uDof);
      for (int i = 0; i < 3; i++) {
        vec2 g = fp - vec2(float(i) * 0.13 - 0.1, -0.06 * float(i * i) + 0.09 * float(i));
        g =
          mat2(
             0.94,  0.34,
            -0.34,  0.94
          ) *
          g;
        float ell = length(g * vec2(1.35, 1.0));
        pr +=
          smoothstep(0.052, 0.036, ell) *
          mix(
            0.7,
            0.35 +
              0.65 *
                smoothstep(-0.3, 0.5, sin(length(g * vec2(1.5, 1.0) - vec2(0.0, 0.012)) * 820.0)),
            ridges
          ) *
          nz(g * 3.0 + float(i));
      }
      sm =
        p_smudge * (smoothstep(0.42, 0.72, f) * 0.6 + smoothstep(0.48, 0.7, sw) * 0.5 + pr * 1.1);
    }
    float fr = 0.04 + 0.5 * pow(clamp(length(n) * 0.55, 0.0, 1.0), 3.0);
    vec3 rf = env(d);
    if (p_smudge > 0.0)
      rf = mix(rf, vec3(0.12, 0.12, 0.12) * (0.6 + 0.8 * rf.b), clamp(sm * 0.5, 0.0, 0.6));
    c =
      rf * fr * 5.0 * p_reflect * (1.0 - 0.35 * p_matte) +
      p_matte * 0.0035 * (1.0 + 0.6 * texture(tNoise, r * 2.7).g);
    if (p_scratch > 0.0) {
      float sc = 0.0;
      for (int i = 0; i < 26; i++) {
        vec3 h = h3(i, 77, 5),
          g = h3(i, 78, 5);
        if (g.z > p_scratch) continue;
        vec2 a = (h.xy * 2.0 - 1.0) * vec2(A, 1.0);
        float an = h.z * 3.14;
        vec2 u = vec2(cos(an), sin(an));
        vec2 d = r - a;
        float al = dot(d, u),
          ac = dot(d, vec2(-u.y, u.x)) + al * al * (g.x - 0.5) * 0.5;
        float ln = 0.05 + 0.5 * g.y * g.y;
        sc = max(
          sc,
          smoothstep(0.0011 + uDof + uS * 0.8, 0.0002, abs(ac)) *
            (0.0011 / (0.0011 + uDof)) *
            smoothstep(ln, ln * 0.5, abs(al)) *
            (0.3 + 0.7 * nz(vec2(al * 2.0, g.x)))
        );
      }
      x.w = 0.0;
      x.x += sc * 0.55;
    }
    c *= mix(0.45, 1.0, smoothstep(0.0, -0.07, dG));
    /* dust, on the front of the glass: the camera focuses on the phosphor behind, so close up
       each speck spreads into a faint disc */
    float du = 0.0;
    if (p_dust > 0.0) {
      vec2 g = r * MM * 0.55;
      float bq = uDof * MM * 0.55;
      for (int o = 0; o < 2; o++) {
        /* a speck is only looked for in the cells next to this one */
        float b = min(bq, 0.8);
        vec2 id = floor(g);
        for (int j = -1; j <= 1; j++)
          for (int i = -1; i <= 1; i++) {
            vec3 h = h3(int(id.x) + i, int(id.y) + j, 31 + o);
            if (h.z < p_dust * 0.16) {
              vec2 dd = g - id - vec2(i, j) - h.xy;
              float a = h.x * 6.3;
              float ln = h.y < 0.05 ? 0.16 : 1.0;
              dd = mat2(cos(a), sin(a), -sin(a), cos(a)) * dd;
              dd.y += ln < 1.0 ? dd.x * dd.x * 0.7 : 0.0;
              dd.x *= ln;
              float R = 0.035 + 0.07 * h.y * h.x;
              float px = uS * MM * (o == 0 ? 0.55 : 1.6);
              du +=
                smoothstep(R + b + px, max(R - b, 0.0) - px * 0.3, length(dd)) *
                min(1.0, (R + b) / px * 1.2) *
                (R * R / (R * R + bq * bq)) *
                (0.25 + 0.75 * h.x * h.x);
            }
          }
        g *= 2.9;
        bq *= 2.9;
      }
      du += p_dust * 0.22 * smoothstep(-0.55, -1.0, r.y) * fb(r * 1.7);
      du += p_dust * 0.05 * fb(r * 2.3);
    }
    x.x = min(x.x + du, 1.5);
    x.w = sm;
    /* cracked safety glass */
    if (p_crack > 0.0) {
      /* radial fractures from the impact, joined by chords into shards */
      vec2 d2 = r - vec2(0.5, 0.34);
      float R = length(d2),
        th = atan(d2.y, d2.x);
      vec2 wb = vec2(nz(r * 0.8 + 0.2), nz(r * 0.8 + 0.6)) - 0.5;
      vec2 e2 = d2 + wb * 0.1 * min(R * 2.0, 1.0);
      float Rw = length(e2);
      th = atan(e2.y, e2.x);
      const float nR = 13.0;
      float k = floor(th / TAU * nR),
        cr = 0.0,
        sh = k;
      #define RA(j) (((j) + 0.5 + (h1(mod((j) + nR, nR)) - 0.5) * 0.8) / nR * TAU)
      if (th < RA(k)) k -= 1.0;
      float a0 = RA(k),
        a1 = RA(k + 1.0);
      vec2 u0 = vec2(cos(a0), sin(a0)),
        u1 = vec2(cos(a1), sin(a1));
      for (int j = 0; j < 2; j++) {
        vec2 u = j == 0 ? u0 : u1;
        float id = mod(k + float(j) + nR, nR),
          len = 0.3 + p_crack * 2.3 * h1(id + 20.0);
        float al = dot(e2, u),
          dd = abs(e2.x * u.y - e2.y * u.x);
        if (al > 0.0 && al < len) {
          float w = mix(0.0034, 0.0007, al / len);
          float lum = 0.35 + 0.65 * nz(vec2(al * 1.7, id * 0.137));
          cr = max(cr, smoothstep(w + uS * 0.9, w * 0.3, dd) * lum * (1.0 - 0.6 * al / len));
        }
      }
      for (int j = 1; j < 6; j++) {
        float f = float(j),
          R0 = 0.055 * f * (1.0 + 0.42 * f);
        float id = mod(k + nR, nR),
          i1 = mod(k + 1.0 + nR, nR);
        vec2 A0 = u0 * R0 * (0.8 + 0.4 * h1(id + f * 7.0)),
          A1 = u1 * R0 * (0.8 + 0.4 * h1(i1 + f * 7.0));
        vec2 t = normalize(A1 - A0);
        float sd = dot(e2 - A0, vec2(t.y, -t.x));
        if (sd > 0.0) sh += 17.0;
        if (h1(id * 3.1 + f * 1.7) < p_crack * (1.05 - 0.14 * f)) {
          float w = 0.0011;
          cr = max(
            cr,
            smoothstep(w + uS * 0.9, w * 0.3, abs(sd)) *
              (0.25 + 0.55 * nz(vec2(id * 0.21 + f * 0.3, dot(e2, t) * 1.3)))
          );
        }
      }
      float cz = smoothstep(0.04, 0.0, R);
      cr = max(cr, cz * (0.25 + 0.9 * texture(tNoise, d2 * 4.0).g));
      x.y = cr * 0.75;
      x.z = (h1(sh * 1.37) - 0.5) * 0.01 * smoothstep(1.6 * p_crack + 0.1, 0.05, R);
      c += cr * (0.06 + 0.55 * max(0.0, env(d).b));
      c *= 1.0 + (h1(sh * 2.1) - 0.5) * 0.5 * smoothstep(1.4 * p_crack, 0.05, R);
    }
  } else if (dc < 0.0) {
    /* plastic */
    float e = max(uS, 0.0016);
    float h0 = H(p);
    vec3 n = normalize(vec3(h0 - H(p + vec2(e, 0)), h0 - H(p + vec2(0, e)), e));
    vec4 g4 = vec4(
      texture(tNoise, p * 5.1).g,
      texture(tNoise, p * 5.1 + vec2(0.005, 0)).g,
      texture(tNoise, p * 5.1 + vec2(0, 0.005)).g,
      0
    );
    vec2 g = g4.xx - g4.yz;
    float fine = smoothstep(0.006, 0.0012, uS);
    n = normalize(n + vec3(g * 0.55 * fine, 0.0));
    vec3 L = normalize(vec3(-0.42, 0.78, 0.62));
    float df = max(dot(n, L), 0.0),
      sp = pow(max(dot(n, normalize(L + vec3(0, 0, 1))), 0.0), 26.0);
    vec3 b = plastic();
    if (p_caseCol > 3.5 && p_caseCol < 4.5) {
      float g = fb(vec2(p.x * 0.22 + 0.02 * nz(p * 0.7), p.y * 2.6));
      b *= 0.45 + 1.15 * g;
      b *= 0.85 + 0.3 * nz(vec2(p.x * 0.6, p.y * 9.0));
    }
    float dB = sdR(p, vec2(A + 0.085, 1.09), 0.1);
    float isB = smoothstep(uS, -uS, dB);
    vec3 bz = p_caseCol < 0.5 || p_caseCol > 3.5 ? vec3(0.04, 0.038, 0.035) : b * 0.45;
    b = mix(b, bz, isB * 0.0 + isB);
    float ao = 1.0;
    if (dB < 0.0) {
      float t = clamp(dG / max(dG - dB, 1e-4), 0.0, 1.0);
      ao = mix(0.28, 1.0, t);
    }
    if (p.y < -1.19) {
      vec2 s = p - vec2(-0.42, -1.35);
      if (abs(s.x) < 0.36 && abs(s.y) < 0.09) ao *= 1.0 - 0.85 * smoothstep(-0.012, -0.024, h0);
    }
    float grime =
      p_yellow * 0.35 * smoothstep(0.45, 0.7, fb(p * 0.5)) +
      p_dust * 0.18 * smoothstep(0.02, 0.0, abs(p.y + 1.155));
    b *= 1.0 - grime;
    b *= 0.94 + 0.12 * fb(p * 0.23);
    float pool = 0.55 + 0.65 * exp(-dot(p - vec2(-1.2, 1.3), p - vec2(-1.2, 1.3)) * 0.16);
    c =
      (b * (df * 1.05 + 0.16) + vec3(1.0, 0.95, 0.88) * sp * (0.05 + 0.1 * isB)) *
      ao *
      pool *
      vec3(1.0, 0.95, 0.88);
    vec2 dq = (p - vec2(-1.7, -1.56)) / vec2(3.4, 0.425);
    if (dq.y > 0.0 && dq.y < 1.0 && dq.x > 0.0 && dq.x < 1.0) {
      vec4 t = texture(tDecal, vec2(dq.x, 1.0 - dq.y));
      c = mix(c, t.rgb * (df + 0.2) * pool, t.a);
    }
    x = vec4(0, 0, max(0.0, dot(n, normalize(vec3(-p * 0.9, 0.55)))), isB);
  } else {
    /* wall and desk */
    float dy = p.y + 1.7;
    float pool = exp(-dot(p - vec2(-2.4, 1.9), p - vec2(-2.4, 1.9)) * 0.13);
    vec3 wall = vec3(0.085, 0.075, 0.066) * (0.25 + 1.3 * pool) * (0.93 + 0.14 * fb(p * 0.4));
    float sh = smoothstep(0.75, 0.0, sdR(p - CC - vec2(0.22, -0.14), CB, 0.2));
    wall *= 1.0 - 0.62 * sh;
    float st = sdR(p - vec2(0.0, -1.62), vec2(1.05, 0.11), 0.03);
    if (dy > 0.0) {
      c = wall;
      if (st < 0.0) {
        c =
          plastic() *
          (0.1 + 0.12 * smoothstep(-1.6, -1.69, p.y) + 0.1 * smoothstep(-1.682, -1.69, p.y)) *
          (0.6 + 0.6 * exp(-(p.x + 0.6) * (p.x + 0.6) * 1.4));
      }
    } else {
      float z = 1.0 / (1.0 + -dy * 1.5);
      vec2 u = vec2(p.x * z * 0.45, z * 1.7);
      float gn = fb(vec2(u.x * 0.35, u.y * 5.0));
      vec3 dk =
        p_desk < 0.5
          ? vec3(0.105, 0.062, 0.036) * (0.55 + 0.9 * gn)
          : p_desk < 1.5
            ? vec3(0.02, 0.02, 0.022) * (0.9 + 0.2 * gn)
            : p_desk < 2.5
              ? vec3(0.2, 0.2, 0.195) * (0.95 + 0.1 * gn)
              : vec3(0.085, 0.09, 0.095) * (0.8 + 0.4 * nz(vec2(u.x * 0.05, u.y * 22.0)));
      c = dk * (0.35 + 1.1 * exp(-dot(p - vec2(-1.8, -1.9), p - vec2(-1.8, -1.9)) * 0.22));
      c *= 1.0 - 0.8 * exp(dy * 9.0) * smoothstep(1.35, 0.95, abs(p.x));
      c *= smoothstep(0.0, -0.012, dy) * 0.6 + 0.4;
    }
    c *= smoothstep(-uS, uS, dc);
    x = vec4(0, 0, 0, dy > 0.0 ? 0.0 : 2.0);
  }
  o0 = vec4(c, dG < 0.0 ? 1.0 : 0.0);
  o1 = x;
}
