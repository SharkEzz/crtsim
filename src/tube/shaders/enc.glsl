uniform sampler2D tSrc, tAud;
uniform float N,
  SW,
  uCyc,
  p_ghost,
  p_ghostD,
  uNoise,
  p_herr,
  uTime,
  uPar,
  uPal,
  uSv,
  p_cochan,
  p_spark,
  p_sbar,
  uAud,
  p_tape,
  p_track,
  p_drop;
uniform vec3 uBar;
uniform int uFrame;
out vec4 o;
vec3 yiq(vec3 c) {
  return vec3(
    dot(c, vec3(0.299, 0.587, 0.114)),
    dot(c, vec3(0.596, -0.274, -0.322)),
    dot(c, vec3(0.211, -0.523, 0.312))
  );
}
/* brightness, and colour on its carrier */
vec2 sig(float x, float l) {
  if (x < 0.0 || x > 1.0) return vec2(0);
  vec3 q = yiq(texture(tSrc, vec2(x, (l + 0.5) / N)).rgb);
  float ph = TAU * (x * uCyc + 0.5 * l + 0.5 * uPar);
  return vec2(q.x, q.y * cos(ph) + (uPal > 0.5 && mod(l, 2.0) > 0.5 ? -1.0 : 1.0) * q.z * sin(ph));
}
void main() {
  float l = floor(gl_FragCoord.y),
    x = gl_FragCoord.x / SW;
  vec2 yc = sig(x, l);
  if (p_ghost > 0.0)
    yc =
      yc * (1.0 - 0.25 * p_ghost) +
      p_ghost * (0.55 * sig(x - p_ghostD, l) - 0.22 * sig(x - p_ghostD * 2.3, l));
  if (p_cochan > 0.0) {
    /* Another station on the same channel. Its picture runs on its own clock, so it slides
       sideways and its sync, the strongest part of its signal, crosses as a dark bar; the two
       carriers beat into bars a few lines apart. */
    float xo = fract(x * 0.84 + uTime * 0.043 + 0.3),
      lo = mod(l + floor(N * fract(uTime * 0.017 + 0.4)), N);
    vec2 other = xo > 0.84 ? vec2(-0.3, 0) : sig(xo / 0.84, lo);
    yc +=
      p_cochan *
      (0.3 * other + vec2(0.11 * (0.4 + yc.x) * sin(TAU * (l * 0.115 + uTime * 0.83)), 0));
  }
  /* composite carries both on one wire */
  float s = yc.x + (uSv > 0.5 ? 0.0 : yc.y),
    ch = yc.y;
  s +=
    p_herr *
    0.22 *
    sin(TAU * (x * 61.3 + l * 0.37 + uTime * 7.1) + 2.0 * sin(uTime * 1.7 + l * 0.02));
  /* the sound leaks into the picture: every line takes the level the sound had as it was drawn */
  if (p_sbar > 0.0) s += p_sbar * 2.4 * texture(tAud, vec2((l + x) / N * uAud, 0.5)).r;
  int xi = int(gl_FragCoord.x),
    li = int(l);
  vec3 n = h3(xi, li, uFrame),
    n2 = h3(xi / 2, li, uFrame + 77);
  s += uNoise * (gs(n) * 0.55 + gs(n2) * 0.75);
  ch += uNoise * gs(h3(xi, li, uFrame + 31)) * 0.4;
  vec3 im = h3(xi / 9, li, uFrame * 3 + 1);
  if (im.x > 1.0 - uNoise * uNoise * 0.02) s += (im.y - 0.3) * 1.6 * uNoise;
  /* a satellite receiver short of signal: white and black commas, each with a short tail */
  if (p_spark > 0.0) {
    vec3 sp = h3(xi / 7, li, uFrame * 5 + 2);
    if (sp.x < p_spark * p_spark * 0.045) {
      float k = (sp.y > 0.35 ? 1.0 : -0.8) * (0.5 + 0.7 * sp.z) * exp(-float(xi % 7) * 0.55);
      s += k;
      ch += k;
    }
  }
  /* video tape: streaky luma noise, a mistracked band, oxide dropouts */
  if (p_tape > 0.0) {
    s += p_tape * (gs(h3(xi / 26, li, uFrame + 5)) * 0.075 + gs(h3(xi / 5, li, uFrame + 9)) * 0.07);
  }
  float v = l / N,
    b = 0.0;
  if (p_track > 0.0) {
    float c = fract(0.8 + 0.1 * sin(uTime * 0.6) + 0.05 * sin(uTime * 1.7));
    b =
      (smoothstep(0.085 * p_track + 0.03, 0.0, abs(v - c)) +
        smoothstep(0.03, 0.0, abs(v - c + 0.33)) * 0.6 * p_track) *
      p_track *
      1.3;
  }
  /* paused or searching, the heads cross from one track to the next: uBar is how many bars,
     where, and how thick */
  if (uBar.x > 0.0)
    b = max(b, smoothstep(uBar.z, uBar.z * 0.35, abs(fract(v * uBar.x + uBar.y) - 0.5) / uBar.x));
  if (b > 0.0) {
    float g = h3(xi / 3, li, uFrame + 21).x;
    s = mix(
      s,
      step(0.52, g) *
        (0.35 + 1.1 * h3(xi / 14, li, uFrame + 3).y) *
        step(0.3, h3(xi / 90, li, uFrame + 4).x),
      clamp(b, 0.0, 0.95)
    );
    ch *= 1.0 - clamp(b, 0.0, 0.95);
  }
  if (p_drop > 0.0) {
    for (int k = 0; k < 2; k++) {
      vec3 d = h3(li, uFrame * 2 + k, 41);
      if (d.x < p_drop * p_drop * 0.035) {
        float t = (x - d.y) / (0.02 + 0.16 * d.z);
        if (t > 0.0 && t < 1.0) {
          s = mix(s, 1.15 * (1.0 - t) + 0.1 * n.x, 0.92);
          ch *= 0.08;
        }
      }
    }
  }
  /* red: brightness, with the colour riding on it unless it has its own wire. green: colour */
  o = vec4(s, uSv > 0.5 ? ch : s, 0, 1);
}
