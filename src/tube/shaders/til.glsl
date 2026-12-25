/* The strongest blur of what is in front of the focus, by tiles, then around each tile: how far
   bok.glsl has to look for something that spreads over a point. */
uniform sampler2D tIn;
uniform int uN, uStep, uOff;
out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * uStep + uOff,
    n = textureSize(tIn, 0) - 1;
  float m = 0.0;
  for (int j = 0; j < uN; j++)
    for (int i = 0; i < uN; i++)
      m = min(m, texelFetch(tIn, clamp(at + ivec2(i, j), ivec2(0), n), 0).a);
  o = vec4(0, 0, 0, m);
}
