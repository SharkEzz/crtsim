/* The camera in front of the scene: lens, exposure, sensor, then what the display expects. */
uniform sampler2D tScn, tMet;
uniform vec2 uRes;
uniform float uWide, p_bloom, p_vign, p_camGrain, p_ca;
uniform int uFrame;
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texelFetch(tScn, ivec2(gl_FragCoord.xy), 0).rgb;
  if (p_ca > 0.0) {
    /* a lens that does not bring red and blue to the same place */
    vec2 k = (uv - 0.5) * p_ca * 0.006;
    c.r = textureLod(tScn, uv - k, 0.0).r;
    c.b = textureLod(tScn, uv + k, 0.0).b;
  }
  c += pyr(uv, uWide * 0.35) * p_bloom * 0.1 + pyr(uv, uWide * 1.4) * p_bloom * 0.07;
  c *= texelFetch(tMet, ivec2(0), 0).r;
  vec2 vq = uv - 0.5;
  c *= 1.0 - p_vign * dot(vq, vq) * 1.3;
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
