import { GL_COMMON, GL_TUBE } from './common.js';

export const FS_CASE =
  GL_COMMON +
  GL_TUBE +
  `
uniform sampler2D tNoise,tDecal;uniform vec2 uRes,uC,uKnob;uniform float uS,p_reflect,p_dust,p_smudge,p_crack,p_yellow,p_caseCol,p_tint,uPow,p_winL,p_lampL,p_matte,p_scratch,p_desk;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;
const vec2 CC=vec2(0.,-.17),CB=vec2(1.66,1.37);
float nz(vec2 p){return texture(tNoise,p).r;}
float fb(vec2 p){return nz(p)*.5+nz(p*2.1+.3)*.27+nz(p*4.3+.7)*.15+nz(p*9.1)*.08;}
float knob(vec2 p,vec2 c,float a){vec2 d=p-c;float l=length(d);float h=smoothstep(.078,.066,l)*.05;
 float rib=sin(atan(d.y,d.x)*36.)*.003*smoothstep(.055,.065,l)*smoothstep(.08,.07,l);
 vec2 u=vec2(sin(a),cos(a));float along=dot(d,u);float side=abs(dot(d,vec2(u.y,-u.x)));
 return h+rib-.012*smoothstep(.006,.003,side)*step(.02,along)*step(along,.062);}
float H(vec2 p){
 float dc=sdR(p-CC,CB,.085);if(dc>0.)return -.3;
 float e=clamp(1.+dc/.075,0.,1.);float h=-.075*(1.-sqrt(max(0.,1.-e*e)));
 float dB=sdR(p,vec2(A+.085,1.09),.10),dG=glassD(surf(p));
 if(dB<0.){float t=clamp(dG/max(dG-dB,1e-4),0.,1.);h=-.15*(1.-t*t*.35-t*.65);}
 else h-=.018*exp(-dB*60.);
 float ch=p.y+1.155;h-=.014*smoothstep(.007,.002,abs(ch));
 if(p.y<-1.19){
  h+=knob(p,vec2(.42,-1.35),uKnob.x)+knob(p,vec2(.68,-1.35),uKnob.y);
  float b=sdR(p-vec2(1.37,-1.35),vec2(.115,.062),.018);h-=.014*smoothstep(.014,.004,abs(b-.006));h+=(uPow>.5?-.004:.022)*smoothstep(0.,-.016,b);
  b=sdR(p-vec2(1.02,-1.35),vec2(.065,.042),.014);h-=.012*smoothstep(.012,.003,abs(b-.006));h+=.014*smoothstep(0.,-.014,b);
  /* speaker slots */ vec2 s=p-vec2(-.42,-1.35);if(abs(s.x)<.36&&abs(s.y)<.09){float g=abs(fract(s.x/.032)-.5)*.032;h-=.03*smoothstep(.008,.004,g)*smoothstep(.09,.082,abs(s.y));}
 }
 return h;}
vec3 plastic(){vec3 b=p_caseCol<.5?vec3(.62,.575,.475):p_caseCol<1.5?vec3(.115,.112,.108):p_caseCol<2.5?vec3(.03,.03,.032):p_caseCol<3.5?vec3(.40,.41,.40):p_caseCol<4.5?vec3(.30,.155,.07):p_caseCol<5.5?vec3(.72,.72,.70):p_caseCol<6.5?vec3(.27,.31,.12):p_caseCol<7.5?vec3(.50,.045,.03):vec3(.66,.22,.03);
 return mix(b,b*vec3(1.02,.80,.42)+vec3(.02,.01,0),p_yellow*.8);}
/* what the glass faces: a window with a blind, a lamp, a dim room */
vec3 env(vec2 d){vec3 c=vec3(.030,.027,.024)*(1.+.8*d.y);
 vec2 w=(d-vec2(-.46,.40))*mat2(1.,.05,-.10,1.);float s=.03+.22*p_matte;
 float win=smoothstep(s,-s,abs(w.x)-.19)*smoothstep(s,-s,abs(w.y)-.25);
 win*=1.-.85*smoothstep(.018,.006,abs(w.x));win*=1.-.85*smoothstep(.018,.006,abs(w.y-.02));
 float bl=mix(.62+.38*smoothstep(-.35,.35,sin(w.y*150.)),.8,smoothstep(0.,.25,p_matte));win*=mix(1.,bl,smoothstep(-.02,.04,w.y));
 c+=win*vec3(.60,.74,.95)*(1.05+w.y*1.4)*p_winL;
 vec2 l=d-vec2(.62,.52);c+=vec3(1.,.66,.34)*(.9*exp(-dot(l,l)*mix(150.,9.,p_matte))*mix(1.,.25,p_matte)+.10*exp(-dot(l,l)*14.))*p_lampL;
 float hd=smoothstep(.03,-.03,length((d-vec2(.05,-.02))*vec2(1.,.8))-.13);float sh=smoothstep(.04,-.04,length((d-vec2(.05,-.55))*vec2(.75,1.))-.36);
 c*=1.-.55*max(hd,sh);return c;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*uRes)*uS+uC;vec2 r=surf(p);float dG=glassD(r);
 vec3 c;vec4 x=vec4(0);
 float dc=sdR(p-CC,CB,.085);
 if(dG<0.){
  /* glass */
  vec2 n=vec2(p_curveX*.56*p.x,p_curveY*p.y);vec2 d=n*1.7+p*.22;
  float sm=0.;if(p_smudge>0.){float f=fb(r*.35+.17);float sw=fb(vec2(r.x*.9+r.y*.5,r.y*.16-r.x*.05)+.4);
   vec2 fp=r-vec2(.74,-.42);float pr=0.;for(int i=0;i<3;i++){vec2 g=fp-vec2(float(i)*.13-.1,-.06*float(i*i)+.09*float(i));g=mat2(.94,.34,-.34,.94)*g;float ell=length(g*vec2(1.35,1.));
     pr+=smoothstep(.052,.036,ell)*(.35+.65*smoothstep(-.3,.5,sin(length(g*vec2(1.5,1.)-vec2(0.,.012))*820.)))*nz(g*3.+float(i));}
   sm=p_smudge*(smoothstep(.42,.72,f)*.6+smoothstep(.48,.7,sw)*.5+pr*1.1);}
  float fr=.04+.5*pow(clamp(length(n)*.55,0.,1.),3.);
  vec3 rf=env(d);if(p_smudge>0.)rf=mix(rf,vec3(.12,.12,.12)*(.6+.8*rf.b),clamp(sm*.5,0.,.6));
  c=rf*fr*5.*p_reflect*(1.-.35*p_matte)+p_matte*.0035*(1.+.6*texture(tNoise,r*2.7).g);
  if(p_scratch>0.){float sc=0.;for(int i=0;i<26;i++){vec3 h=h3(i,77,5),g=h3(i,78,5);if(g.z>p_scratch)continue;vec2 a=(h.xy*2.-1.)*vec2(A,1.);float an=h.z*3.14;vec2 u=vec2(cos(an),sin(an));vec2 d=r-a;float al=dot(d,u),ac=dot(d,vec2(-u.y,u.x))+al*al*(g.x-.5)*.5;float ln=.05+.5*g.y*g.y;sc=max(sc,smoothstep(.0011+uS*.8,.0002,abs(ac))*smoothstep(ln,ln*.5,abs(al))*(.3+.7*nz(vec2(al*2.,g.x))));}x.w=0.;x.x+=sc*.55;}
  float T=p_tint;c+=vec3(.036,.039,.037)*T*T*(.55+.35*dot(normalize(vec3(-n,1.)),normalize(vec3(-.3,.6,.7))));
  c*=mix(.45,1.,smoothstep(0.,-.07,dG));
  /* dust */
  float du=0.;if(p_dust>0.){vec2 g=r*MM*.55;for(int o=0;o<2;o++){vec2 id=floor(g);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec3 h=h3(int(id.x)+i,int(id.y)+j,31+o);if(h.z<p_dust*.16){vec2 dd=g-id-vec2(i,j)-h.xy;float a=h.x*6.3;float ln=h.y<.05?.16:1.;dd=mat2(cos(a),sin(a),-sin(a),cos(a))*dd;dd.y+=ln<1.?dd.x*dd.x*.7:0.;dd.x*=ln;float R=.035+.07*h.y*h.x;float px=uS*MM*(o==0?.55:1.6);du+=smoothstep(R+px,R-px*.3,length(dd))*min(1.,R/px*1.2)*(.25+.75*h.x*h.x);}}g*=2.9;}
   du+=p_dust*.22*smoothstep(-.55,-1.,r.y)*fb(r*1.7);du+=p_dust*.05*fb(r*2.3);}
  x.x=min(x.x+du,1.5);x.w=sm;
  /* cracked safety glass */
  if(p_crack>0.){ /* radial fractures from the impact, joined by chords into shards */
   vec2 d2=r-vec2(.50,.34);float R=length(d2),th=atan(d2.y,d2.x);
   vec2 wb=vec2(nz(r*.8+.2),nz(r*.8+.6))-.5;vec2 e2=d2+wb*.10*min(R*2.,1.);float Rw=length(e2);th=atan(e2.y,e2.x);
   const float nR=13.;float k=floor(th/TAU*nR),cr=0.,sh=k;
   #define RA(j) (((j)+.5+(h1(mod((j)+nR,nR))-.5)*.8)/nR*TAU)
   if(th<RA(k))k-=1.;float a0=RA(k),a1=RA(k+1.);vec2 u0=vec2(cos(a0),sin(a0)),u1=vec2(cos(a1),sin(a1));
   for(int j=0;j<2;j++){vec2 u=j==0?u0:u1;float id=mod(k+float(j)+nR,nR),len=.30+p_crack*2.3*h1(id+20.);
    float al=dot(e2,u),dd=abs(e2.x*u.y-e2.y*u.x);if(al>0.&&al<len){float w=mix(.0034,.0007,al/len);float lum=.35+.65*nz(vec2(al*1.7,id*.137));cr=max(cr,smoothstep(w+uS*.9,w*.3,dd)*lum*(1.-.6*al/len));}}
   for(int j=1;j<6;j++){float f=float(j),R0=.055*f*(1.+.42*f);float id=mod(k+nR,nR),i1=mod(k+1.+nR,nR);
    vec2 A0=u0*R0*(.8+.4*h1(id+f*7.)),A1=u1*R0*(.8+.4*h1(i1+f*7.));vec2 t=normalize(A1-A0);float sd=dot(e2-A0,vec2(t.y,-t.x));
    if(sd>0.)sh+=17.;if(h1(id*3.1+f*1.7)<p_crack*(1.05-.14*f)){float w=.0011;cr=max(cr,smoothstep(w+uS*.9,w*.3,abs(sd))*(.25+.55*nz(vec2(id*.21+f*.3,dot(e2,t)*1.3))));}}
   float cz=smoothstep(.040,.0,R);cr=max(cr,cz*(.25+.9*texture(tNoise,d2*4.).g));
   x.y=cr*.75;x.z=(h1(sh*1.37)-.5)*.010*smoothstep(1.6*p_crack+.1,.05,R);
   c+=cr*(.06+.55*max(0.,env(d).b));c*=1.+(h1(sh*2.1)-.5)*.5*smoothstep(1.4*p_crack,.05,R);}
 }else if(dc<0.){
  /* plastic */
  float e=max(uS,.0016);float h0=H(p);vec3 n=normalize(vec3(h0-H(p+vec2(e,0)),h0-H(p+vec2(0,e)),e));
  vec4 g4=vec4(texture(tNoise,p*5.1).g,texture(tNoise,p*5.1+vec2(.005,0)).g,texture(tNoise,p*5.1+vec2(0,.005)).g,0);vec2 g=g4.xx-g4.yz;float fine=smoothstep(.006,.0012,uS);n=normalize(n+vec3(g*.55*fine,0.));
  vec3 L=normalize(vec3(-.42,.78,.62));float df=max(dot(n,L),0.),sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),26.);
  vec3 b=plastic();if(p_caseCol>3.5&&p_caseCol<4.5){float g=fb(vec2(p.x*.22+.02*nz(p*.7),p.y*2.6));b*=.45+1.15*g;b*=.85+.3*nz(vec2(p.x*.6,p.y*9.));}float dB=sdR(p,vec2(A+.085,1.09),.10);
  float isB=smoothstep(uS,-uS,dB);
  vec3 bz=p_caseCol<.5||p_caseCol>3.5?vec3(.040,.038,.035):b*.45;b=mix(b,bz,isB*.0+isB);
  float ao=1.;if(dB<0.){float t=clamp(dG/max(dG-dB,1e-4),0.,1.);ao=mix(.28,1.,t);}
  if(p.y<-1.19){vec2 s=p-vec2(-.42,-1.35);if(abs(s.x)<.36&&abs(s.y)<.09)ao*=1.-.85*smoothstep(-.012,-.024,h0);}
  float grime=p_yellow*.35*smoothstep(.45,.7,fb(p*.5))+p_dust*.18*smoothstep(.02,.0,abs(p.y+1.155));
  b*=1.-grime;b*=.94+.12*fb(p*.23);
  float pool=.55+.65*exp(-dot(p-vec2(-1.2,1.3),p-vec2(-1.2,1.3))*.16);
  c=(b*(df*1.05+.16)+vec3(1.,.95,.88)*sp*(.05+.10*isB))*ao*pool*vec3(1.,.95,.88);
  vec2 dq=(p-vec2(-1.7,-1.56))/vec2(3.4,.425);if(dq.y>0.&&dq.y<1.&&dq.x>0.&&dq.x<1.){vec4 t=texture(tDecal,vec2(dq.x,1.-dq.y));c=mix(c,t.rgb*(df+.2)*pool,t.a);}
  x=vec4(0,0,max(0.,dot(n,normalize(vec3(-p*.9,.55)))),isB);
 }else{
  /* wall and desk */
  float dy=p.y+1.70;float pool=exp(-dot(p-vec2(-2.4,1.9),p-vec2(-2.4,1.9))*.13);
  vec3 wall=vec3(.085,.075,.066)*(.25+1.3*pool)*(.93+.14*fb(p*.4));
  float sh=smoothstep(.75,0.,sdR(p-CC-vec2(.22,-.14),CB,.2));wall*=1.-.62*sh;
  float st=sdR(p-vec2(0.,-1.62),vec2(1.05,.11),.03);
  if(dy>0.){c=wall;if(st<0.){c=plastic()*(.10+.12*smoothstep(-1.60,-1.69,p.y)+.10*smoothstep(-1.682,-1.69,p.y))*(.6+.6*exp(-(p.x+.6)*(p.x+.6)*1.4));}}
  else{float z=1./(1.+(-dy)*1.5);vec2 u=vec2(p.x*z*.45,z*1.7);float gn=fb(vec2(u.x*.35,u.y*5.));
   vec3 dk=p_desk<.5?vec3(.105,.062,.036)*(.55+.9*gn):p_desk<1.5?vec3(.020,.020,.022)*(.9+.2*gn):p_desk<2.5?vec3(.20,.20,.195)*(.95+.1*gn):vec3(.085,.09,.095)*(.8+.4*nz(vec2(u.x*.05,u.y*22.)));
   c=dk*(.35+1.1*exp(-dot(p-vec2(-1.8,-1.9),p-vec2(-1.8,-1.9))*.22));
   c*=1.-.8*exp(dy*9.)*smoothstep(1.35,.95,abs(p.x));c*=smoothstep(0.,-.012,dy)*.6+.4;}
  c*=smoothstep(-uS,uS,dc);x=vec4(0,0,0,dy>0.?0.:2.);
 }
 o0=vec4(c,dG<0.?1.:0.);o1=x;}`;
