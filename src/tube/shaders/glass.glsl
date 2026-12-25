/* Faceplate: a doubly curved surface seen in perspective. Returns arc-length coords on the glass. */
uniform float p_curveX, p_curveY, p_corner;
vec2 surf0(vec2 p) {
  float z = 0.5 * (p_curveX * p.x * p.x * 0.56 + p_curveY * p.y * p.y);
  vec2 X = p * (1.0 + z * 0.3);
  return X *
  (1.0 +
    0.16 *
      vec2(
        p_curveX * p_curveX * X.x * X.x * 0.56 + p_curveY * X.y * X.y * 0.5,
        p_curveY * p_curveY * X.y * X.y + p_curveX * X.x * X.x * 0.5
      ));
}
vec2 surf(vec2 p) {
  return surf0(p) * vec2(A / surf0(vec2(A, 0.0)).x, 1.0 / surf0(vec2(0.0, 1.0)).y);
}
float glassD(vec2 r) {
  return sdR(r, vec2(A, 1.0), p_corner);
}
/* how far past its edge the glass is still drawn, for the filters that read next to it */
#define EDGE (0.004 + 2.0 * uS)
