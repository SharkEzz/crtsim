/* The scene in volume. A camera in perspective looks at the case, the desk and the wall, found
   by marching rays; the picture the other passes have made, flat and seen from the front, is
   laid on a faceplate that bulges and has its thickness. A prototype: nothing is cached, and
   the case is described here a second time, apart from the relief H() of the flat drawing. */
uniform sampler2D tScn, tDecal;
uniform vec2 uRes, uC, uLedP, uAng;
uniform float uS1, uAmb, p_reflect, p_thick, p_bezel, p_desk;
uniform vec3 uAvg, uLed, uRoom;
/* rays for each pixel */
uniform int uAA;
out vec4 o;
const float DEPTH = 3.0,
  FLOOR = -1.705,
  WALL = -3.6,
  /* a 50 mm lens: the picture is 2.4 times its own height away */
  TANF = 0.20833;
const vec3 SUN = vec3(-0.5025, 0.6231, 0.603);
/* the angle one pixel covers */
float pix;
vec2 toUV(vec2 p) {
  return ((p - uC) / uS + 0.5 * uRes) / uRes;
}
/* how far back the faceplate is at p for its bulge, and where its front is: the middle sits a
   little behind the front of the case */
float sag(vec2 p) {
  return 0.5 * (p_curveX * 0.56 * p.x * p.x + p_curveY * p.y * p.y);
}
float zGlass(vec2 p) {
  return -0.045 - sag(p);
}
float box(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
/* a box with every edge rounded */
float rbox(vec3 p, vec3 b, float r) {
  return box(p, b - r) - r;
}
/* the two knobs, each with the mark that shows where it points, and the two buttons */
float controls(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < 2; i++) {
    vec2 q = p.xy - vec2(i == 0 ? 0.42 : 0.68, -1.35);
    float a = i == 0 ? uKnob.x : uKnob.y;
    vec2 u = vec2(sin(a), cos(a));
    float al = dot(q, u),
      sd = abs(dot(q, vec2(u.y, -u.x)));
    float k = max(length(q) - 0.066, abs(p.z - 0.015) - 0.033) - 0.005,
      mark = max(max(sd - 0.006, 0.043 - p.z), max(0.018 - al, al - 0.09));
    d = min(d, max(k, -mark));
  }
  d = min(
    d,
    rbox(p - vec3(1.37, -1.35, uPow > 0.5 ? -0.017 : 0.004), vec3(0.108, 0.055, 0.02), 0.012)
  );
  return min(d, rbox(p - vec3(1.02, -1.35, -0.005), vec3(0.06, 0.037, 0.02), 0.01));
}
/* The case: a box with rounded edges, narrower towards the back, with an opening for the tube
   that is as wide as the bezel at the front and as the glass further in. */
float cabinet(vec3 p) {
  float tp = 1.0 + 0.085 * clamp(-p.z - 0.45, 0.0, 2.6);
  float d = rbox(vec3((p.xy - CC) * tp, p.z + DEPTH * 0.5), vec3(CB, DEPTH * 0.5), 0.075) / tp;
  if (p.y > 0.6 && p.z < -0.9) {
    /* slots on top, for the heat */
    float gz = abs(fract(p.z / 0.075) - 0.5) * 0.075;
    d = max(
      d,
      -max(
        max(gz - 0.014, abs(p.x) - 0.95),
        max(abs(p.z + 1.75) - 0.75, CC.y + CB.y / tp - 0.035 - p.y)
      )
    );
  }
  if (p.z < -0.5) return d;
  float dB = sdR(p.xy, vec2(A + 0.085, 1.09), 0.1);
  if (dB < 0.15) {
    /* from the bezel's outline at the front to the glass's own where it meets the glass */
    float zg = zGlass(p.xy);
    d = max(
      d,
      -0.85 * mix(glassD(surf(p.xy)) - 0.008, dB, clamp((p.z - zg) / max(0.03, -zg), 0.0, 1.0))
    );
  }
  if (p.y < -1.1) {
    /* the groove above the controls, a pocket for each button, the slots of the loudspeaker */
    d = max(d, -max(abs(p.y + 1.155) - 0.005, -0.012 - p.z));
    d = max(d, -rbox(p - vec3(1.37, -1.35, 0.0), vec3(0.118, 0.065, 0.014), 0.013));
    d = max(d, -rbox(p - vec3(1.02, -1.35, 0.0), vec3(0.07, 0.047, 0.014), 0.012));
    vec2 s = p.xy - vec2(-0.42, -1.35);
    float gx = abs(fract(s.x / 0.032) - 0.5) * 0.032;
    d = max(d, -max(max(gx - 0.0055, abs(s.y) - 0.085), max(abs(s.x) - 0.36, -0.035 - p.z)));
    d = min(d, controls(p));
  }
  return d;
}
/* distance to the nearest thing, and what it is: 1 case, 2 stand, 3 desk, 4 wall, 5 glass */
vec2 map(vec3 p) {
  float d = p.y - FLOOR,
    m = 3.0;
  float w = p.z - WALL;
  if (w < d) {
    d = w;
    m = 4.0;
  }
  float s = rbox(p - vec3(0.0, -1.62, -1.15), vec3(1.0, 0.09, 0.9), 0.03);
  if (s < d) {
    d = s;
    m = 2.0;
  }
  /* From far away a box around the case does: far enough that no shadow takes its edge for
     the edge of the case. */
  float bb = box(p - vec3(CC, 0.03 - DEPTH * 0.5), vec3(CB, DEPTH * 0.5 + 0.03));
  if (bb < d) {
    if (bb > 0.8) {
      d = bb;
      m = 1.0;
    } else {
      float c = cabinet(p);
      /* the tube fills the opening, from the front of its glass back into the case */
      float g = max(max(p.z - zGlass(p.xy), -0.6 - p.z) * 0.95, sdR(p.xy, vec2(A + 0.1, 1.1), 0.1));
      if (min(c, g) < d) {
        d = min(c, g);
        m = g < c ? 5.0 : 1.0;
      }
    }
  }
  return vec2(d, m);
}
vec3 nrm(vec3 p, float e) {
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * map(p + k.xyy * e).x +
      k.yyx * map(p + k.yyx * e).x +
      k.yxy * map(p + k.yxy * e).x +
      k.xxx * map(p + k.xxx * e).x
  );
}
/* how much of the window's light reaches p: 1 in the open, less near the edge of a shadow.
   Where two steps in a row allow it, the nearest miss is placed between them, which keeps the
   edge free of bands. */
