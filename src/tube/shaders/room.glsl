/* What the flat drawing of the case and the scene in volume share: the plastic, the front of the
   case as a relief, and the room the glass faces. */
uniform sampler2D tNoise;
uniform vec2 uKnob;
uniform float uPow, p_yellow, p_caseCol, p_winL, p_lampL, p_matte, p_smudge;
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
/* grease on the glass at r: a wiped film, and three fingerprints whose ridges only show when the
   camera, which blurs the front of the glass by blur, is close enough */
float smudge(vec2 r, float blur) {
  float f = fb(r * 0.35 + 0.17);
  float sw = fb(vec2(r.x * 0.9 + r.y * 0.5, r.y * 0.16 - r.x * 0.05) + 0.4);
  vec2 fp = r - vec2(0.74, -0.42);
  float pr = 0.0,
    ridges = smoothstep(0.004, 0.001, blur);
  /* bounded by the setting: at zero a driver would still run a loop of fixed length */
  int prints = p_smudge > 0.0 ? 3 : 0;
  for (int i = 0; i < prints; i++) {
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
          0.65 * smoothstep(-0.3, 0.5, sin(length(g * vec2(1.5, 1.0) - vec2(0.0, 0.012)) * 820.0)),
        ridges
      ) *
      nz(g * 3.0 + float(i));
  }
  return p_smudge * (smoothstep(0.42, 0.72, f) * 0.6 + smoothstep(0.48, 0.7, sw) * 0.5 + pr * 1.1);
}
/* a reflection dulled by that grease */
vec3 greasy(vec3 rf, float sm) {
  return mix(rf, vec3(0.12) * (0.6 + 0.8 * rf.b), clamp(sm * 0.5, 0.0, 0.6));
}
/* what the glass faces: a window with a blind, a lamp, a dim room. soft: how far the bars of the
   window are blurred, which also makes them paler */
vec3 env(vec2 d, float soft) {
  vec3 c = vec3(0.03, 0.027, 0.024) * (1.0 + 0.8 * d.y);
  vec2 w =
    (d - vec2(-0.46, 0.4)) *
    mat2(
       1.0 ,  0.05,
      -0.1 ,  1.0
    );
  float s = 0.03 + 0.22 * p_matte;
  float win = smoothstep(s, -s, abs(w.x) - 0.19) * smoothstep(s, -s, abs(w.y) - 0.25);
  float bar = 0.85 * (0.012 / (0.012 + soft));
  win *= 1.0 - bar * smoothstep(0.018 + soft, 0.006 - soft, abs(w.x));
  win *= 1.0 - bar * smoothstep(0.018 + soft, 0.006 - soft, abs(w.y - 0.02));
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
vec3 env(vec2 d) {
  return env(d, 0.0);
}
