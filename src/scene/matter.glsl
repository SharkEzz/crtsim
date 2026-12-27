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
#define PROP 6
varying vec3 vW, vWN;
/* where a printed picture falls; on a light, its face from -1 to 1 */
varying vec2 vP;
uniform sampler2D tNoise;
uniform vec2 uRes, uC;
uniform vec3 uAvg, uBias, uLed, uLedP, uOut;
uniform vec4 uBox;
uniform float uDepth, uFloor, uWood, uDesk, uPanel, p_bezel, p_dust, p_yellow, p_tint;
/* the things on the desk: middle and half size on it; height, cosine and sine of its turn, radius
   of the corners. Then the lines of light, from one end to the other. */
uniform vec4 uRestA[8], uRestB[8], uGlowA[2], uGlowB[2], uGlowC[2];
/* the lights of the modem, then those of the tower, and their colour now */
uniform vec3 uDotP[10], uDotC[10];
uniform int uRests, uGlows, uDots, uDecor;
#if defined(DIODE) || defined(SEGMENT)
/* the colour of this light now, and that of the display */
uniform vec3 uOwn, uBarC;
/* The chip shines from the bottom of a cloudy epoxy: bright over it, dimmer towards the rim, and
   it seems to move under the face when seen from the side. The camera sees its middle paler. */
vec3 chip(vec3 view) {
  #ifdef SEGMENT
  /* a bar of the display guides the light of its chip to both ends; dark, it still catches some
     of what its neighbours scatter */
  return uOwn * (0.3 + 0.9 * exp(-dot(vP, vP * vec2(0.9, 0.9)))) + uBarC * 0.02;
  #endif
  vec2 q = vP + 0.45 * view.xy / max(-view.z, 0.3);
  float r = dot(q, q * vec2(1.0, 0.8));
  return uOwn * (0.26 + 1.35 * exp(-r * 2.3)) +
  max(uOwn.r, max(uOwn.g, uOwn.b)) * 0.14 * exp(-r * 5.0);
}
#endif
#ifdef FILTER
/* The red filter of the display: its size, the bars before it, each from one end to the other
   from its top left corner, how much of their light each gives, and that light. */
