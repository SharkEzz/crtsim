/* ───────────────────────── Shaders ─────────────────────────
   Signal chain, all in linear-light half float:
   ENC   source pixels  -> composite voltage (or RGB passthrough), noise, ghosts
   DEC   voltage        -> RGB drive, sync faults, gun gamma  -> beam current
   SPOT  horizontal beam spot (centre focus + corner focus)
   PHOS  deflection, scanlines, rolling beam in time, phosphor decay, shadow mask
   DOWN  light-scatter pyramid (halation, bloom, bezel reflections)
   CASE  static scene: plastic, room reflections, dust, cracks (cached)
   FINAL glass optics, exposure, display encoding
   Tube units: screen half-height = 1, half-width = 4/3. One unit = 105 mm (14" tube). */
export const GL_COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
#define TAU 6.2831853
#define A 1.33333
#define MM 105.
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 h3(int a,int b,int c){return vec3(pcg(uvec3(uint(a),uint(b),uint(c))))/4294967295.;}
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float gs(vec3 h){return (h.x+h.y+h.z-1.5)*1.15;}
float sdR(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
`;
/* Faceplate: a doubly curved surface seen in perspective. Returns arc-length coords on the glass. */
export const GL_TUBE = `
uniform float p_curveX,p_curveY,p_corner;
vec2 surf0(vec2 p){float z=.5*(p_curveX*p.x*p.x*.56+p_curveY*p.y*p.y);
 vec2 X=p*(1.+z*.30);return X*(1.+.16*vec2(p_curveX*p_curveX*X.x*X.x*.56+p_curveY*X.y*X.y*.5,p_curveY*p_curveY*X.y*X.y+p_curveX*X.x*X.x*.5));}
vec2 surf(vec2 p){return surf0(p)*vec2(A/surf0(vec2(A,0.)).x,1./surf0(vec2(0.,1.)).y);}
float glassD(vec2 r){return sdR(r,vec2(A,1.),p_corner);}
`;
export const VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}`;
