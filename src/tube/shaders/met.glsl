/* The light meter and the focus: one pixel, eased toward what the scene asks for.
   r exposure, g level of the highlights, b mean level, a distance of the focus, 0 until it holds a
   reading. That distance is a part of the one the camera is at, to stay right while it moves in;
   the phosphor counts as being where the glass is. */
uniform sampler2D tMtr, tPrev;
uniform float uLvM, uExp, uDt, uPeakT, p_ae;
uniform vec2 uRes;
out vec4 o;
void main() {
  /* centre-weighted, read from a mipmap about ten texels wide */
  float l = max(uLvM - 4.0, 0.0),
    sv = 0.0,
    sq = 0.0,
    sy = 0.0,
    sw = 0.0;
  for (int j = 0; j < 6; j++)
    for (int i = 0; i < 8; i++) {
      vec2 u = (vec2(i, j) + 0.5) / vec2(8.0, 6.0),
        d = u - 0.5;
      float w = exp(-dot(d, d) * 5.0);
      vec3 t = textureLod(tMtr, u, l).rgb;
      sv += w * t.r;
      sq += w * t.g;
      sy += w * t.b;
      sw += w;
    }
  float mean = sy / sw;
  /* mean of squares over mean: the level of the bright parts, however little room they take.
     uPeakT takes out what a rolling beam adds, since the eye averages that over time. */
  float hi = max(sq / max(sv, 1e-6) / uPeakT, 1e-4);
  vec4 prev = texelFetch(tPrev, ivec2(0), 0);
  /* focus on what is in the middle of the picture; skip depth when DoF is off */
  float at =
    uLens > 0.0
      ? (1.0 / nearness(ivec2(uRes * 0.5)) - uBack) / uAim
      : prev.a > 0.0
        ? prev.a
        : 1.0;
  if (prev.a > 0.0) {
    float k = 1.0 - exp(-uDt / 0.25);
    hi = exp(mix(log(max(prev.g, 1e-4)), log(hi), k));
    mean = mix(prev.b, mean, k);
    at = mix(prev.a, at, 1.0 - exp(-uDt / 0.12));
  }
  /* 0.65 is where the highlights of a bright picture sit: there, auto and manual agree */
  float e = uExp * pow(clamp(hi / 0.65, 0.125, 8.0), -p_ae);
  o = vec4(e, hi, mean, max(at, 1e-3));
}