uniform vec2 uPane;
uniform vec4 uBar[14];
uniform float uBarK[14];
uniform vec3 uBarC;
#endif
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
    rough = 0.25 + 0.2 * g.x + 0.2 * g.y;
  } else if (uDesk < 1.5) {
    alb *= 0.9 + 0.2 * fb(p * 0.6);
    rough = 0.2 + 0.14 * fb(p * 0.45);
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
  #elif KIND == PROP
  rough += 0.12 * (fb(p * 0.8 + 0.2) - 0.5);
  #ifdef DIODE
  /* off, the light of the room comes back from its rim more than from its depth */
  alb *= 0.6 + 0.6 * min(dot(vP, vP), 1.0);
  #endif
  #ifdef FILTER
  /* at the bottom of a hollow, whose top edge hides the lamp */
  vec2 rim = min(vP, 1.0 - vP) * uPane;
  alb *=
    (0.45 + 0.55 * smoothstep(0.0, 0.03, min(rim.x, rim.y))) *
    (0.6 + 0.4 * smoothstep(0.0, 0.07, vP.y * uPane.y));
  #endif
  #elif KIND == WALL
  if (uDecor == 2) {
    /* wallpaper: rows of rounded shapes one inside the other, every second row shifted */
    vec2 g = vec2(p.x, p.y - uFloor) / vec2(0.92, 1.24);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 h = (fract(g) - 0.5) * vec2(0.92, 1.24);
    float d = sdR(h, vec2(0.44, 0.6), 0.4),
      e = 0.006 + foot;
    alb *= mix(vec3(0.42, 0.3, 0.2), vec3(1), smoothstep(e, -e, d));
    alb *= mix(vec3(1), vec3(1.5, 0.62, 0.2), smoothstep(e, -e, d + 0.1));
    alb *= mix(vec3(1), vec3(1.0, 2.2, 3.0), smoothstep(e, -e, d + 0.21));
    alb *= mix(vec3(1), vec3(0.5, 0.42, 0.4), smoothstep(e, -e, d + 0.3));
    alb *= 0.9 + 0.2 * fb(p * 0.4);
    rough = 0.85;
  } else if (uDecor == 3) {
    /* bricks, 215 by 65 mm, one centimetre of mortar */
    vec2 s = vec2(2.14, 0.714),
      g = p / s;
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 id = floor(g),
      h = (fract(g) - 0.5) * s;
    h += 0.03 * (vec2(nz(p * 0.31), nz(p * 0.31 + 0.5)) - 0.5);
    float d = sdR(h, 0.5 * s - 0.05, 0.05),
      in_ = smoothstep(0.018 + foot, -0.012 - foot, d),
      own = nz(id * vec2(0.137, 0.211) + 0.05);
    alb = mix(vec3(0.075, 0.07, 0.065), alb * (0.55 + 0.9 * own), in_);
    alb *= 0.7 + 0.6 * fb(p * 0.55);
    /* the edges of a brick catch the light */
    vec2 q = abs(h) - 0.5 * s + 0.1;
    float edge = smoothstep(0.0, 0.06, d + 0.06) * in_;
    bump +=
      (q.x > q.y ? U * sign(h.x) : V * sign(h.y)) * edge * 0.7 * smoothstep(0.03, 0.008, foot);
  } else {
    vec2 w = p - vec2(-2.6, uFloor + 3.7);
    alb *= (0.93 + 0.14 * fb(p * 0.4)) * (0.5 + 1.3 * exp(-dot(w, w) * 0.1));
  }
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
  a = 1.0 - a;
  #if KIND == DESK
  /* the corner that each thing makes with the desk */
  for (int i = 0; i < uRests; i++) {
    vec4 q = uRestA[i],
      b = uRestB[i];
    float d = max(sdR(mat2(b.y, b.z, -b.z, b.y) * (vW.xz - q.xy), q.zw, b.w), 0.0);
    a *= 1.0 - 0.6 * exp(-d / (0.04 + 0.28 * min(b.x, 0.8)));
  }
  #endif
  return clamp(a, 0.04, 1.0);
  #elif KIND == PROP
  /* and what the desk hides from the thing */
  return mix(1.0, 0.45, smoothstep(0.3, 0.0, vW.y - uFloor) * smoothstep(0.6, -0.4, n.y)) *
  clamp(0.35 + caseD(vW + n * 0.3) * 2.2, 0.0, 1.0);
  #else
  /* the desk hides the room from what is just above it */
  return mix(1.0, 0.55, smoothstep(0.7, 0.0, vW.y - uFloor) * smoothstep(0.3, -0.6, n.y));
  #endif
}
#if KIND == DESK || KIND == PROP
/* Both of these read the picture as the phosphor gives it. What leaves the glass is brighter (see
   final.glsl): hence 2.5 times the tint in picture(). That number was fitted, so that the desk is on
   average as bright as in a render of the same scene by Cycles. */
/* light of the screen on what lies in front of it: six patches of the picture, each a lamp of its
   own colour */
vec3 scattered(vec3 alb, vec3 n) {
  vec3 c = vec3(0);
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 3; i++) {
      vec2 at = vec2((float(i) - 1.0) * 0.89, float(j) - 0.5);
      vec3 l = vec3(at, -0.06) - vW;
      float d2 = dot(l, l);
      c += patchOf(at, 0.4) * max(-l.z, 0.0) * max(dot(n, l), 0.0) / (d2 * d2 + 0.1);
    }
  return c * alb * 0.283;
}
#endif
#if KIND == DESK
/* how much of the screen the things in front of it leave in sight: each hides it up to some
   height, seen from here towards its left half, then its right half */
