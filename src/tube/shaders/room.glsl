/* What the front of the glass has to do with, for the marks on it (marks.glsl) and the faceplate in
   volume (slab.frag.glsl): grease, and the room it reflects. */
uniform sampler2D tNoise;
uniform float p_winL, p_lampL, p_matte, p_smudge, p_decor;
float nz(vec2 p) {
  return texture(tNoise, p).r;
}
float fb(vec2 p) {
  return nz(p) * 0.5 + nz(p * 2.1 + 0.3) * 0.27 + nz(p * 4.3 + 0.7) * 0.15 + nz(p * 9.1) * 0.08;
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
/* what the glass faces: a window with a blind, a lamp, a dim room; in the living room, curtains
   and a lamp with a shade; in the arcade, the lit screens of other machines. lens: how far
   out of focus all this is, for a camera that looks at the glass. A matte glass blurs it too, and
   the finer things are, the paler they get. */
vec3 env(vec2 d, float lens) {
  float soft = lens + 0.12 * p_matte;
  vec3 c = vec3(0.03, 0.027, 0.024) * (1.0 + 0.8 * d.y);
  vec2 w =
    (d - vec2(-0.46, 0.4)) *
    mat2(
       1.0 ,  0.05,
      -0.1 ,  1.0
    );
  float s = 0.03 + 0.22 * p_matte + lens;
  float win = smoothstep(s, -s, abs(w.x) - 0.19) * smoothstep(s, -s, abs(w.y) - 0.25);
  float bar = 0.85 * (0.012 / (0.012 + soft));
  win *= 1.0 - bar * smoothstep(0.018 + soft, 0.006 - soft, abs(w.x));
  win *= 1.0 - bar * smoothstep(0.018 + soft, 0.006 - soft, abs(w.y - 0.02));
  float bl = mix(
    0.62 + 0.38 * smoothstep(-0.35, 0.35, sin(w.y * 150.0)),
    0.8,
    smoothstep(0.0, 0.03, soft)
  );
  bool home = abs(p_decor - 2.0) < 0.5;
  if (home) {
    /* the folds of two curtains, half drawn */
    float fold = 0.5 + 0.5 * sin(w.x * 190.0 + 2.0 * sin(w.x * 47.0));
    win *= mix(
      1.0,
      0.1 + 0.22 * mix(fold, 0.5, smoothstep(0.0, 0.03, soft)),
      smoothstep(0.07 - soft, 0.085 + soft, abs(w.x) + 0.05 * w.y)
    );
  } else win *= mix(1.0, bl, smoothstep(-0.02, 0.04, w.y));
  c += win * vec3(0.6, 0.74, 0.95) * (1.05 + w.y * 1.4) * p_winL;
  vec2 l = d - vec2(0.62, 0.52);
  float wide = 1.0 / (1.0 + 300.0 * lens * lens);
  if (home) {
    /* the shade: narrower at the top */
    float e = 0.008 + soft,
      in_ =
        smoothstep(e, -e, abs(l.x) - 0.085 + 0.35 * (l.y + 0.06)) *
        smoothstep(e, -e, abs(l.y) - 0.06);
    c += vec3(1.0, 0.6, 0.28) * (0.75 * in_ + 0.1 * exp(-dot(l, l) * 14.0)) * p_lampL;
  } else
    c +=
      vec3(1.0, 0.66, 0.34) *
      (0.9 * wide * exp(-dot(l, l) * wide * mix(150.0, 9.0, p_matte)) * mix(1.0, 0.25, p_matte) +
        0.1 * exp(-dot(l, l) * 14.0)) *
      p_lampL;
  /* four machines across the room, each with its lit sign, under a neon tube */
  int games = p_decor > 2.5 ? 4 : 0;
  for (int i = 0; i < games; i++) {
    float e = 0.01 + soft,
      k = float(i);
    vec2 q = d - vec2(k * 0.36 - 0.56, 0.04 + 0.02 * sin(k * 2.3));
    vec3 own = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + k * 1.7);
    c +=
      p_lampL *
      (own.zxy * 0.16 * smoothstep(e, -e, abs(q.x) - 0.066) * smoothstep(e, -e, abs(q.y) - 0.052) +
        own *
          0.3 *
          smoothstep(e, -e, abs(q.x) - 0.08) *
          smoothstep(e, -e, abs(q.y - 0.12) - 0.018));
  }
  if (games > 0) {
    float e = 0.007 + soft;
    c += vec3(0.9, 0.08, 0.4) * p_lampL * 0.45 * (0.007 / e) * exp(-pow((d.y - 0.55) / e, 2.0));
  }
  float hd = smoothstep(0.03, -0.03, length((d - vec2(0.05, -0.02)) * vec2(1.0, 0.8)) - 0.13);
  float sh = smoothstep(0.04, -0.04, length((d - vec2(0.05, -0.55)) * vec2(0.75, 1.0)) - 0.36);
  c *= 1.0 - 0.55 * max(hd, sh);
  return c;
}
vec3 env(vec2 d) {
  return env(d, 0.0);
}
