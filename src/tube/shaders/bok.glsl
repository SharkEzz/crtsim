/* The disc of light that a lens makes of each point out of focus, at half the size of the picture.
   Behind and in front of the focus are kept apart: what is sharp hides the blur behind it, and what
   is in front spreads over what is sharp.
   o0: behind, o1: in front; both multiplied by their alpha, how much they cover */
uniform sampler2D tHalf, tTil;
uniform vec2 uRes, uTile;
uniform int uTaps;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
/* as many points as the disc needs, up to uTaps, and none without a blur: the loops must cost
   nothing then */
int taps(float r) {
  return r > 0.2
    ? min(uTaps, 8 + int(3.0 * r * r))
    : 0;
}
/* a sunflower: point i of n, spread evenly over a disc */
vec2 leaf(int i, int n) {
  float a = float(i) * 2.399963;
  return sqrt((float(i) + 0.5) / float(n)) * vec2(cos(a), sin(a));
}
/* between two points of the disc, a smaller copy of the scene fills in */
float gap(float r, int n) {
  return clamp(log2(r * 1.6 / sqrt(float(max(n, 1)))), 0.0, 3.0);
}
/* how much of the light of a point, spread over a disc of radius r, falls on one d away */
float give(float r, float d) {
  return clamp(r - d + 1.0, 0.0, 1.0) / (r * r + r + 0.333);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 c = texelFetch(tHalf, ivec2(gl_FragCoord.xy), 0);
  /* behind: only what is behind too, and blurred enough to reach here */
  int n = taps(c.a);
  /* a little more than the points of this size are apart, or their steps would show */
  float r = max(c.a, 1.2);
  float l = gap(r, n);
  vec4 s = vec4(c.rgb, 1) * 0.5 * give(r, 0.0);
  for (int i = 0; i < n; i++) {
    vec2 d = leaf(i, n);
    vec4 t = textureLod(tHalf, uv + d * r / uRes, l);
    s += vec4(t.rgb, 1) * give(min(t.a, r), length(d) * r) * smoothstep(0.0, 0.4, t.a);
  }
  o0 = n > 0 ? vec4(s.rgb / s.a, 1) : vec4(0);
  /* in front: each point spreads its light over its own disc, so gives less of it here */
  r = -textureLod(tTil, gl_FragCoord.xy / uTile, 0.0).a;
  n = taps(r);
  r += 1.0;
  l = gap(r, n);
  s = vec4(0);
  for (int i = 0; i < n; i++) {
    vec2 d = leaf(i, n);
    vec4 t = textureLod(tHalf, uv + d * r / uRes, l);
    float q = max(-t.a, 0.0);
    s += vec4(t.rgb, 1) * give(q, length(d) * r) * smoothstep(0.25, 0.75, q);
  }
  float a = n > 0 ? min(1.0, s.a * r * r / float(n) * 1.15) : 0.0;
  o1 = vec4(s.rgb / max(s.a, 1e-6) * a, a);
}
