/* The shadow of the case on the desk and the wall, in place of Three's getShadow(): sharp where
   the case touches, softer the further it falls, because the window has a width. How far the
   case is comes from the box around it, a little larger so that the soft edge is found too. */
float softShadow(
  sampler2DShadow map,
  vec2 size,
  float strength,
  float bias,
  float radius,
  vec4 at
) {
  vec3 q = at.xyz / at.w;
  q.z += bias;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0 || q.z > 1.0) return 1.0;
  const vec3 SUN = vec3(-0.5025, 0.6231, 0.603);
  vec3 lo = vec3(uBox.xy - uBox.zw, -uDepth) - 0.3,
    hi = vec3(uBox.xy + uBox.zw, 0.0) + 0.3,
    a = (lo - vW) / SUN,
    b = (hi - vW) / SUN,
    n = min(a, b),
    f = max(a, b);
  float t0 = max(max(n.x, n.y), n.z),
    t1 = min(min(f.x, f.y), f.z);
  /* the shadow camera is six units wide */
  float w = max(radius / size.x, t1 > max(t0, 0.0) ? max(t0, 0.0) * 0.05 / 6.0 : 0.0),
    turn = interleavedGradientNoise(gl_FragCoord.xy) * 6.2832,
    s = 0.0;
  for (int i = 0; i < 16; i++)
    s += texture(map, vec3(q.xy + vogelDiskSample(i, 16, turn) * w, q.z));
  return mix(1.0, s / 16.0, strength);
}
