/* How far out of focus the scene is at each point, read in its depth buffer. The blur of a lens
   grows with the difference between one over the distance of the thing and one over that of the
   focus: uLens is that growth, as a radius in pixels, and 0 when the aperture is a pinhole. */
uniform sampler2D tScn, tDep, tMet;
uniform vec2 uZ;
uniform float uLens, uBack, uAim;
/* One over the distance at q. Where there is glass, which slab.frag.glsl marks in the alpha, what
   counts is the phosphor behind it: it seems uBack further. */
float nearness(ivec2 q) {
  float i = uZ.x - uZ.y * texelFetch(tDep, q, 0).r;
  return texelFetch(tScn, q, 0).a < 0.5
    ? i / (1.0 + uBack * i)
    : i;
}
/* radius of the blur at q: above zero behind the focus, below in front of it */
float blurAt(ivec2 q) {
  return uLens * (1.0 / (texelFetch(tMet, ivec2(0), 0).a * uAim + uBack) - nearness(q));
}