float past() {
  float s = 1.0;
  for (int i = 0; i < uRests; i++) {
    vec4 a = uRestA[i],
      b = uRestB[i];
    mat2 m = mat2(b.y, b.z, -b.z, b.y);
    float hid = 0.0;
    for (int j = 0; j < 2; j++) {
      vec2 to = vec2(float(j) * 1.3 - 0.65, -0.06) - vW.xz,
        p = m * (vW.xz - a.xy),
        d = m * to,
        ds = mix(d, vec2(1e-6), lessThan(abs(d), vec2(1e-6)));
      vec2 n = (-sign(ds) * a.zw - p) / ds,
        f = (sign(ds) * a.zw - p) / ds;
      float t = max(n.x, n.y),
        u = min(f.x, f.y);
      if (u > max(t, 0.0) && t < 1.0)
        /* the screen starts 0.7 above the desk, and ends 2.7 above it */
        hid += 0.5 * clamp((b.x / max(t, 0.02) + uFloor + 1.0) / 2.0, 0.0, 1.0);
    }
    s *= 1.0 - hid;
  }
  return s;
}
/* The same screen mirrored in it. A satin surface draws a reflection out towards the eye: this is
   the light of a rectangle on a GGX surface, summed over four rows of the picture. Along a row and
   across it the sum has a closed form, u / sqrt(1 + u u), so no point has to be tried one by
   one. Checked against a render by Cycles. */
