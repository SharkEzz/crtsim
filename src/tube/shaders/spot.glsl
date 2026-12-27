uniform sampler2D tDec;
uniform float SW, p_svm, p_streak, p_fold, p_skirt;
uniform vec2 uSig;
/* half the length of the halo's kernel, or -1 while there is none; streaking taps (0 when off) */
uniform int uHalo, uStreak;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
/* the line being drawn, from 0 at the top to 1 */
float line;
/* the drive of the three guns, x samples along that line */
vec3 at(float x) {
  return texture(tDec, vec2(x / SW, line)).rgb;
}
vec3 bl(float x, float s) {
  float st = max(1.0, s / 3.6);
  vec3 a = vec3(0);
  float w = 0.0;
  for (int k = -10; k <= 10; k++) {
    float f = float(k) * st;
    float g = exp(-0.5 * f * f / (s * s));
    a += at(x + f) * g;
    w += g;
  }
  return a / w;
}
/* the skirt of the spot: three times as wide, a fraction of the light */
vec3 skirt(float x, float s, vec3 core) {
  if (uHalo < 0) return core;
  float st = max(1.0, s / 3.2);
  vec3 a = vec3(0);
  float w = 0.0;
  for (int k = -uHalo; k <= uHalo; k++) {
    float f = float(k) * st;
    float g = exp(-0.5 * f * f / (s * s));
    a += at(x + f) * g;
    w += g;
  }
  return mix(core, a / w, p_skirt * 0.3);
}
/* what the beam leaves at x on that line, sharp and out of focus */
void spots(float x, out vec3 a, out vec3 b) {
  float x0 = x;
  /* Velocity modulation: where the picture brightens the beam is hurried forward, where it
     darkens it is held back, so what each point shows comes from a little further into the
     dark. Bright shapes lose a fringe on both sides. */
  if (p_svm > 0.0) {
    const vec3 Y = vec3(0.3, 0.59, 0.11);
    x -= p_svm * 2.2 * clamp(dot(at(x + 2.0) - at(x - 2.0), Y), -1.0, 1.0);
  }
  /* streaking: what the line has just shown, fading over a fifth of its length, comes back
     added to what it shows now, or taken from it */
  vec3 tail = vec3(0);
  if (uStreak > 0) {
    float w = 0.0;
    for (int k = 1; k <= uStreak; k++) {
      float g = exp(-float(k) / 9.0);
      tail += at(x0 - float(k) * 9.0) * g;
      w += g;
    }
    tail *= p_streak * 0.6 / w;
  }
  a = max(skirt(x, uSig.x * 3.0, bl(x, uSig.x)) + tail, 0.0);
  b = uSig.y > uSig.x + 1e-4 ? max(skirt(x, uSig.y * 3.0, bl(x, uSig.y)) + tail, 0.0) : a;
}
void main() {
  vec3 a, b;
  line = gl_FragCoord.y / float(textureSize(tDec, 0).y);
  /* Foldover: the vertical output stage runs out of swing before the field ends. The beam
     stops at the fold line, and the lines still to come are drawn going back up, squeezed
     onto those already there. Nothing is drawn below. */
  float ft = 1.0 - 0.36 * p_fold;
  const float SQ = 0.42;
  if (p_fold > 0.0 && line > ft) a = b = vec3(0);
  else {
    spots(gl_FragCoord.x, a, b);
    float back = ft + (ft - line) / SQ;
    if (p_fold > 0.0 && back < 1.0) {
      vec3 a2, b2;
      line = back;
      spots(gl_FragCoord.x, a2, b2);
      /* as many lines in less than half the height: that much brighter */
      a += a2 / SQ;
      b += b2 / SQ;
    }
  }
  o0 = vec4(a, 1);
  o1 = vec4(b, 1);
}
