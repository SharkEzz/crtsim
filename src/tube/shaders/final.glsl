/* The picture as it leaves the glass, flat and seen from the front, before any camera: light from
   the phosphor, scattered in the glass, and what lies on it. Linear Display P3, no exposure yet.
   The scene in volume lays it on the faceplate (slab.frag.glsl). */
uniform sampler2D tL, tMarks, tAux, tHal;
uniform vec2 uRes, uC;
uniform float uAmb, uBack, p_halo, p_haloR, p_tint;
uniform vec3 uAvg, uRoom;
out vec4 o;
/* what the phosphor layer sends back of the light that falls on it */
const vec3 PHOSPHOR = vec3(0.36, 0.385, 0.33);
void main() {
  vec2 uv = gl_FragCoord.xy / uRes,
    p = (gl_FragCoord.xy - 0.5 * uRes) * uS + uC;
  float dG = glassD(surf(p));
  o = vec4(0, 0, 0, 1);
  if (dG > EDGE) return;
  vec4 marks = texelFetch(tMarks, ivec2(gl_FragCoord.xy), 0),
    ax = texelFetch(tAux, ivec2(gl_FragCoord.xy), 0);
  vec3 amb = uAmb * uRoom + uAvg * 0.02;
  vec3 c;
  vec2 u2 = uv + vec2(ax.z, -ax.z * 0.7) / uS / uRes;
  vec4 e4 = texture(tL, u2);
  vec3 em = e4.rgb;
  /* how well this spot of the screen sends light back: against the average, then in all */
  float rel = e4.a,
    back = rel * uBack;
  vec3 h1_ = pyr(u2, p_haloR / MM),
    h2_ = pyr(u2, p_haloR * 3.2 / MM);
  vec3 vl = pyr(uv, 0.55);
  float h = p_halo;
  /* scattered light only shows where there is phosphor to scatter it again */
  c = em * (1.0 - h * 0.75) + (h1_ * 0.72 + h2_ * 0.38) * h * rel + vl * h * 0.035;
  /* the ring of light sent back by the front of the glass, which it crosses three more times
     than the picture does */
  c +=
    (texture(tHal, u2).rgb + vl * 0.15) * (h * 2.3 * PHOSPHOR.g * p_tint * p_tint * p_tint * back);
  float sm = clamp(ax.w, 0.0, 1.0);
  c = mix(c, h1_ * 0.55 + h2_ * 0.35, sm * 0.45);
  c *= p_tint * 1.75;
  c *= 1.0 - 0.6 * ax.y;
  c += ax.y * (h2_ * 0.6 + h1_ * 0.45);
  c += ax.x * (amb * 0.42 + h2_ * 0.2 + vl * 0.12);
  c *= 1.0 - 0.25 * min(ax.x, 1.0);
  /* the unlit screen: pale phosphor powder seen through the glass, twice */
  vec2 n = vec2(p_curveX * 0.56 * p.x, p_curveY * p.y);
  vec3 body =
    PHOSPHOR *
    (back *
      p_tint *
      p_tint *
      (0.55 + 0.35 * dot(normalize(vec3(-n, 1.0)), normalize(vec3(-0.3, 0.6, 0.7)))) *
      mix(0.45, 1.0, smoothstep(0.0, -0.07, dG)));
  c += (marks.rgb + body) * amb;
  o = vec4(max(c, 0.0), 1);
}
