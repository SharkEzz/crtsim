/* The faceplate: the picture the tube has drawn, flat and seen from the front, through a glass
   that bulges and has its thickness, and the room reflected in it. */
uniform sampler2D tScn;
uniform vec2 uRes, uC;
uniform float uS, uDof, uSoft, p_reflect, p_thick;
uniform vec3 uAmb3, uEye;
in vec3 vP;
out vec4 o;
float zGlass(vec2 p) {
  return -0.045 - 0.5 * (p_curveX * 0.56 * p.x * p.x + p_curveY * p.y * p.y);
}
void main() {
  vec3 rd = normalize(vP - uEye),
    p = vP;
  /* the mesh has flat faces: bring the point onto the true curve */
  if (abs(rd.z) > 1e-3)
    for (int i = 0; i < 3; i++) p += rd * clamp((zGlass(p.xy) - p.z) / rd.z, -0.15, 0.15);
  vec3 n = normalize(vec3(p_curveX * 0.56 * p.x, p_curveY * p.y, 1.0));
  /* etched glass: fine bumps, a fifth and half a millimetre wide, that break up the reflection and
     make the picture sparkle. From afar the levels of the noise average them out. */
  vec2 g = vec2(0);
  if (p_matte > 0.0) {
    vec2 at = p.xy * 4.1,
      wide = p.xy * 1.7 + 0.31;
    g =
      p_matte *
      (vec2(texture(tNoise, at).g, texture(tNoise, at + 0.37).g) -
        0.5 +
        0.6 * (vec2(texture(tNoise, wide).g, texture(tNoise, wide + 0.37).g) - 0.5));
  }
  /* the ray bends as it enters and reaches the phosphor a little further on. Tube.toTube()
     follows the same path for the mouse: keep the two alike. */
  vec3 rr = refract(rd, normalize(n + vec3(g * 0.03, 0.0)), 0.6667);
  vec2 q = (p + rr * (p_thick / MM / max(0.25, -dot(rr, n)))).xy;
  vec3 c = texture(tScn, ((q - uC) / uS + 0.5 * uRes) / uRes).rgb;
  /* past the edge of the phosphor: the dark inside of the tube */
  c *= smoothstep(0.004, -0.01, glassD(surf(q)));
  c *= 1.0 + 0.16 * (g.x + g.y);
  if (p_reflect > 0.0) {
    vec3 rf = reflect(rd, normalize(n + vec3(g * 0.1, 0.0)));
    float fr = 0.04 + 0.96 * pow(clamp(1.0 - max(0.0, dot(-rd, n)), 0.0, 1.0), 5.0);
    vec3 room = env(rf.xy / max(rf.z, 0.2) * 0.85, uSoft);
    if (p_smudge > 0.0) room = greasy(room, smudge(surf(p.xy), uDof));
    c += room * fr * 5.0 * p_reflect * (1.0 - 0.35 * p_matte) * uAmb3;
  }
  /* the alpha says that this is glass: see focus.glsl */
  o = vec4(max(c, 0.0), 0);
}
