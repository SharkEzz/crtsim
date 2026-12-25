uniform sampler2D tSrc;
uniform float N,
  SW,
  uCyc,
  p_ghost,
  p_ghostD,
  uNoise,
  p_herr,
  uTime,
  uPar,
  uPal,
  p_tape,
  p_track,
  p_drop;
uniform int uFrame;
out vec4 o;
vec3 yiq(vec3 c) {
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
}
float sig(float x, float l) {
  if (x < 0.0 || x > 1.0) return 0.0;
  vec3 q = yiq(texture(tSrc, vec2(x, (l + 0.5) / N)).rgb);
  float ph = TAU * (x * uCyc + 0.5 * l + 0.5 * uPar);
  return q.x + q.y * cos(ph) + (uPal > 0.5 && mod(l, 2.0) > 0.5 ? -1.0 : 1.0) * q.z * sin(ph);
}
void main() {
  float l = floor(gl_FragCoord.y),
    x = gl_FragCoord.x / SW;
  float s = sig(x, l);
  if (p_ghost > 0.0)
    s =
      s * (1.0 - 0.25 * p_ghost) +
      p_ghost * (0.55 * sig(x - p_ghostD, l) - 0.22 * sig(x - p_ghostD * 2.3, l));
  s +=
    p_herr *
    0.22 *
    sin(TAU * (x * 61.3 + l * 0.37 + uTime * 7.1) + 2.0 * sin(uTime * 1.7 + l * 0.02));
  int xi = int(gl_FragCoord.x),
    li = int(l);
  vec3 n = h3(xi, li, uFrame),
    n2 = h3(xi / 2, li, uFrame + 77);
  s += uNoise * (gs(n) * 0.55 + gs(n2) * 0.75);
  vec3 im = h3(xi / 9, li, uFrame * 3 + 1);
  if (im.x > 1.0 - uNoise * uNoise * 0.02) s += (im.y - 0.3) * 1.6 * uNoise;
  /* video tape: streaky luma noise, a mistracked band, oxide dropouts */
  if (p_tape > 0.0) {
    s += p_tape * (gs(h3(xi / 26, li, uFrame + 5)) * 0.075 + gs(h3(xi / 5, li, uFrame + 9)) * 0.07);
  }
  if (p_track > 0.0) {
    float v = l / N,
      c = fract(0.8 + 0.1 * sin(uTime * 0.6) + 0.05 * sin(uTime * 1.7)),
      b =
        smoothstep(0.085 * p_track + 0.03, 0.0, abs(v - c)) +
        smoothstep(0.03, 0.0, abs(v - c + 0.33)) * 0.6 * p_track;
    float g = h3(xi / 3, li, uFrame + 21).x;
    s = mix(
      s,
      step(0.52, g) *
        (0.35 + 1.1 * h3(xi / 14, li, uFrame + 3).y) *
        step(0.3, h3(xi / 90, li, uFrame + 4).x),
      clamp(b * p_track * 1.3, 0.0, 0.95)
    );
  }
  if (p_drop > 0.0) {
    for (int k = 0; k < 2; k++) {
      vec3 d = h3(li, uFrame * 2 + k, 41);
      if (d.x < p_drop * p_drop * 0.035) {
        float t = (x - d.y) / (0.02 + 0.16 * d.z);
        if (t > 0.0 && t < 1.0) s = mix(s, 1.15 * (1.0 - t) + 0.1 * n.x, 0.92);
      }
    }
  }
  o = vec4(s, 0, 0, 1);
}
