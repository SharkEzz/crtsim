/* the pyramid of scattered light, read with a blur of a given width in tube units */
uniform sampler2D tP;
uniform float uS, uLv;
vec3 bic(vec2 u, float l) {
  vec2 s = vec2(textureSize(tP, int(l))),
    x = u * s - 0.5,
    f = fract(x);
  x -= f;
  vec2 a = f * f,
    b = a * f,
    w0 = (1.0 - 3.0 * f + 3.0 * a - b) / 6.0,
    w1 = (4.0 - 6.0 * a + 3.0 * b) / 6.0,
    w3 = b / 6.0,
    w2 = 1.0 - w0 - w1 - w3,
    g0 = w0 + w1,
    g1 = w2 + w3;
  vec2 p0 = (x - 0.5 + w1 / g0) / s,
    p1 = (x + 1.5 + w3 / g1) / s;
  return (textureLod(tP, vec2(p0.x, p0.y), l).rgb * g0.x +
    textureLod(tP, vec2(p1.x, p0.y), l).rgb * g1.x) *
    g0.y +
  (textureLod(tP, vec2(p0.x, p1.y), l).rgb * g0.x +
    textureLod(tP, vec2(p1.x, p1.y), l).rgb * g1.x) *
    g1.y;
}
vec3 pyr(vec2 u, float w) {
  float l = clamp(log2(max(w / uS * 0.5, 1.0)) - 0.2, 0.0, uLv - 1.0);
  float i = floor(l);
  return mix(bic(u, i), bic(u, min(i + 1.0, uLv - 1.0)), l - i);
}
