/* The scene at half its size, and in the alpha how blurred each point is, in pixels of this
   size. The nearest of the four points decides, and those unlike it hardly count: the edge of
   what is sharp stays clean. Where that point is itself blurred they do, or its edge would show
   steps. */
uniform float uMax;
out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 2,
    n = textureSize(tScn, 0) - 1;
  vec4 b;
  for (int i = 0; i < 4; i++) b[i] = blurAt(min(at + ivec2(i & 1, i >> 1), n));
  float m = min(min(b.x, b.y), min(b.z, b.w));
  float apart = 0.5 * smoothstep(1.0, 0.3, abs(m));
  vec4 c = vec4(0);
  for (int i = 0; i < 4; i++)
    c +=
      vec4(texelFetch(tScn, min(at + ivec2(i & 1, i >> 1), n), 0).rgb, 1) *
      max(1.0 - apart * (b[i] - m), 0.01);
  o = vec4(c.rgb / c.a, clamp(m * 0.5, -uMax, uMax));
}