float upTo(float u) {
  return u / sqrt(1.0 + u * u);
}
vec3 mirrored(float rough, vec3 n, vec3 view) {
  vec3 v = -view,
    r = reflect(view, n),
    c = vec3(0);
  float a = rough * rough,
    cv = max(dot(n, v), 0.02),
    deep = -0.06 - vW.z,
    t = deep / min(r.z, -0.05);
  vec3 e = normalize(v - n * dot(n, v) + 1e-5);
  /* the rows run across the line of sight, or aslant when the camera is to one side */
  float slant = max(abs(e.z), 0.2);
  /* the rows are looked at where the mirrored ray crosses them */
  float x = vW.x + r.x * t,
    y = vW.y + r.y * t,
    s0 = 0.0;
  for (int i = 0; i < 5; i++) {
    /* the tilt that the surface needs to send the edge of this row to the eye */
    vec3 h = v + normalize(vec3(x, float(i) * 0.5 - 1.0, -0.06) - vW);
    float s1 = dot(h, e) / max(dot(h, n), 1e-3);
    if (i > 0) {
      float at = float(i) * 0.5 - 1.25;
      vec3 l = vec3(x, at, -0.06) - vW;
      float d = length(l);
      l /= d;
      h = normalize(v + l);
      float vh = dot(v, h),
        ch = max(dot(n, h), 0.05),
        cl = max(dot(n, l), 0.0),
        sm = 0.5 * (s0 + s1) / a,
        wide = 2.0 * d * vh * ch * a * sqrt(1.0 + sm * sm) / slant,
        across = 0.5 * (upTo((1.33 - x) / wide) + upTo((1.33 + x) / wide)),
        down = abs(upTo(s1 / a) - upTo(s0 / a)) / max(abs(s1 - s0), 1e-4),
        vis =
          0.5 /
          (cl * sqrt(cv * cv * (1.0 - a * a) + a * a) + cv * sqrt(cl * cl * (1.0 - a * a) + a * a)),
        fr = 0.04 + 0.96 * pow(clamp(1.0 - vh, 0.0, 1.0), 5.0);
      c +=
        patchOf(
          vec2(clamp(x, -1.2, 1.2), clamp(y, at - 0.2, at + 0.2)),
          min(0.06 + 0.7 * wide, 0.4)
        ) *
        (fr * vis * cl * vh * max(-l.z, 0.0) * 0.5 * across * down / (ch * ch * ch * d * slant));
    }
    s0 = s1;
  }
  return c;
}
#endif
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
  if (p_bezel > 0.0 && vW.z > -0.05)
    c += (scattered(alb, n) + mirrored(rough, n, view)) * p_tint * 2.5 * past();
  #elif KIND == PROP
  if (p_bezel > 0.0 && vW.z > -0.05) {
    c += scattered(alb, n);
    vec3 r = reflect(view, n);
    float t = (-0.06 - vW.z) / min(r.z, -0.05),
      w = t * (0.1 + rough * 0.75);
    vec2 q = vW.xy + r.xy * t;
    c +=
      seen(clamp(q, vec2(-1.2, -0.9), vec2(1.2, 0.9)), min(0.03 + w, 0.4)) *
      smoothstep(w * 0.6 + 0.02, -w * 0.6 - 0.02, sdR(q, vec2(1.33, 1.0), 0.1)) *
      smoothstep(0.0, -0.1, r.z) *
      (0.04 + 0.96 * pow(clamp(1.0 - max(dot(-view, n), 0.0), 0.0, 1.0), 5.0) * (1.0 - rough)) *
      0.6;
    c *= p_tint * 2.5;
  }
  #endif
  c *= p_bezel;
  #ifndef LIT_ONLY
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
  /* tubes and lampshades: the light of the nearest point of each */
  for (int i = 0; i < uGlows; i++) {
    vec3 a = uGlowA[i].xyz - vW,
      ab = uGlowB[i].xyz - uGlowA[i].xyz,
      l = a + ab * clamp(-dot(a, ab) / dot(ab, ab), 0.0, 1.0);
    float d2 = dot(l, l),
      d = max(sqrt(d2), 1e-5);
    c +=
      uGlowC[i].rgb * alb * max(dot(n, l) / d * 0.9 + 0.1, 0.0) / (mix(d2, d, uGlowC[i].w) + 0.12);
    #if KIND == DESK || KIND == PROP
    /* its reflection, drawn out like that of the screen */
    vec3 r = reflect(view, n);
    float t = max(dot(l, r), 0.05),
      w = 0.05 + t * rough * rough * 2.0,
      e = length((r * t - l) * vec3(1.0 - uGlowC[i].w, 1, 1));
    c +=
      uGlowC[i].rgb *
      (0.04 + 0.96 * pow(clamp(1.0 - max(dot(-view, n), 0.0), 0.0, 1.0), 5.0) * (1.0 - rough)) *
      exp(-e * e / (w * w)) *
      0.25 /
      w;
    #endif
  }
  #endif
  #if defined(DIODE) || defined(SEGMENT)
  c += chip(view);
  #elif defined(FILTER)
  /* what the filter scatters around each bar that is lit */
  for (int i = 0; i < 14; i++) {
    vec2 a = vP * uPane - uBar[i].xy,
      ab = uBar[i].zw - uBar[i].xy;
    float d = length(a - ab * clamp(dot(a, ab) / dot(ab, ab), 0.0, 1.0));
    c += uBarC * uBarK[i] * (0.055 * exp(-d * 75.0) + 0.006 * exp(-d * 18.0));
  }
  #elif KIND == PROP
  /* the lights of the modem and of the tower, on the front around them, and more on the side
     of the ring that faces them */
  for (int i = 0; i < uDots; i++) {
    vec3 l = uDotP[i] - vW;
    float d2 = dot(l, l);
    if (d2 > 0.25) continue;
    c +=
      uDotC[i] *
      (0.03 * exp(-d2 * 900.0) + 0.004 * exp(-d2 * 60.0)) *
      (0.4 + alb) *
      (0.7 + 1.8 * max(dot(n, l), 0.0) / max(sqrt(d2), 1e-5)) *
      smoothstep(-0.03, 0.0, vW.z - uDotP[i].z + 0.02);
  }
  #elif KIND == DESK
  /* those of the modem are mirrored in the desk before it, drawn out towards the eye */
  if (uDots > 0) {
    vec3 r = reflect(view, n);
    float t = (uDotP[0].z - vW.z) / min(r.z, -0.05),
      a = rough * rough;
    vec2 q = vW.xy + r.xy * t,
      w = vec2(0.036, 0.013) + max(t, 0.0) * a * vec2(0.7, 2.2);
    float k =
      step(uDotP[0].z, vW.z) *
      (0.04 + 0.96 * pow(clamp(1.0 - max(dot(-view, n), 0.0), 0.0, 1.0), 5.0) * (1.0 - rough)) *
      0.00047 /
      (w.x * w.y);
    for (int i = 0; i < 5; i++) {
      vec2 e = (q - uDotP[i].xy) / w;
      c += uDotC[i] * k * exp(-dot(e, e));
    }
  }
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
