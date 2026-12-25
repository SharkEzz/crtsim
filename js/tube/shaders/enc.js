import { GL_COMMON } from './common.js';

export const FS_ENC =
  GL_COMMON +
  `
uniform sampler2D tSrc;uniform float N,SW,uCyc,p_ghost,p_ghostD,uNoise,p_herr,uTime,uPar,uPal,p_tape,p_track,p_drop;uniform int uFrame;out vec4 o;
vec3 yiq(vec3 c){return vec3(dot(c,vec3(.299,.587,.114)),dot(c,vec3(.596,-.274,-.322)),dot(c,vec3(.211,-.523,.312)));}
float sig(float x,float l){if(x<0.||x>1.)return 0.;vec3 q=yiq(texture(tSrc,vec2(x,(l+.5)/N)).rgb);
 float ph=TAU*(x*uCyc+.5*l+.5*uPar);return q.x+q.y*cos(ph)+(uPal>.5&&mod(l,2.)>.5?-1.:1.)*q.z*sin(ph);}
void main(){float l=floor(gl_FragCoord.y),x=gl_FragCoord.x/SW;
 float s=sig(x,l);
 if(p_ghost>0.)s=s*(1.-.25*p_ghost)+p_ghost*(.55*sig(x-p_ghostD,l)-.22*sig(x-p_ghostD*2.3,l));
 s+=p_herr*.22*sin(TAU*(x*61.3+l*.37+uTime*7.1)+2.*sin(uTime*1.7+l*.02));
 int xi=int(gl_FragCoord.x),li=int(l);
 vec3 n=h3(xi,li,uFrame),n2=h3(xi/2,li,uFrame+77);
 s+=uNoise*(gs(n)*.55+gs(n2)*.75);
 vec3 im=h3(xi/9,li,uFrame*3+1);if(im.x>1.-uNoise*uNoise*.02)s+=(im.y-.3)*1.6*uNoise;
 /* video tape: streaky luma noise, a mistracked band, oxide dropouts */
 if(p_tape>0.){s+=p_tape*(gs(h3(xi/26,li,uFrame+5))*.075+gs(h3(xi/5,li,uFrame+9))*.07);}
 if(p_track>0.){float v=l/N,c=fract(.80+.10*sin(uTime*.6)+.05*sin(uTime*1.7)),b=smoothstep(.085*p_track+.03,.0,abs(v-c))+smoothstep(.03,.0,abs(v-c+.33))*.6*p_track;
  float g=h3(xi/3,li,uFrame+21).x;s=mix(s,step(.52,g)*(.35+1.1*h3(xi/14,li,uFrame+3).y)*step(.3,h3(xi/90,li,uFrame+4).x),clamp(b*p_track*1.3,0.,.95));}
 if(p_drop>0.){for(int k=0;k<2;k++){vec3 d=h3(li,uFrame*2+k,41);if(d.x<p_drop*p_drop*.035){float t=(x-d.y)/(.02+.16*d.z);if(t>0.&&t<1.)s=mix(s,1.15*(1.-t)+.1*n.x,.92);}}}
 o=vec4(s,0,0,1);}`;
