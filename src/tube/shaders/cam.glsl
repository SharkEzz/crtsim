/* The camera in front of the scene: lens, exposure, sensor, then what the display expects. */
uniform sampler2D tFar, tNear;
uniform vec2 uRes;
uniform float uWide, p_bloom, uVign, p_camGrain, p_ca;
uniform vec3 uShake, uWB;
uniform mat3 uFlat;
uniform int uFrame;
out vec4 o;
/* the scene through the lens: sharp at the distance of the focus, blurred elsewhere */
vec3 scene(vec2 uv) {
  vec3 c = textureLod(tScn, uv, 0.0).rgb;
  if (uLens > 0.0) {
    vec4 f = texture(tFar, uv),
      n = texture(tNear, uv);
    float b = blurAt(ivec2(clamp(uv, 0.0, 0.9999) * uRes));
    c = mix(c, f.rgb / max(f.a, 1e-3), smoothstep(0.5, 1.5, b) * smoothstep(0.0, 0.2, f.a));
    c = c * (1.0 - n.a) + n.rgb;
  }
  return c;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  if (uShake != vec3(0)) {
    /* a camera held in the hand: the frame slides and tilts, a little tighter than the scene
       so that its edges never show */
    vec2 d = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 0.965;
    d = mat2(cos(uShake.z), sin(uShake.z), -sin(uShake.z), cos(uShake.z)) * d;
    uv = 0.5 + d / vec2(uRes.x / uRes.y, 1.0) + uShake.xy;
  }
  vec3 c = scene(uv);
  if (p_ca > 0.0) {
    /* a lens that does not bring red and blue to the same place */
    vec2 k = (uv - 0.5) * p_ca * 0.006;
    c.r = scene(uv - k).r;
    c.b = scene(uv + k).b;
  }
  /* the light the lens scatters, read in the flat picture */
  if (p_bloom > 0.0) {
    vec3 at = uFlat * vec3(uv, 1);
    vec2 fl = at.xy / max(at.z, 1e-3);
    c += pyr(fl, uWide * 0.35) * p_bloom * 0.1 + pyr(fl, uWide * 1.4) * p_bloom * 0.07;
  }
  c *= texelFetch(tMet, ivec2(0), 0).r * uWB;
  vec2 vq = gl_FragCoord.xy / uRes - 0.5;
  c *= 1.0 - uVign * dot(vq, vq) * 1.3;
  /* sensor: a little of each channel leaks into the others, so a colour far past clipping
     ends up white rather than a flat primary. Undone afterwards, which leaves midtones alone. */
  const float XT = 0.12;
  vec3 s = c * (1.0 - XT) + (c.r + c.g + c.b) * (XT / 3.0);
  /* shoulder: linear to 0.6, then a film-like roll-off */
  s = mix(s, 0.6 + 0.4 * (1.0 - exp(-(s - 0.6) / 0.4)), step(0.6, s));
  c = max((s - (s.r + s.g + s.b) * (XT / 3.0)) / (1.0 - XT), 0.0);
  /* photon noise grows with the square root of the light; part of it is colour noise */
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec3 h = h3(q.x, q.y, uFrame),
    g = h3(q.x, q.y, uFrame + 311);
  vec3 n = mix(vec3(h.x + g.x - 1.0), h + g - 1.0, 0.45);
  c += n * p_camGrain * 0.11 * sqrt(c + 0.004);
  #ifdef SRGB
  c =
    mat3(
       1.2249, -0.042 , -0.0197,
      -0.2247,  1.0419, -0.0786,
       0.0   ,  0.0   ,  1.0979
    ) *
    c;
  #endif
  c = clamp(c, 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41667)) - 0.055, step(0.0031308, c));
  c += (h.y + g.z - 1.0) / 255.0;
  o = vec4(c, 1);
}
