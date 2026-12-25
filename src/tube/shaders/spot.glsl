uniform sampler2D tDec;
uniform float SW;
uniform vec2 uSig;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
vec3 bl(float s) {
  ivec2 q = ivec2(gl_FragCoord.xy);
  float st = max(1.0, s / 3.6);
  vec3 a = vec3(0);
  float w = 0.0;
  for (int k = -10; k <= 10; k++) {
    float f = float(k) * st;
    float g = exp(-0.5 * f * f / (s * s));
    a +=
      texture(
        tDec,
        vec2((gl_FragCoord.x + f) / SW, gl_FragCoord.y / float(textureSize(tDec, 0).y))
      ).rgb *
      g;
    w += g;
  }
  return a / w;
}
void main() {
  o0 = vec4(bl(uSig.x), 1);
  o1 = vec4(bl(uSig.y), 1);
}
