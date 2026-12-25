#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define TAU 6.2831853
#define A 1.33333
#define MM 105.0
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}
vec3 h3(int a, int b, int c) {
  return vec3(pcg(uvec3(uint(a), uint(b), uint(c)))) / 4294967295.0;
}
float h1(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}
float gs(vec3 h) {
  return (h.x + h.y + h.z - 1.5) * 1.15;
}
float sdR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
