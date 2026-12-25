/* The picture as it was before a change of preset, laid over the new one while it fades. */
uniform sampler2D tOld;
uniform float uK;
out vec4 o;
void main() {
  o = vec4(texelFetch(tOld, ivec2(gl_FragCoord.xy), 0).rgb, uK);
}
