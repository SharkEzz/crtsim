uniform sampler2D tL, tP, tCase, tAux;
uniform vec2 uRes, uC, uLedP;
uniform float uS,
  uLv,
  uWide,
  uExp,
  uAmb,
  p_halo,
  p_haloR,
  p_bloom,
  p_bezel,
  p_tint,
  p_vign,
  p_camGrain;
uniform vec3 uAvg, uLed, uRoom, uBias;
uniform float p_ca;
uniform int uFrame;
out vec4 o;
vec3 bic(vec2 u, float l) {
  vec2 s = vec2(textureSize(tP, int(l))),
    x = u * s - 0.5,
    f = fract(x);
  x -= f;
  vec2 a = f * f,
    b = a * f,
    w0 = (1.0 - 3.0 * f + 3.0 * a - b) / 6.0,
    w1 = (4.0 - 6.0 * a + 3.0 * b) / 6.0,
    w3 = b / 6.0,
    w2 = 1.0 - w0 - w1 - w3,
    g0 = w0 + w1,
    g1 = w2 + w3;
  vec2 p0 = (x - 0.5 + w1 / g0) / s,
    p1 = (x + 1.5 + w3 / g1) / s;
  return (textureLod(tP, vec2(p0.x, p0.y), l).rgb * g0.x +
    textureLod(tP, vec2(p1.x, p0.y), l).rgb * g1.x) *
    g0.y +
  (textureLod(tP, vec2(p0.x, p1.y), l).rgb * g0.x +
    textureLod(tP, vec2(p1.x, p1.y), l).rgb * g1.x) *
    g1.y;
}
vec3 pyr(vec2 u, float w) {
  float l = clamp(log2(max(w / uS * 0.5, 1.0)) - 0.2, 0.0, uLv - 1.0);
  float i = floor(l);
  return mix(bic(u, i), bic(u, min(i + 1.0, uLv - 1.0)), l - i);
}
vec2 toUV(vec2 p) {
  return ((p - uC) / uS + 0.5 * uRes) / uRes;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes,
    p = (gl_FragCoord.xy - 0.5 * uRes) * uS + uC;
  vec4 cs = texelFetch(tCase, ivec2(gl_FragCoord.xy), 0),
    ax = texelFetch(tAux, ivec2(gl_FragCoord.xy), 0);
  vec2 r = surf(p);
  float dG = glassD(r);
  vec3 amb = uAmb * uRoom + uAvg * 0.02;
  vec3 c;
  if (cs.a > 0.5) {
    vec2 u2 = uv + vec2(ax.z, -ax.z * 0.7) / uS / uRes;
    vec3 em = texture(tL, u2).rgb;
    if (p_ca > 0.0) {
      vec2 k = (uv - 0.5) * p_ca * 0.006;
      em.r = texture(tL, u2 - k).r;
      em.b = texture(tL, u2 + k).b;
    }
    vec3 h1_ = pyr(u2, p_haloR / MM),
      h2_ = pyr(u2, p_haloR * 3.2 / MM);
    vec3 vl = pyr(uv, 0.55);
    float h = p_halo;
    c = em * (1.0 - h * 0.75) + (h1_ * 0.72 + h2_ * 0.38) * h + vl * h * 0.035;
    float sm = clamp(ax.w, 0.0, 1.0);
    c = mix(c, h1_ * 0.55 + h2_ * 0.35, sm * 0.45);
    c *= p_tint * 1.75;
    c *= 1.0 - 0.6 * ax.y;
    c += ax.y * (h2_ * 0.6 + h1_ * 0.45);
    c += ax.x * (amb * 0.42 + h2_ * 0.2 + vl * 0.12);
    c *= 1.0 - 0.25 * min(ax.x, 1.0);
    c += cs.rgb * amb;
  } else {
    c = cs.rgb * amb;
    if (ax.w < 1.5 && dG < 1.2 && ax.z > 0.0) {
      float d = max(dG, 0.0);
      vec2 e = vec2(0.004, 0.0);
      vec2 n = normalize(
        vec2(
          glassD(surf(p + e)) - glassD(surf(p - e)),
          glassD(surf(p + e.yx)) - glassD(surf(p - e.yx))
        ) +
          1e-6
      );
      vec3 rf = pyr(toUV(p - n * (2.0 * d + 0.015)), 0.008 + d * 0.55);
      c += rf * p_bezel * ax.w * 0.42 * exp(-d * 7.0);
      vec3 sp = pyr(toUV(clamp(p, -vec2(A, 1.0) * 0.75, vec2(A, 1.0) * 0.75)), 0.5);
      c +=
        sp *
        (cs.rgb * 0.9 + 0.004) *
        p_bezel *
        (ax.w * 1.3 * exp(-d * 3.0) + 0.2 * exp(-d * 1.6)) *
        (0.3 + ax.z);
    } else if (ax.w > 1.5) {
      vec2 m = vec2(p.x * 0.96, -3.4 - p.y);
      vec3 rf = pyr(toUV(m + vec2(0.0, 0.35)), 0.38);
      float fr = 0.05 + 0.12 * exp((p.y + 1.7) * 2.0);
      c += rf * fr * p_bezel * (0.6 + cs.rgb * 4.0) * smoothstep(2.2, 0.6, abs(p.x));
      c += uAvg * cs.rgb * 0.12 * exp(-dot(p - vec2(0, -1.9), p - vec2(0, -1.9)) * 0.4);
    } else c += uAvg * cs.rgb * 0.03;
    float dW = sdR(p - vec2(0.0, -0.17), vec2(1.66, 1.37), 0.085);
    if (dW > 0.0) {
      float up = step(-1.7, p.y);
      c +=
        uBias *
        (up * (0.62 * exp(-dW * 2.1) + 0.2 * exp(-dW * 0.55)) * smoothstep(-0.02, 0.1, dW) +
          (1.0 - up) * cs.rgb * 3.0 * exp(-abs(abs(p.x) - 1.7) * 1.6) * exp((p.y + 1.7) * 1.3)) *
        smoothstep(-1.7, -1.45, p.y + (1.0 - up) * 2.0);
    }
    float ld = length(p - uLedP);
    c = mix(c, uLed * 1.6 + 0.02, smoothstep(0.021 + uS, 0.021 - uS, ld));
    c += uLed * (0.05 * exp(-ld * ld * 900.0) + 0.006 * exp(-ld * ld * 60.0));
  }
  c += pyr(uv, uWide * 0.35) * p_bloom * 0.1 + pyr(uv, uWide * 1.4) * p_bloom * 0.07;
  c *= uExp;
  vec2 vq = uv - 0.5;
  c *= 1.0 - p_vign * dot(vq, vq) * 1.3;
  /* shoulder: linear to 0.6, then film-like roll-off with highlight desaturation */
  float mx = max(c.r, max(c.g, c.b));
  c += max(mx - 0.75, 0.0) * vec3(0.055, 0.045, 0.055);
  c = mix(c, 0.6 + 0.4 * (1.0 - exp(-(c - 0.6) / 0.4)), step(0.6, c));
  #ifdef SRGB
  c =
    mat3(
       1.2249, -0.042 , -0.0197,
      -0.2247,  1.0419, -0.0786,
       0.0   ,  0.0   ,  1.0979
    ) *
    c;
  #endif
  vec3 h = h3(int(gl_FragCoord.x), int(gl_FragCoord.y), uFrame);
  c = max(c, 0.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41667)) - 0.055, step(0.0031308, c));
  c += (h.x + h.y - 1.0) * (p_camGrain * 0.055 * (1.0 - 0.6 * c.g) + 1.0 / 255.0);
  o = vec4(c, 1);
}
