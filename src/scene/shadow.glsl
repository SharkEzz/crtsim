/* The shadows of the window and of the lamp of the room, in place of Three's getShadow(). On the
   desk, the wall and the things around, a shadow is sharp where it touches what casts it and
   softer the further it falls, because a window and a lamp have a width. How far that is comes
   from the box around the case and those around the things on the desk. */
const vec3 SUN = vec3(-0.5025, 0.6231, 0.603);
uniform vec3 uLampP;
uniform float uLampW, p_sun;
/* the sun through a window with a blind: how much of it gets here */
float blinds() {
  /* seen from the sun: x to the right, y up */
  vec3 X = vec3(0.7683, 0.0, 0.6402),
    Y = cross(SUN, X);
  vec2 q = vec2(dot(vW, X), dot(vW, Y));
  float slat = fract(q.y * 2.6),
    s = smoothstep(0.0, 0.16, slat) * smoothstep(0.62, 0.46, slat);
  /* the tapes that hold the slats, and the frame around them */
  s *= smoothstep(0.03, 0.07, abs(mod(q.x + 1.4, 2.4) - 1.2));
  s *= smoothstep(4.3, 4.2, abs(q.x + 1.4)) * smoothstep(3.0, 2.9, abs(q.y));
  return mix(1.0, 0.02 + 1.35 * s, p_sun);
}
/* where a ray leaves for the light and first meets a box: how far, or -1 */
float into(vec3 p, vec3 d, vec3 lo, vec3 hi) {
  vec3 sd = mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6)));
  vec3 a = (lo - p) / sd,
    b = (hi - p) / sd,
    n = min(a, b),
    f = max(a, b);
  float t = max(n.x, max(n.y, n.z)),
    u = min(f.x, min(f.y, f.z));
  return u > max(t, 0.0)
    ? max(t, 0.0)
    : -1.0;
}
float softShadow(
  sampler2DShadow map,
  vec2 size,
  float strength,
  float bias,
  float radius,
  vec4 at
) {
  /* the lamp is told by its radius: see scene.ts */
  bool lamp = radius < 0.0;
  float lit = !lamp && p_sun > 0.0 ? blinds() : 1.0,
    w = abs(radius) / size.x;
  vec3 q = at.xyz / at.w;
  q.z += bias;
  if (strength <= 0.0 || at.w <= 0.0 || min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0 || q.z > 1.0)
    return lit;
  #if KIND == DESK || KIND == WALL || KIND == PROP
  vec3 l = lamp ? uLampP - vW : SUN,
    sl = mix(l, vec3(1e-6), lessThan(abs(l), vec3(1e-6))),
    lo = vec3(uBox.xy - uBox.zw, -uDepth) - 0.3,
    hi = vec3(uBox.xy + uBox.zw, 0.0) + 0.3,
    n = min((lo - vW) / sl, (hi - vW) / sl);
  float tCase = into(vW, l, lo, hi);
  bool hid = tCase >= 0.0;
  float away = hid ? tCase : 1e6;
  #if KIND != PROP
  for (int i = 0; i < uRests; i++) {
    vec4 a = uRestA[i],
      b = uRestB[i];
    /* in the axes of the thing, which stands turned */
    mat2 m = mat2(b.y, b.z, -b.z, b.y);
    vec3 p = vW - vec3(a.x, uFloor, a.y),
      d = l;
    p.xz = m * p.xz;
    d.xz = m * d.xz;
    float t = into(p, d, vec3(-a.z, -1.0, -a.w) - 0.1, vec3(a.z, b.x, a.w) + 0.1);
    if (t >= 0.0) {
      away = min(away, t);
      hid = true;
    }
  }
  #endif
  /* also right for what stands out of the box, a handle or an antenna, which is as far */
  if (!hid) away = clamp(max(max(n.x, max(n.y, n.z)), 0.0), 0.0, 4.0);
  /* the map of the sun is nine units wide; that of the lamp widens with the distance */
  w = max(
    w,
    lamp
      ? min(away, 0.8) * 0.13 / (1.0 - min(away, 0.8)) / (2.0 * at.w * uLampW)
      : away * 0.05 / 9.0
  );
  /* few reads where only something small can be in the way */
  int taps = hid ? KIND == PROP ? 8 : 14 : 4;
  #else
  int taps = 6;
  #endif
  float turn = interleavedGradientNoise(gl_FragCoord.xy) * 6.2832,
    s = 0.0;
  for (int i = 0; i < taps; i++)
    s += texture(map, vec3(q.xy + vogelDiskSample(i, taps, turn) * w, q.z));
  return lit * mix(1.0, s / float(taps), strength);
}
