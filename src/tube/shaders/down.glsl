uniform sampler2D tIn;
uniform float uLod;
uniform vec2 uOut;
out vec4 o;
void main() {
  vec2 u = gl_FragCoord.xy / uOut,
    t = 1.0 / vec2(textureSize(tIn, int(uLod)));
  #define T(x, y) textureLod(tIn, u + vec2(x, y) * t, uLod).rgb
  vec3 c = T(0, 0) * 0.125 + (T(-1, -1) + T(1, -1) + T(-1, 1) + T(1, 1)) * 0.125;
  c +=
    (T(-2, 0) + T(2, 0) + T(0, -2) + T(0, 2)) * 0.0625 +
    (T(-2, -2) + T(2, -2) + T(-2, 2) + T(2, 2)) * 0.03125;
  o = vec4(c, 1);
}
