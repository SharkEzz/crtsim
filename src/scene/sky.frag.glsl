/* The room, as the surfaces around the tube see it: what the glass reflects in front (env() in
   room.glsl), dim walls elsewhere, and the light the desk sends back up. Read by Three through a
   blurred map; made again only when the light of the room changes. */
uniform vec3 uTint, uDeskC;
in vec3 vP;
out vec4 o;
void main() {
  vec3 d = normalize(vP),
    dim = vec3(0.03, 0.027, 0.024) * (1.0 + 0.8 * d.y);
  vec3 c = mix(dim, env(d.xy / max(d.z, 0.2) * 0.85), smoothstep(0.05, 0.3, d.z));
  c = mix(c, uDeskC * 0.12, smoothstep(-0.02, -0.25, d.y));
  o = vec4(max(c, 0.0) * 3.4 * uTint, 1);
}
