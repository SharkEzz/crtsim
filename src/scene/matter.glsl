/* What Three's own material does not know: the grain of each surface, dust, how much of the room
   a point sees, and the light of the picture. scene.ts puts this in front of the shader Three
   writes for a MeshStandardMaterial, with KIND saying which surface it is, and calls:
     surface()   the colour, the roughness and the relief of the surface
     picture()   the light the screen, the lamp and the strip behind the case send to it
     openness()  how much of the room's light gets to it */
#define PLASTIC 0
#define TRIM 1
#define BEZEL 2
#define DESK 3
#define WALL 4
#define METAL 5
varying vec3 vW, vWN;
uniform sampler2D tNoise;
uniform vec2 uRes, uC;
uniform vec3 uAvg, uBias, uLed, uLedP, uOut;
uniform vec4 uBox;
uniform float uDepth, uFloor, uWood, uDesk, uPanel, p_bezel, p_dust, p_yellow;
float nz(vec2 p) {
  return texture(tNoise, p).r;
}
float fb(vec2 p) {
  return nz(p) * 0.5 + nz(p * 2.1 + 0.3) * 0.27 + nz(p * 4.3 + 0.7) * 0.15 + nz(p * 9.1) * 0.08;
}
/* only the wide shapes of the noise */
float calm(vec2 p) {
  return textureLod(tNoise, p, 4.0).r;
}
vec2 flatUV(vec2 p) {
  return ((p - uC) / uS + 0.5 * uRes) / uRes;
}
/* the picture around p, blurred over w. Where the tube has drawn nothing, close up, its average */
vec3 seen(vec2 p, float w) {
  vec2 u = flatUV(p),
    e = max(-u, u - 1.0);
  return mix(pyr(clamp(u, 0.0, 1.0), w), uAvg, smoothstep(0.0, 0.3, max(e.x, e.y)));
}
/* the same for wide patches, at the price of a single read */
vec3 patchOf(vec2 p, float w) {
  vec2 u = flatUV(p),
    e = max(-u, u - 1.0);
  return mix(
    textureLod(tP, clamp(u, 0.0, 1.0), clamp(log2(max(w / uS * 0.5, 1.0)), 0.0, uLv - 1.0)).rgb,
    uAvg,
    smoothstep(0.0, 0.3, max(e.x, e.y))
  );
}
/* distance to the case, as a plain box */
float caseD(vec3 p) {
  vec3 q = abs(p - vec3(uBox.xy, -0.5 * uDepth)) - vec3(uBox.zw, 0.5 * uDepth) + 0.06;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - 0.06;
}
/* the two axes that lie in the face n looks out of */
void axes(vec3 n, out vec3 u, out vec3 v) {
  vec3 a = abs(n);
  u = a.x > max(a.y, a.z) ? vec3(0, 0, 1) : vec3(1, 0, 0);
  v = a.y > max(a.x, a.z) ? vec3(0, 0, 1) : vec3(0, 1, 0);
}
/* Grain along x: the slow figure of a sawn board, its rings, drawn out into fine lines, and the
   pores, which are short dark strokes. x: how dark, y: how deep the pores are. */
