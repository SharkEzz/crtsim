/* What the light meter looks at: the scene at an eighth of its size. Each patch holds the mean
   of its strongest channel (r), the mean of that squared (g) and the mean luminance (b). The
   strongest channel, not luminance: a red phosphor dot clips long before it looks bright. */
uniform sampler2D tScn;
out vec4 o;
void main() {
  ivec2 n = textureSize(tScn, 0) - 1,
    at = ivec2(gl_FragCoord.xy) * 8;
  vec3 s = vec3(0);
  for (int j = 0; j < 8; j++)
    for (int i = 0; i < 8; i++) {
      vec3 c = texelFetch(tScn, min(at + ivec2(i, j), n), 0).rgb;
      float v = max(c.r, max(c.g, c.b));
      s += vec3(v, v * v, dot(c, vec3(0.23, 0.69, 0.08)));
    }
  o = vec4(min(s / 64.0, 6e4), 1);
}
