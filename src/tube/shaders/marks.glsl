/* What lies on the front of the glass and only changes with its settings: the veil of an etched
   surface, scratches, dust, grease, cracks. Drawn once and kept; final.glsl lights it.
   o0: light it sends to the camera, for a room of brightness 1
   o1: dust and scratches, cracks, how far a shard shifts the picture, grease */
uniform vec2 uRes, uC;
uniform float uS, p_dust, p_crack, p_scratch, uDof;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * uS + uC;
  vec2 r = surf(p);
  float dG = glassD(r);
  o0 = o1 = vec4(0);
  if (dG > EDGE) return;
  vec4 x = vec4(0);
  vec2 n = vec2(p_curveX * 0.56 * p.x, p_curveY * p.y);
  vec2 d = n * 1.7 + p * 0.22;
  float sm = p_smudge > 0.0 ? smudge(r, uDof) : 0.0;
  vec3 c = vec3(p_matte * 0.0035 * (1.0 + 0.6 * texture(tNoise, r * 2.7).g));
  if (p_scratch > 0.0) {
    float sc = 0.0;
    for (int i = 0; i < 26; i++) {
      vec3 h = h3(i, 77, 5),
        g = h3(i, 78, 5);
      if (g.z > p_scratch) continue;
      vec2 a = (h.xy * 2.0 - 1.0) * vec2(A, 1.0);
      float an = h.z * 3.14;
      vec2 u = vec2(cos(an), sin(an));
      vec2 d = r - a;
      float al = dot(d, u),
        ac = dot(d, vec2(-u.y, u.x)) + al * al * (g.x - 0.5) * 0.5;
      float ln = 0.05 + 0.5 * g.y * g.y;
      sc = max(
        sc,
        smoothstep(0.0011 + uDof + uS * 0.8, 0.0002, abs(ac)) *
          (0.0011 / (0.0011 + uDof)) *
          smoothstep(ln, ln * 0.5, abs(al)) *
          (0.3 + 0.7 * nz(vec2(al * 2.0, g.x)))
      );
    }
    x.x += sc * 0.55;
  }
  c *= mix(0.45, 1.0, smoothstep(0.0, -0.07, dG));
  /* dust, on the front of the glass: the camera focuses on the phosphor behind, so close up
     each speck spreads into a faint disc */
  float du = 0.0;
  if (p_dust > 0.0) {
    vec2 g = r * MM * 0.55;
    float bq = uDof * MM * 0.55;
    for (int o = 0; o < 2; o++) {
      /* a speck is only looked for in the cells next to this one */
      float b = min(bq, 0.8);
      vec2 id = floor(g);
      for (int j = -1; j <= 1; j++)
        for (int i = -1; i <= 1; i++) {
          vec3 h = h3(int(id.x) + i, int(id.y) + j, 31 + o);
          if (h.z < p_dust * 0.16) {
            vec2 dd = g - id - vec2(i, j) - h.xy;
            float a = h.x * 6.3;
            float ln = h.y < 0.05 ? 0.16 : 1.0;
            dd = mat2(cos(a), sin(a), -sin(a), cos(a)) * dd;
            dd.y += ln < 1.0 ? dd.x * dd.x * 0.7 : 0.0;
            dd.x *= ln;
            float R = 0.035 + 0.07 * h.y * h.x;
            float px = uS * MM * (o == 0 ? 0.55 : 1.6);
            du +=
              smoothstep(R + b + px, max(R - b, 0.0) - px * 0.3, length(dd)) *
              min(1.0, (R + b) / px * 1.2) *
              (R * R / (R * R + bq * bq)) *
              (0.25 + 0.75 * h.x * h.x);
          }
        }
      g *= 2.9;
      bq *= 2.9;
    }
    du += p_dust * 0.22 * smoothstep(-0.55, -1.0, r.y) * fb(r * 1.7);
    du += p_dust * 0.05 * fb(r * 2.3);
  }
  x.x = min(x.x + du, 1.5);
  x.w = sm;
  /* cracked safety glass */
  if (p_crack > 0.0) {
    /* radial fractures from the impact, joined by chords into shards */
    vec2 d2 = r - vec2(0.5, 0.34);
    float R = length(d2),
      th = atan(d2.y, d2.x);
    vec2 wb = vec2(nz(r * 0.8 + 0.2), nz(r * 0.8 + 0.6)) - 0.5;
    vec2 e2 = d2 + wb * 0.1 * min(R * 2.0, 1.0);
    float Rw = length(e2);
    th = atan(e2.y, e2.x);
    const float nR = 13.0;
    float k = floor(th / TAU * nR),
      cr = 0.0,
      sh = k;
    #define RA(j) (((j) + 0.5 + (h1(mod((j) + nR, nR)) - 0.5) * 0.8) / nR * TAU)
    if (th < RA(k)) k -= 1.0;
    float a0 = RA(k),
      a1 = RA(k + 1.0);
    vec2 u0 = vec2(cos(a0), sin(a0)),
      u1 = vec2(cos(a1), sin(a1));
    for (int j = 0; j < 2; j++) {
      vec2 u = j == 0 ? u0 : u1;
      float id = mod(k + float(j) + nR, nR),
        len = 0.3 + p_crack * 2.3 * h1(id + 20.0);
      float al = dot(e2, u),
        dd = abs(e2.x * u.y - e2.y * u.x);
      if (al > 0.0 && al < len) {
        float w = mix(0.0034, 0.0007, al / len);
        float lum = 0.35 + 0.65 * nz(vec2(al * 1.7, id * 0.137));
        cr = max(cr, smoothstep(w + uS * 0.9, w * 0.3, dd) * lum * (1.0 - 0.6 * al / len));
      }
    }
    for (int j = 1; j < 6; j++) {
      float f = float(j),
        R0 = 0.055 * f * (1.0 + 0.42 * f);
      float id = mod(k + nR, nR),
        i1 = mod(k + 1.0 + nR, nR);
      vec2 A0 = u0 * R0 * (0.8 + 0.4 * h1(id + f * 7.0)),
        A1 = u1 * R0 * (0.8 + 0.4 * h1(i1 + f * 7.0));
      vec2 t = normalize(A1 - A0);
      float sd = dot(e2 - A0, vec2(t.y, -t.x));
      if (sd > 0.0) sh += 17.0;
      if (h1(id * 3.1 + f * 1.7) < p_crack * (1.05 - 0.14 * f)) {
        float w = 0.0011;
        cr = max(
          cr,
          smoothstep(w + uS * 0.9, w * 0.3, abs(sd)) *
            (0.25 + 0.55 * nz(vec2(id * 0.21 + f * 0.3, dot(e2, t) * 1.3)))
        );
      }
    }
    float cz = smoothstep(0.04, 0.0, R);
    cr = max(cr, cz * (0.25 + 0.9 * texture(tNoise, d2 * 4.0).g));
    x.y = cr * 0.75;
    x.z = (h1(sh * 1.37) - 0.5) * 0.01 * smoothstep(1.6 * p_crack + 0.1, 0.05, R);
    c += cr * (0.06 + 0.55 * max(0.0, env(d).b));
    c *= 1.0 + (h1(sh * 2.1) - 0.5) * 0.5 * smoothstep(1.4 * p_crack, 0.05, R);
  }
  o0 = vec4(c, 1);
  o1 = x;
}
