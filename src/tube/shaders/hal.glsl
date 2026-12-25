/* Halation ring. Light that meets the front of the glass past the critical angle all comes
   back, and lands on the phosphor no nearer than 1.8 thicknesses from where it left: a ring,
   sharp inside, with a long tail. The three circles hold a third, then 30 % and 22 % of that
   light. Smooth enough to be drawn at a quarter of the size. */
uniform sampler2D tP;
uniform vec2 uRes, uOut;
uniform float uS, uLv, p_thick;
out vec4 o;
vec3 soft(vec2 u, float w) {
  return textureLod(tP, u, clamp(log2(max(w / uS * 0.5, 1.0)) - 0.2, 0.0, uLv - 1.0)).rgb;
}
void main() {
  vec2 u = gl_FragCoord.xy / uOut;
  float r0 = 1.79 * p_thick / MM;
  vec2 k = r0 / (uS * uRes);
  vec3 a = vec3(0),
    b = vec3(0),
    c = vec3(0);
  for (int i = 0; i < 20; i++) {
    float t = TAU * (float(i) + 0.5) / 20.0;
    a += soft(u + vec2(cos(t), sin(t)) * 1.2 * k, 0.3 * r0);
  }
  for (int i = 0; i < 12; i++) {
    float t = TAU * float(i) / 12.0;
    b += soft(u + vec2(cos(t), sin(t)) * 1.8 * k, 0.7 * r0);
  }
  for (int i = 0; i < 8; i++) {
    float t = TAU * (float(i) + 0.5) / 8.0;
    c += soft(u + vec2(cos(t), sin(t)) * 2.9 * k, 1.5 * r0);
  }
  o = vec4(a * (0.33 / 20.0) + b * (0.3 / 12.0) + c * (0.22 / 8.0), 1);
}
