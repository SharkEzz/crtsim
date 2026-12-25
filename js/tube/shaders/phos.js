import { GL_COMMON, GL_TUBE } from './common.js';

export const FS_PHOS =
  GL_COMMON +
  GL_TUBE +
  `
uniform sampler2D tS0,tS1,tPrevS,tPrevA,tBurn,tNoise;
uniform vec2 uRes,uC,uC0;uniform float uS,uS0,N,uHs,uVs,uGain,uField;
uniform float p_linH,p_linV,p_bow,p_skew,p_swim,p_ion,p_shut,p_hpos,p_vpos,p_rot,p_pin,p_trap,p_spot,p_grow,p_cornerFocus,p_convX,p_convY,p_convC,p_purity,p_retrace,p_mask,p_maskStr,p_pitch,p_minPx,p_grain,p_age,p_burn,p_aglow;
uniform float uMono,uT0,uDT,uDt,uScan,uTa,uDeg,uTime,uLaceOff,uBright;uniform vec3 uTau,uMag,uRes2;uniform mat3 uFast,uSlow;
layout(location=0) out vec4 oS;layout(location=1) out vec4 oA;layout(location=2) out vec4 oL;
/* band-limited stripe train: Fourier series, harmonics fade before they can alias */
float bl(float n,float f){float x=3.14159*n*f;return (x<1e-3?1.:sin(x)/x)*smoothstep(.5,.36,n*f);}
float stripe(float x,float w,float f){float s=w;for(float n=1.;n<5.;n++)s+=2.*sin(3.14159*n*w)/(3.14159*n)*cos(TAU*n*x)*bl(n,f);return s/w;}
vec3 mask(vec2 mm,float pxmm){
 float P=max(p_pitch,p_minPx*pxmm),f=pxmm/P;vec2 q=mm/P;vec3 m;
 if(p_mask<1.5){m=vec3(stripe(q.x,.27,f),stripe(q.x-.3333,.27,f),stripe(q.x-.6667,.27,f));
  /* damper wires */float dw=min(abs(mm.y-35.),abs(mm.y+35.));m*=1.-.35*smoothstep(max(.09,pxmm),0.,dw);}
 else if(p_mask<2.5){m=vec3(stripe(q.x,.27,f),stripe(q.x-.3333,.27,f),stripe(q.x-.6667,.27,f));
  float col=mod(floor(q.x+.1667),2.)*.5;m*=mix(1.,stripe(q.y*.72+col,.80,f*1.35),.9*smoothstep(.34,.24,f));}
 else{ /* hexagonal dot triads */
  for(int c=0;c<3;c++){vec2 d=q*1.1547*vec2(1,1);d.x-=float(c)*.5774;
   float k=(cos(TAU*d.y)*smoothstep(.27,.17,f)+cos(TAU*(.8660*d.x+.5*d.y))+cos(TAU*(.8660*d.x-.5*d.y)))*bl(1.,f*1.1547);
   float h=(k+1.5)/4.5;float hard=smoothstep(.27,.12,f);m[c]=mix(1.+.667*k,smoothstep(.30,.72,h)*2.75,hard*.85);}
 }
 /* below ~5 px per triad, ease off: clipping a barely sampled pattern makes moire */
 return mix(vec3(1),max(m,0.),p_maskStr*mix(.42,1.,smoothstep(.33,.19,f)));}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*uRes)*uS+uC;vec2 r=surf(p);float dG=glassD(r);
 oS=vec4(0);oA=vec4(0);oL=vec4(0,0,0,1);
 if(dG>uS*2.)return;
 vec2 pv=((p-uC0)/uS0+.5*uRes)/uRes;vec3 S=vec3(0),Af=vec3(0);
 if(all(greaterThan(pv,vec2(0)))&&all(lessThan(pv,vec2(1)))){S=texture(tPrevS,pv).rgb;Af=texture(tPrevA,pv).rgb;}
 /* stray fields: hand magnet, residual magnetisation, degauss coil */
 vec2 q=r;float pur=0.;
 for(int i=0;i<2;i++){vec3 m=i==0?uMag:uRes2;if(m.z==0.)continue;vec2 d=r-m.xy;float g=m.z*exp(-dot(d,d)*(i==0?5.:3.2));q+=vec2(-d.y,d.x)*g*.55+d*g*.30;pur+=g*2.6;}
 if(uDeg>0.){float w=uTime*92.;q+=uDeg*vec2(.045*sin(r.y*3.1+w)+.02*sin(r.y*9.-w*1.7),.035*sin(r.x*2.7+w*1.13));pur+=uDeg*(1.4*sin(w*.31+r.x*2.+r.y*1.4)+.8*sin(w*.53-r.y*3.));}
 /* deflection */
 q-=vec2(p_hpos,p_vpos);float a=p_rot*TAU/360.;q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
 q.x*=1.+p_trap*q.y*.5+p_pin*.18*(q.y*q.y-.5);q.y*=1.+p_pin*.14*(q.x*q.x*.56-.5);
 q.x+=p_linH*.16*(q.x*q.x*.56-.5)+p_skew*.18*q.y+p_swim*.035*sin(q.y*2.9+uTime*2.3);q.y+=p_linV*.20*(q.y*q.y-.5)+p_bow*.13*(q.x*q.x*.56-.5)+p_swim*.012*sin(uTime*2.3+1.);
 vec2 uv=q/vec2(A*uHs,uVs)*.5+.5;uv.y=1.-uv.y;
 float pxl=uS*N/(2.*uVs);
 float cf=clamp(dot(r,r)/2.4,0.,1.);cf*=cf;
 float s0=(p_spot*(1.+p_cornerFocus*2.4*cf))/MM*N/(2.*uVs);
 float fc=clamp(p_cornerFocus*cf*1.3,0.,1.);
 vec3 dep=vec3(0),dl=vec3(0),tot=vec3(0);
 vec2 cv=vec2(p_convX,p_convY)/MM+vec2(p_convC*1.6/MM)*q*vec2(1.,-.8)*dot(q,q)*.8;
 vec2 sc=vec2(1./(2.*A*uHs),-1./(2.*uVs));
 float st=max(1.,floor(s0*(1.+p_grow)*.95));
 for(int c=0;c<3;c++){
  if(uMono>.5&&c>0)break;
  vec2 o=uMono>.5?vec2(0):(c==0?cv:c==2?-cv*vec2(1.1,.8):vec2(0));vec2 w=uv+o*sc;
  if(w.x<-.02||w.x>1.02)continue;
  float y=w.y*N-uLaceOff,k0=floor((y-.5)/st+.5);
  for(int k=-2;k<=2;k++){
   float i=(k0+float(k))*st;if(i<0.||i>=N)continue;
   vec2 t=vec2(w.x,(i+.5)/N);float I=texture(tS0,t)[c];if(fc>0.)I=mix(I,texture(tS1,t)[c],fc);
   if(st>3.){for(int m=1;m<5;m++)I+=texture(tS0,vec2(w.x,(i+.5+st*float(m)*.2)/N))[c];I*=.2;}
   if(w.x<0.||w.x>1.)I*=0.;
   if(I<1e-5)continue;
   float sg=s0*(1.+p_grow*sqrt(min(I,1.6)));sg=sqrt(sg*sg+.10*pxl*pxl);
   float d=(y-i-.5)/sg;float g=I*st*exp(-.5*d*d)/(sg*2.5066);
   /* when did the beam last cross this spot? */
   float ph=(i+clamp(w.x,0.,1.)*.84)/N*.925;float t1=uT0+uDT-ph;
   float hits=floor(t1)-floor(uT0-ph);float tl=fract(t1)/uField;
   float eR=hits*uScan,eS=uDT*(1.-uScan);float tau=uTau[c];float xh=exp(-tl/tau),xs=uDt/tau;float ms=(1.-exp(-xs))/xs;
   dep[c]+=g*(eR*xh+eS*ms);dl[c]+=g*(eR*(1.-xh)+eS*(1.-ms));
   tot[c]+=g*mix(1.,min(hits,1.),uScan>.02?1.:0.);
  }}
 if(uMono>.5){dep=dep.xxx;dl=dl.xxx;tot=tot.xxx;}
 vec3 k=exp(-uDt/uTau);vec3 lf=S*(1.-k)+dl;S=S*k+dep;
 Af=Af/(1.+uDt/uTa*(.12+sqrt(Af)));Af=max(Af,min(tot,vec3(2.)));
 vec3 L=lf*uGain;
 if(p_retrace>0.){ /* vertical retrace strokes left visible by a blanking fault */
  float z=uv.y*9.+uv.x*.5;float d=abs(fract(z)-.5)/9.*2.*uVs;float w=.5/MM+uS*.4;
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)L+=p_retrace*.045*exp(-d*d/(w*w));}
 /* purity: beams landing on their neighbours' phosphor */
 vec2 nq=r*.11+.3;float pn=(texture(tNoise,nq).r-.5)*2.;
 vec3 ag=Af*p_aglow;
 if(uMono<.5){float z=pur+p_purity*pn*3.;float m=clamp(abs(z),0.,1.)*.85;L=mix(L,z>0.?L.gbr:L.brg,m*.6);
  /* each gun misses its own dots by a different amount, so even white takes on colour */
  float zz=z*2.2;L*=max(vec3(0),1.+min(1.,abs(z)*1.6)*.75*vec3(sin(zz),sin(zz-2.094),sin(zz+2.094)));}
 vec3 col=uFast*L*(1.-.5*p_aglow)+uSlow*ag;
 vec2 mm=r*MM;
 if(p_mask>.5)col*=mask(mm,uS*MM);
 float gr=texture(tNoise,mm*.045).g+texture(tNoise,mm*.017+.4).b-1.;col*=max(0.,1.+gr*p_grain*1.5);
 if(p_burn>0.){float b=texture(tBurn,clamp(vec2(r.x/(A*.94),-r.y/.94)*.5+.5,0.,1.)).r;col*=1.-.62*p_burn*b;}
 if(p_age>0.){float e=1.-p_age*(.32*smoothstep(.2,1.5,length(r*vec2(.75,1.)))+.30*texture(tNoise,r*.16+.1).r+.12);col*=max(e,.05);}
 if(p_ion>0.)col*=1.-p_ion*.86*exp(-dot(r,r)*16.);
 /* camera shutter out of step with the scan */ if(p_shut>0.){float b=fract(r.y*.5+uTime*.19);col*=1.-p_shut*.72*smoothstep(0.,.07,b)*smoothstep(.46,.36,b);}
 col*=smoothstep(uS,-uS,dG);
 oS=vec4(min(S,vec3(60)),1);oA=vec4(Af,1);oL=vec4(clamp(col,0.,40.),1);}`;