float shadow(vec3 p) {
  float r = 1.0,
    t = 0.012,
    ph = 1e9;
  for (int i = 0; i < 60; i++) {
    float h = map(p + SUN * t).x;
    if (h < 0.0004) return 0.0;
    float y = h * h / (2.0 * ph);
    r = min(r, y < h * 0.9 ? 10.0 * sqrt(h * h - y * y) / max(1e-4, t - y) : 10.0 * h / t);
    ph = h;
    t += clamp(h, 0.01, 0.45);
    if (t > 8.0) break;
  }
  r = clamp(r, 0.0, 1.0);
  return r * r * (3.0 - 2.0 * r);
}
float occlusion(vec3 p, vec3 n) {
  float a = 0.0,
    s = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.02 + 0.07 * float(i);
    a += (h - map(p + n * h).x) * s;
    s *= 0.62;
  }
  return clamp(1.0 - 1.7 * a, 0.0, 1.0);
}
/* the picture, through the glass, and the room in the glass */
vec3 glass(vec3 p, vec3 rd, vec3 amb) {
  vec3 n = normalize(vec3(p_curveX * 0.56 * p.x, p_curveY * p.y, 1.0));
  /* the ray bends as it enters and reaches the phosphor a little further on */
  vec3 rr = refract(rd, n, 0.6667);
  vec3 q = p + rr * (p_thick / MM / max(0.25, -dot(rr, n)));
  vec3 c = texture(tScn, toUV(q.xy)).rgb;
  /* past the edge of the phosphor: the dark inside of the tube */
  c *= smoothstep(0.004, -0.01, glassD(surf(q.xy)));
  vec3 rf = reflect(rd, n);
  float fr = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(-rd, n)), 5.0);
  c += env(rf.xy / max(rf.z, 0.2) * 0.85) * fr * 5.0 * p_reflect * (1.0 - 0.35 * p_matte) * amb;
  return c;
}
vec3 shade(vec3 p, vec3 rd, float m, float t) {
  vec3 amb = uAmb * uRoom + uAvg * 0.02;
  if (m > 4.5) return glass(p, rd, amb);
  vec3 n = nrm(p, max(0.0012, t * pix));
  float sh = shadow(p + n * 0.004),
    df = max(dot(n, SUN), 0.0) * sh,
    occ = occlusion(p, n),
    gloss = 0.0;
  vec3 alb,
    add = vec3(0);
  if (m < 2.5) {
    alb = plastic();
    if (p_caseCol > 3.5 && p_caseCol < 4.5) {
      /* a wooden cabinet: the grain runs along its longest side */
      vec2 g = abs(n.z) > 0.6 ? p.xy : abs(n.y) > 0.6 ? p.xz : p.zy;
      alb *= 0.45 + 1.15 * fb(vec2(g.x * 0.22 + 0.02 * nz(g * 0.7), g.y * 2.6));
      alb *= 0.85 + 0.3 * nz(vec2(g.x * 0.6, g.y * 9.0));
    }
    alb *= 0.94 + 0.12 * fb(p.xy * 0.23 + p.z * 0.37);
    gloss = 0.05;
    float front = step(0.5, n.z) * step(-0.4, p.z),
      dB = sdR(p.xy, vec2(A + 0.085, 1.09), 0.1);
    if (m < 1.5 && p.z > -0.5) {
      float isB = smoothstep(0.004, -0.004, dB);
      vec3 bz = p_caseCol < 0.5 || p_caseCol > 3.5 ? vec3(0.04, 0.038, 0.035) : alb * 0.45;
      alb = mix(alb, bz, isB);
      gloss += 0.1 * isB;
      vec2 dq = (p.xy - vec2(-1.7, -1.56)) / vec2(3.4, 0.425);
      if (front > 0.5 && dq.y > 0.0 && dq.y < 1.0 && dq.x > 0.0 && dq.x < 1.0) {
        vec4 dc = texture(tDecal, vec2(dq.x, 1.0 - dq.y));
        alb = mix(alb, dc.rgb, dc.a);
      }
      /* the picture lights the bezel next to it, in its own colours */
      float dG = glassD(surf(p.xy));
      if (dB < 0.0 && dG > 0.0) {
        vec2 e = vec2(0.004, 0.0);
        vec2 gn = normalize(
          vec2(
            glassD(surf(p.xy + e)) - glassD(surf(p.xy - e)),
            glassD(surf(p.xy + e.yx)) - glassD(surf(p.xy - e.yx))
          ) +
            1e-6
        );
        /* a wide patch of the picture next to this point, from the pyramid of scattered light */
        vec3 lit = pyr(toUV(p.xy - gn * (dG + 0.14)), 0.3 + dG);
        add += lit * p_bezel * (0.22 * exp(-dG * 7.0) + alb * 0.9 * exp(-dG * 3.0));
      }
      /* the power lamp */
      float ld = length(p.xy - uLedP);
      if (front > 0.5) {
        alb = mix(alb, vec3(0), smoothstep(0.024, 0.02, ld));
        add += uLed * (1.6 * smoothstep(0.022, 0.018, ld) + 0.05 * exp(-ld * ld * 900.0));
      }
    }
  } else if (m < 3.5) {
    float gn = fb(vec2(p.x * 0.14, p.z * 1.4));
    alb =
      p_desk < 0.5
        ? vec3(0.105, 0.062, 0.036) * (0.55 + 0.9 * gn)
        : p_desk < 1.5
          ? vec3(0.02, 0.02, 0.022) * (0.9 + 0.2 * gn)
          : p_desk < 2.5
            ? vec3(0.2, 0.2, 0.195) * (0.95 + 0.1 * gn)
            : vec3(0.085, 0.09, 0.095) * (0.8 + 0.4 * nz(vec2(p.x * 0.02, p.z * 6.0)));
    alb *= 1.6;
    gloss = p_desk < 0.5 ? 0.12 : p_desk < 1.5 ? 0.3 : 0.08;
  } else {
    /* the wall, brighter where the window's light falls */
    vec2 w = p.xy - vec2(-2.6, 2.0);
    alb =
      vec3(0.085, 0.075, 0.066) *
      (0.93 + 0.14 * fb(p.xy * 0.4)) *
      (0.5 + 1.3 * exp(-dot(w, w) * 0.1));
  }
  vec3 key = vec3(1.0, 0.95, 0.88);
  vec3 c = alb * (key * df * 1.05 + 0.16 * occ) * amb;
  c += key * gloss * pow(max(dot(n, normalize(SUN - rd)), 0.0), 26.0) * sh * amb;
  /* what the whole picture sends into the room, mostly forward */
  vec3 v = vec3(0.0, 0.0, -0.05) - p;
  float d2 = dot(v, v),
    dl = sqrt(d2);
  c +=
    alb *
    uAvg *
    (clamp(-v.z / dl + 0.12, 0.0, 1.0) * max(dot(n, v / dl), 0.0) * 3.2 / (3.14 * d2 + 5.3)) *
    p_bezel *
    occ;
  return c + add;
}
void main() {
  const vec2 OFF[4] = vec2[4](
    vec2(0.375, 0.125),
    vec2(-0.125, 0.375),
    vec2(-0.375, -0.125),
    vec2(0.125, -0.375)
  );
  pix = 2.0 * TANF / uRes.y;
  /* The camera aims at the middle of the view the flat passes have drawn, at the depth of the
     glass there, from far enough to frame the same height. Tube.toTube() follows the same
     ray for the mouse: keep the two alike. */
  vec3 tgt = vec3(uC, zGlass(clamp(uC, -vec2(A, 1.0), vec2(A, 1.0))));
  float cp = cos(uAng.y);
  vec3 f = -vec3(sin(uAng.x) * cp, sin(uAng.y), cos(uAng.x) * cp);
  vec3 ro = tgt - f * (uS1 * uRes.y * 0.5 / TANF);
  vec3 rt = normalize(cross(f, vec3(0, 1, 0))),
    up = cross(rt, f);
  vec3 c = vec3(0);
  for (int i = 0; i < uAA; i++) {
    vec2 ndc = (gl_FragCoord.xy + (uAA > 1 ? OFF[i] : vec2(0)) - 0.5 * uRes) / (0.5 * uRes.y);
    vec3 rd = normalize(f + (rt * ndc.x + up * ndc.y) * TANF);
    float t = 0.0,
      m = 4.0;
    vec3 p = ro;
    for (int k = 0; k < 140; k++) {
      p = ro + rd * t;
      vec2 h = map(p);
      if (h.x < max(0.0003, t * pix * 0.5)) {
        m = h.y;
        break;
      }
      t += h.x * 0.85;
      if (t > 80.0) break;
    }
    c += shade(p, rd, m, t);
  }
  o = vec4(max(c / float(uAA), 0.0), 1);
}
