import { GL_COMMON } from './common.js';

export const FS_DEC =
  GL_COMMON +
  `
uniform sampler2D tSrc,tEnc;
uniform float N,SW,uCyc,uTime,uPar,uComp,uRoll,uArc,uArcV,uHs,uNoise,p_sharp,p_ring,p_bleed,p_hue,p_sat,p_hum,p_jitter,p_flag,p_hhold,p_contrast,p_gamma,uBright,uMono,uGate,uPal,p_phase,p_chromaD,p_tape,p_track,p_head;
uniform vec3 uGun;uniform int uFrame;out vec4 o;
void main(){
 float ln=floor(gl_FragCoord.y),u=gl_FragCoord.x/SW,v=(ln+.5)/N;
 const float VA=.925,HA=.84;
 float tv=fract(v*VA+uRoll);float sl=floor(tv/VA*N);bool blank=tv>VA;
 vec3 hh=h3(int(ln),uFrame,5),hs=h3(int(ln)/9,uFrame/3,9);
 float dx=(gs(hh)*.9+gs(hs)*1.1)*p_jitter*.03;
 dx+=p_flag*.16*exp(-v*13.)*(sin(uTime*2.3)+.5*sin(uTime*7.7+v*20.)+.3);
 if(p_tape>0.)dx+=p_tape*(.0035*gs(h3(int(ln)/3,uFrame,61))+.004*sin(v*9.+uTime*3.1)*sin(uTime*1.3+v*31.));
 if(p_track>0.){float c=fract(.80+.10*sin(uTime*.6)+.05*sin(uTime*1.7));dx+=p_track*.05*smoothstep(.12,0.,abs(v-c))*gs(hs);}
 if(p_head>0.){float e=smoothstep(1.-.05*p_head-.012,1.,v);dx+=p_head*e*(.10+.05*gs(hh)+.03*sin(uTime*7.));}
 dx+=p_hum*.006*sin(TAU*(v*1.-uTime*.31));
 if(p_hhold>0.){float e=p_hhold;float w=uTime*.9;dx+=e*(v-.5)*(2.6+2.2*sin(w)+1.4*sin(w*2.7))+e*e*.35*sin(v*23.+uTime*9.)+e*gs(hs)*.12;}
 dx+=uArc*(.5*exp(-pow((v-uArcV)*14.,2.))*(hh.x-.3)+.03*gs(hh));
 float th=fract(u*HA+dx+4.);blank=blank||th>HA;float x=th/HA;
 vec3 q=vec3(0);
 if(!blank){
  vec3 rgbp=vec3(0);
  if(uComp<1.){ /* component path: amplifier bandwidth + overshoot */
   float s1=mix(4.5,.55,p_sharp);vec3 a=vec3(0),b=vec3(0);float wa=0.,wb=0.;
   for(int k=-9;k<=9;k++){float f=float(k);float w=exp(-.5*f*f/(s1*s1)),w2=exp(-.5*(f+3.)*(f+3.)/(s1*s1*3.+4.));
    float xx=x+f/SW;vec3 c=xx<0.||xx>1.?vec3(0):texture(tSrc,vec2(xx,(sl+.5)/N)).rgb;a+=c*w;b+=c*w2;wa+=w;wb+=w2;}
   a/=wa;b/=wb;a+=(a-b)*p_ring;a+=uNoise*.6*gs(h3(int(gl_FragCoord.x)/2,int(ln),uFrame));
   rgbp=vec3(dot(a,vec3(.299,.587,.114)),dot(a,vec3(.596,-.274,-.322)),dot(a,vec3(.211,-.523,.312)));
  }
  vec3 cmp=vec3(0);
  if(uComp>0.){ /* composite path: notch luma, synchronous chroma demodulation */
   int X=int(x*SW),Y=int(sl);float sc=mix(5.,22.,p_bleed),Y1=0.,Y2=0.,w2s=0.,ws=0.,yd=0.,wd=0.;vec2 iq=vec2(0);
   for(int k=-28;k<=28;k++){float f=float(k);int xx=X+k;float s=xx<0||xx>=int(SW)?0.:texelFetch(tEnc,ivec2(xx,Y),0).r;
    float ak=abs(f);if(ak<4.5)Y1+=s*(ak>3.5?.5:1.)*.125;
    float g=exp(-.5*f*f/2.6);Y2+=s*g;w2s+=g;
    float d=exp(-.5*(f+5.)*(f+5.)/14.);yd+=s*d;wd+=d;
    float w=exp(-.5*f*f/(sc*sc));int xc=xx-int(p_chromaD*4.);float s3=xc<0||xc>=int(SW)?0.:texelFetch(tEnc,ivec2(xc,Y),0).r;
    float ph=TAU*((float(xc)+.5)/SW*uCyc+.5*sl+.5*uPar+p_phase/360.);iq+=s3*vec2(cos(ph),sin(ph))*w*2.;ws+=w;}
   if(uPal>.5&&mod(sl,2.)>.5)iq.y=-iq.y;
   if(p_tape>0.)iq+=ws*p_tape*vec2(gs(h3(int(sl)/2,uFrame,71)),gs(h3(int(sl)/2,uFrame,72)))*.05+ws*p_tape*vec2(gs(h3(int(u*18.),int(sl)/3,uFrame+73)),gs(h3(int(u*18.),int(sl)/3,uFrame+74)))*.05;
   float L=mix(Y1,Y2/w2s,p_sharp*.62);L+=(L-yd/wd)*p_ring*.8;cmp=vec3(L,iq/ws);
  }
  q=mix(rgbp,cmp,uComp);
  float a=(p_hue)*TAU/360.;q.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.yz*p_sat;
 }else q.x=-.02;
 vec3 c=uMono>.5?vec3(q.x):vec3(q.x+.956*q.y+.621*q.z,q.x-.272*q.y-.647*q.z,q.x-1.106*q.y+1.703*q.z);
 c*=1.+p_hum*.55*sin(TAU*(v*1.-uTime*.31));
 c=c*p_contrast+uBright+uArc*.25*uGate;
 c=pow(clamp(c,0.,1.6),vec3(p_gamma))*uGun;
 o=vec4(c,1);}`;