vec2 wood(vec2 p) {
  float bend = calm(vec2(p.x * 0.017, p.y * 0.05)) + 0.3 * calm(vec2(p.x * 0.03 + 0.4, p.y * 0.13)),
    ring = fract(p.y * 0.9 + bend * 5.0),
    streak = nz(vec2(p.x * 0.012, p.y * 0.55 + bend * 0.12)),
    fine = nz(vec2(p.x * 0.035, p.y * 2.7)),
    pore = smoothstep(0.62, 0.8, nz(vec2(p.x * 0.16, p.y * 6.1)));
  /* each ring darkens slowly, then stops at once */
  ring = ring * ring * smoothstep(1.0, 0.86, ring);
  return vec2(clamp(0.42 * streak + 0.3 * fine + 0.42 * ring + 0.12 * bend, 0.0, 1.0), pore);
}
void surface(inout vec3 alb, inout float rough, inout float metal, inout vec3 bump) {
  vec3 n = normalize(vWN),
    U,
    V;
  axes(n, U, V);
  vec2 p = vec2(dot(vW, U), dot(vW, V));
  /* relief finer than a pixel only shimmers */
  float foot = max(length(dFdx(vW)), length(dFdy(vW))),
    near = smoothstep(0.012, 0.0025, foot);
  #if KIND == PLASTIC || KIND == TRIM || KIND == BEZEL
  float isWood = KIND == PLASTIC ? uWood : 0.0;
  if (isWood > 0.5) {
    vec2 g = wood(p * 1.35 + 0.37);
    alb *= mix(1.5, 0.38, g.x) * (1.0 - 0.35 * g.y * near);
    /* varnish: smooth, a little less over the pores */
    rough = 0.3 + 0.18 * g.x + 0.2 * g.y;
  } else {
    alb *= 0.94 + 0.12 * fb(p * 0.23);
    /* the texture of the mould */
    vec3 h = vec3(
      texture(tNoise, p * 5.1).g,
      texture(tNoise, p * 5.1 + vec2(0.005, 0.0)).g,
      texture(tNoise, p * 5.1 + vec2(0.0, 0.005)).g
    );
    bump += (U * (h.x - h.y) + V * (h.x - h.z)) * 0.6 * near;
    /* years of sun and hands */
    alb *= 1.0 - p_yellow * 0.35 * smoothstep(0.45, 0.7, fb(p * 0.5));
    rough += 0.14 * (fb(p * 0.7) - 0.5) + 0.12 * p_yellow;
  }
  #elif KIND == DESK
  if (uDesk < 0.5) {
    vec2 g = wood(p * 0.8);
    alb *= mix(1.45, 0.25, g.x) * (1.0 - 0.45 * g.y * near);
    rough = 0.34 + 0.22 * g.x + 0.2 * g.y;
  } else if (uDesk < 1.5) {
    alb *= 0.9 + 0.2 * fb(p * 0.6);
    rough = 0.28 + 0.16 * fb(p * 0.45);
  } else if (uDesk < 2.5) {
    alb *= 0.95 + 0.1 * fb(p * 1.3);
    rough = 0.36 + 0.08 * fb(p * 0.8);
  } else {
    float s = nz(vec2(p.x * 0.02, p.y * 6.0));
    alb *= 1.0 + 0.6 * s;
    rough = 0.34 + 0.15 * s;
    metal = 0.45;
    bump += V * (s - 0.5) * 0.12 * near;
  }
  #elif KIND == WALL
  vec2 w = p - vec2(-2.6, uFloor + 3.7);
  alb *= (0.93 + 0.14 * fb(p * 0.4)) * (0.5 + 1.3 * exp(-dot(w, w) * 0.1));
  /* the stipple a paint roller leaves */
  bump +=
    (U * (nz(p * 1.9) - nz(p * 1.9 + vec2(0.006, 0.0))) +
      V * (nz(p * 1.9) - nz(p * 1.9 + vec2(0.0, 0.006)))) *
    0.9 *
    near;
  #elif KIND == METAL
  rough += 0.12 * (fb(p * 1.7) - 0.5);
  #endif
  #if KIND != WALL && KIND != METAL
  /* dust settles on what looks up */
  float dust =
    p_dust *
    smoothstep(0.55, 0.97, n.y) *
    (0.35 + 0.9 * fb(vW.xz * 0.9)) *
    (KIND == DESK
      ? 0.3
      : 0.75);
  alb = mix(alb, vec3(0.3, 0.28, 0.25), min(dust, 0.8));
  rough = mix(rough, 0.95, min(dust * 1.4, 0.9));
  #endif
  rough = clamp(rough, 0.08, 1.0);
}
float openness(vec3 n) {
  #if KIND == BEZEL
  /* deep in the bezel, less of the room is in sight */
  float dG = max(glassD(surf(vW.xy)), 0.0),
    dB = min(sdR(vW.xy, uOut.xy, uOut.z), 0.0);
  return mix(0.3, 1.0, clamp(dG / max(dG - dB, 1e-4), 0.0, 1.0));
  #elif KIND == DESK || KIND == WALL || KIND == TRIM
  float a = 0.0,
    k = 0.42,
    h = 0.07;
  for (int i = 0; i < 4; i++) {
    a += clamp(1.0 - caseD(vW + n * h) / h, 0.0, 1.0) * k;
    h *= 2.1;
    k *= 0.72;
  }
  #if KIND == TRIM
  /* knobs and buttons stand on the front itself */
  a *= step(vWN.z, 0.5) * step(vW.y, uBox.y - uBox.w);
  #endif
  return clamp(1.0 - a, 0.04, 1.0);
  #else
  /* the desk hides the room from what is just above it */
  return mix(1.0, 0.55, smoothstep(0.7, 0.0, vW.y - uFloor) * smoothstep(0.3, -0.6, n.y));
  #endif
}
/* light of the tube: alb is what the surface scatters, f0 and rough how it shines */
vec3 picture(vec3 alb, float rough, vec3 n, vec3 view) {
  vec3 c = vec3(0);
  #if KIND == BEZEL || KIND == METAL
  float dG = glassD(surf(vW.xy));
  if (vW.z > -0.6 && dG > -0.02 && dG < 0.9) {
    dG = max(dG, 0.0);
    vec2 e = vec2(0.004, 0.0),
      gn = normalize(
        vec2(
          glassD(surf(vW.xy + e)) - glassD(surf(vW.xy - e)),
          glassD(surf(vW.xy + e.yx)) - glassD(surf(vW.xy - e.yx))
        ) +
          1e-6
      );
    /* the picture next to this point: scattered by the plastic, and mirrored in it */
    vec3 wide = seen(vW.xy - gn * (dG + 0.14), 0.3 + dG),
      sharp = seen(vW.xy - gn * (2.0 * dG + 0.015), 0.01 + dG * (0.3 + rough));
    #if KIND == BEZEL
    c += wide * alb * 0.9 * exp(-dG * 3.0) + (wide * 0.1 + sharp * 0.3) * exp(-dG * 7.0);
    #else
    c += (wide + sharp) * alb * 0.35 * exp(-dG * 3.0);
    #endif
  }
  #elif KIND == DESK
  /* six patches of the picture, each a small lamp of its own colour */
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 3; i++) {
      vec2 at = vec2((float(i) - 1.0) * 0.86, float(j) - 0.5);
      vec3 l = vec3(at, -0.06) - vW;
      float d2 = dot(l, l),
        d = sqrt(d2);
      c +=
        patchOf(at, 0.9) *
        alb *
        (0.52 * clamp(-l.z / d + 0.05, 0.0, 1.0) * max(dot(n, l) / d, 0.0) / (3.1416 * d2 + 0.9));
    }
  /* and the picture mirrored in the desk, blurred more the further it stands */
  vec3 r = reflect(view, n);
  if (r.z < -0.02 && vW.z > -0.05) {
    float t = (-0.06 - vW.z) / r.z,
      w = t * (0.12 + rough * 0.75);
    vec2 q = vW.xy + r.xy * t;
    float in_ = smoothstep(w * 0.6 + 0.02, -w * 0.6 - 0.02, sdR(q, vec2(1.33, 1.0), 0.1)),
      fr = 0.04 + 0.96 * pow(1.0 - max(dot(-view, n), 0.0), 5.0) * (1.0 - rough);
    c += seen(clamp(q, vec2(-1.2, -0.9), vec2(1.2, 0.9)), 0.03 + w) * in_ * fr * 1.6;
  }
  #endif
  c *= p_bezel;
  #if KIND == WALL || KIND == DESK
  /* the strip of light behind the case */
  float dW = max(sdR(vW.xy - uBox.xy, uBox.zw, 0.085), 0.0);
  c +=
    uBias *
    alb *
    9.0 *
    (0.62 * exp(-dW * 2.1) + 0.2 * exp(-dW * 0.55)) *
    (KIND == WALL
      ? 1.0
      : 0.6 * smoothstep(-0.8, -3.2, vW.z));
  #endif
  #if KIND == PLASTIC || KIND == TRIM
  /* the glow of the power lamp on what surrounds it */
  if (vW.z > -0.1) {
    vec3 l = uLedP - vW;
    float d2 = dot(l.xy, l.xy);
    c += uLed * (0.05 * exp(-d2 * 900.0) + 0.006 * exp(-d2 * 60.0)) * (0.4 + alb);
  }
  #endif
  return c;
}
