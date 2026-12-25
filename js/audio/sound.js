/* ───────────────────────── Sound ─────────────────────────
   Everything is synthesised. Impacts are modal: a bank of damped partials plus shaped noise.
   Continuous parts are tied to the tube: line rate -> whine, field rate -> deflection buzz,
   the rows of the picture -> picture buzz, snow -> hiss, arcs -> snaps. */
const rnd=(s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;})(1984);
/* damped partials [freq, level, decay s, start s] */
function modes(o,sr,L,t0=0,det=0){for(const[f,a,d,s=0]of L){const w=2*Math.PI*f*(1+det*(rnd()-.5))/sr,i0=Math.floor((t0+s)*sr),k=Math.exp(-1/(d*sr)),ph=rnd()*.6;let e=a;for(let i=i0;i<o.length&&e>1e-5;i++){const n=i-i0;o[i]+=Math.sin(w*n+ph)*e*Math.min(1,n/(sr*.00025));e*=k;}}}
/* noise burst through a two-pole bandpass */
function burst(o,sr,t0,f,q,a,d,rise=.0002){const w=2*Math.PI*Math.min(f,sr*.45)/sr,al=Math.sin(w)/(2*q),b0=al/(1+al),a1=-2*Math.cos(w)/(1+al),a2=(1-al)/(1+al);let x1=0,x2=0,y1=0,y2=0;const i0=Math.floor(t0*sr),n=Math.min(o.length-i0,Math.floor(sr*(d*7+rise)));
 const g=a*Math.sqrt(q)*1.6;for(let i=0;i<n;i++){const t=i/sr,e=Math.min(1,t/rise)*Math.exp(-t/d),x=(rnd()*2-1)*e;const y=b0*(x-x2)-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=y;o[i0+i]+=y*g;}}
const SW={
 /* buckling spring: catch, spring ring, hammer on membrane, steel plate */
 spring:(o,sr,big,up)=>{const g=up?.5:1;burst(o,sr,0,5200,1.4,.30*g,.0011);if(!up)burst(o,sr,.0065,3400,1.1,.75,.0019);else burst(o,sr,.004,4300,1.2,.42,.0016);
  modes(o,sr,[[big?118:172,.34*g,.016],[big?236:338,.22*g,.011],[910,.10*g,.008],[1730,.08*g,.006]],up?.003:.0072,.10);
  modes(o,sr,[[2870,.017,.050],[3790,.019,.060],[5130,.012,.042],[7240,.006,.030]],.001,.06);},
 clicky:(o,sr,big,up)=>{const g=up?.45:1;burst(o,sr,0,6400,2.2,.55*g,.0009);if(!up)burst(o,sr,.011,2600,1,.62,.0024);modes(o,sr,[[big?160:228,.24*g,.012],[big?390:512,.15*g,.008],[1460,.07*g,.006]],up?.002:.0112,.12);modes(o,sr,[[6100,.05*g,.006],[8300,.03*g,.005]],0,.05);},
 tactile:(o,sr,big,up)=>{const g=up?.5:1;burst(o,sr,0,2300,1,.34*g,.002);burst(o,sr,up?.002:.009,1250,.9,.80*g,.0034);modes(o,sr,[[big?84:112,.52*g,.024],[big?181:236,.34*g,.017],[570,.16*g,.012],[1120,.07*g,.008]],up?.002:.0092,.10);},
 dome:(o,sr,big,up)=>{const g=up?.38:1;burst(o,sr,0,900,.7,.34*g,.006,.0012);burst(o,sr,.007,1700,.8,.24*g,.003);modes(o,sr,[[big?105:138,.36*g,.014],[big?230:305,.18*g,.010]],.006,.12);}
};
export class Sound{
 constructor(P){this.P=P;this.on=false;this.level=0;this.keyB={};}
 buf(sec,fn,ch=1){const b=this.c.createBuffer(ch,Math.ceil(sec*this.c.sampleRate),this.c.sampleRate);for(let k=0;k<ch;k++)fn(b.getChannelData(k),this.c.sampleRate,k);return b;}
 gain(v,to){const g=this.c.createGain();g.gain.value=v;if(to)g.connect(to);return g;}
 filt(t,f,q,to){const b=this.c.createBiquadFilter();b.type=t;b.frequency.value=f;b.Q.value=q;if(to)b.connect(to);return b;}
 start(ctx){
  const c=this.c=ctx||new(window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});const sr=c.sampleRate;
  this.lim=c.createDynamicsCompressor();Object.assign(this.lim.threshold,{value:-7});this.lim.knee.value=5;this.lim.ratio.value=12;this.lim.attack.value=.0015;this.lim.release.value=.09;
  this.tilt=this.filt('highshelf',2200,.7,this.lim);this.tilt2=this.filt('lowshelf',260,.7,this.tilt);this.master=this.gain(0,this.tilt2);this.lim.connect(c.destination);
  /* small furnished room */
  const ir=this.buf(.34,(o,r,k)=>{let lp=0;for(let i=0;i<o.length;i++){const t=i/r;const a=.55-.42*Math.min(1,t/.2);lp+=(rnd()*2-1-lp)*a;o[i]=lp*Math.exp(-t/.058)*(t<.004?0:1)*.5;}for(const[t,g]of k?[[.0053,.5],[.0117,.33],[.0191,.22]]:[[.0047,.5],[.0131,.3],[.0173,.25]])o[Math.floor(t*r)]+=g;},2);
  const cv=c.createConvolver();cv.normalize=false;cv.buffer=ir;this.room=this.gain(.3,cv);cv.connect(this.master);
  this.bus=this.gain(1,this.master);this.bus.connect(this.room);
  /* cabinet: small plastic box in front of the coils */
  this.cab=this.filt('peaking',310,1.1,this.bus);this.cab.gain.value=5;const c2=this.filt('peaking',1250,1.6,this.cab);c2.gain.value=3;this.box=this.gain(.17,c2);
  const wave=(H)=>{const r=new Float32Array(H.length+1),m=new Float32Array(H.length+1);H.forEach((v,i)=>{m[i+1]=Array.isArray(v)?v[0]:v;r[i+1]=Array.isArray(v)?v[1]:0;});return c.createPeriodicWave(r,m,{disableNormalization:true});};
  /* mains: core hum is at twice the mains frequency, with odd asymmetry */
  this.hum=c.createOscillator();this.hum.setPeriodicWave(wave([.10,.42,.03,[.20,.08],.015,[.13,-.05],.01,.07,.004,.045,0,.03,0,.02,0,.012]));this.gHum=this.gain(0,this.box);this.hum.connect(this.gHum);
  /* vertical deflection: sawtooth with sharp retrace */
  this.def=c.createOscillator();const dh=[];for(let n=1;n<64;n++)dh.push(.34/Math.pow(n,.82)*(n<3?.35:1));this.def.setPeriodicWave(wave(dh));this.gDef=this.gain(0);this.def.connect(this.gDef);this.gDef.connect(this.filt('highpass',150,.7,this.filt('lowpass',3800,.7,this.box)));
  /* flyback: line-rate whine, slightly modulated by field rate and load */
  this.fly=c.createOscillator();this.fly.type='sine';this.fly2=c.createOscillator();this.fly2.type='sine';this.gFly=this.gain(0,this.bus);this.fly.connect(this.gFly);const g2=this.gain(.07,this.gFly);this.fly2.connect(g2);
  this.flyAM=this.gain(0,this.gFly.gain);this.def.connect(this.flyAM);
  /* noise */
  this.noise=this.buf(3.1,(o)=>{for(let i=0;i<o.length;i++)o[i]=rnd()*2-1;});
  const loop=(b,r=1)=>{const s=c.createBufferSource();s.buffer=b;s.loop=true;s.playbackRate.value=r;s.start();return s;};
  this.gHis=this.gain(0,this.box);loop(this.noise).connect(this.filt('highpass',500,.5,this.filt('lowpass',7800,.6,this.gHis)));
  /* breath of ionised air near the anode */
  this.gCor=this.gain(0,this.bus);const cr=this.buf(2.7,(o,r)=>{for(let k=0;k<900;k++){const i=Math.floor(rnd()*(o.length-60)),a=Math.pow(rnd(),5)*.9;for(let j=0;j<44;j++)o[i+j]+=(rnd()*2-1)*a*Math.exp(-j/9);}});loop(cr).connect(this.filt('highpass',3200,.7,this.gCor));
  /* fan */
  this.gFan=this.gain(0,this.bus);const fn=this.filt('lowpass',640,.6,this.gFan);loop(this.noise,.55).connect(fn);loop(this.noise,.83).connect(this.filt('bandpass',1900,.8,this.gain(.12,this.gFan)));const fo=c.createOscillator();fo.setPeriodicWave(wave([.03,.05,.02,.014,.03,.01,.012]));fo.frequency.value=47;fo.connect(this.gFan);fo.start();
  /* picture buzz: two slots, crossfaded */
  this.gBuz=this.gain(0,this.box);this.bz=this.filt('highpass',190,.6,this.filt('lowpass',5200,.6,this.gBuz));this.slot=null;
  /* rain on glass: a bed of fine drops and nearer taps */
  this.gRain=this.gain(0,this.bus);loop(this.noise,.9).connect(this.filt('bandpass',5200,.35,this.gain(.10,this.gRain)));loop(this.noise,.37).connect(this.filt('lowpass',420,.5,this.gain(.30,this.gRain)));
  loop(this.buf(5.3,(o,r)=>{for(let k=0;k<520;k++)burst(o,r,rnd()*5.2,1400+rnd()*4200,2.5+rnd()*4,.05+.30*Math.pow(rnd(),4),.0016+rnd()*.003);for(let k=0;k<34;k++){const t=rnd()*5.1;burst(o,r,t,620+rnd()*500,5,.22*rnd(),.006);modes(o,r,[[1700+rnd()*900,.04,.010]],t);}},2)).connect(this.gRain);
  /* tape transport: head drum at 25 Hz, capstan, belt */
  this.gTap=this.gain(0,this.box);const tp=c.createOscillator();tp.setPeriodicWave(wave([.10,.16,.05,.10,.03,.06,.02,.05,.02,.03,.01,.03]));tp.frequency.value=25;tp.connect(this.gTap);tp.start();loop(this.noise,.7).connect(this.filt('bandpass',2600,.9,this.gain(.22,this.gTap)));loop(this.noise,.31).connect(this.filt('bandpass',330,1.5,this.gain(.35,this.gTap)));
  this.gClk=this.gain(0,this.bus);const tk=this.buf(2,(o,r)=>{for(const[t,f,a]of[[.02,3100,.5],[1.02,2500,.42]]){burst(o,r,t,f,2.2,a,.0016);burst(o,r,t+.019,f*.8,2,a*.35,.0014);modes(o,r,[[1220,a*.12,.012],[2870,a*.09,.02]],t,.02);}});loop(tk).connect(this.gClk);
  /* sound chip: pulse, triangle and noise voices into the same tired speaker */
  this.gMus=this.gain(0,this.filt('lowpass',7200,.6,this.filt('highpass',90,.7,this.bus)));this.waves={};for(const[n,d]of[['p50',.5],['p25',.25],['p12',.125]]){const h=[];for(let k=1;k<40;k++)h.push(2/(k*Math.PI)*Math.sin(Math.PI*k*d));this.waves[n]=wave(h);}
  this.ana=c.createAnalyser();this.ana.fftSize=1024;this.gMus.connect(this.ana);
  this.gMed=this.gain(0,this.bus);
  /* one-shots */
  this.gKey=this.gain(.6,this.bus);this.gSpk=this.gain(.3);this.gSpk.connect(this.filt('highpass',420,.8,this.filt('peaking',2100,1.4,this.filt('lowpass',5200,.7,this.bus))));this.gDsk=this.gain(.4,this.filt('lowpass',4200,.7,this.cab));this.gEv=this.gain(1,this.bus);
  this.hum.start();this.def.start();this.fly.start();this.fly2.start();
  this.make();this.on=true;this.update(true);this.master.gain.setTargetAtTime(this.P().vol*1.25,c.currentTime,.08);return this;}
 make(){
  const both=(n,a)=>this[n]=a;
  /* relay: contact slap, armature bounce, frame */
  both('bRel',this.buf(.18,(o,r)=>{burst(o,r,.001,3600,1.2,.8,.0012);burst(o,r,.0085,2700,1.2,.42,.0014);burst(o,r,.014,3100,1.2,.18,.001);modes(o,r,[[420,.30,.012],[980,.22,.009],[2240,.12,.006]],.001);}));
  /* rocker switch */
  both('bSwi',this.buf(.25,(o,r)=>{burst(o,r,.001,1900,.9,.7,.002);burst(o,r,.021,2500,1,.9,.0018);modes(o,r,[[148,.5,.02],[318,.3,.014],[760,.16,.01]],.021);}));
  /* inrush: the transformer and chassis jump */
  both('bThu',this.buf(1.1,(o,r)=>{modes(o,r,[[47,.75,.085],[71,.42,.07],[128,.3,.06],[205,.16,.05]],.004);for(let i=0;i<o.length;i++){const t=i/r;o[i]+=.22*Math.exp(-t/.10)*Math.sign(Math.sin(2*Math.PI*50*t))*Math.abs(Math.sin(2*Math.PI*50*t))**.5*Math.min(1,t*300);}}));
  /* static charging or collapsing on the glass */
  both('bSta',this.buf(1.7,(o,r)=>{for(let k=0;k<1500;k++){const t=.02+Math.pow(rnd(),1.7)*1.5,i=Math.floor(t*r),a=Math.pow(rnd(),3.2)*.55*Math.exp(-t*1.3)*Math.min(1,.12+t/.22);const L=20+rnd()*50;for(let j=0;j<L&&i+j<o.length;j++)o[i+j]+=(rnd()*2-1)*a*Math.exp(-j/(L*.25));}let p=0;for(let i=0;i<o.length;i++){const x=o[i];o[i]=x-p*.86;p=x;}}));
  /* arc: spark gap, then the chassis answers */
  this.bArc=[0,1,2,3].map(()=>this.buf(.5,(o,r)=>{let t=0;const n=1+Math.floor(rnd()*4);for(let k=0;k<n;k++){o[Math.floor((.001+t)*r)]+=1.2;burst(o,r,.001+t,5200+rnd()*2400,.6,1.1*Math.exp(-k*.7),.0011);burst(o,r,.0015+t,1500,.6,.5*Math.exp(-k*.7),.005);t+=.006+rnd()*.045;}modes(o,r,[[96,.22,.05],[260,.14,.03]],.001,.2);}));
  this.setMains();
  /* floppy: head steps and spindle */
  both('bStp',this.buf(.09,(o,r)=>{burst(o,r,.0005,1500,1.4,.5,.0025);modes(o,r,[[188,.42,.011],[402,.26,.009],[1130,.09,.006]],.0005,.03);}));
  both('bSpn',this.buf(1.6,(o,r)=>{let lp=0;for(let i=0;i<o.length;i++){const t=i/r,e=Math.min(1,t/.18)*Math.min(1,(1.6-t)/.35);lp+=((rnd()*2-1)-lp)*.09;o[i]=e*(lp*.42*(1+.4*Math.sin(2*Math.PI*5*t))+.05*Math.sin(2*Math.PI*150*t)+.03*Math.sin(2*Math.PI*300*t+.6));}}));
  this.makeKeys();}
 setMains(){const f=+this.P().mains;this.mf=f;
  /* degauss: coil current at mains rate dying through a PTC; mask and shield ring along */
  this.bDeg=this.buf(2.4,(o,r)=>{const M=[[164,.20,.55],[227,.26,.42],[311,.17,.50],[468,.13,.33],[643,.09,.28],[905,.06,.22],[1390,.035,.16]].map(m=>[m[0],m[1],m[2],rnd()*6]);
   for(let i=0;i<o.length;i++){const t=i/r,e=Math.exp(-t/.30)*Math.min(1,t*500),w=2*Math.PI*2*f*t;let h=Math.sin(w)*.62+Math.sin(2*w+.4)*.30+Math.sin(3*w+1.)*.20+Math.sin(4*w)*.12+Math.sin(6*w+.7)*.08+Math.sin(9*w)*.04;h=Math.tanh(h*(1+2.2*e))*.62*e;
    let m=0;for(const q of M)m+=q[1]*Math.exp(-t/q[2])*Math.sin(2*Math.PI*q[0]*(1+.004*e)*t+q[3]);o[i]=h+m*(.45+.55*Math.sin(w)*Math.min(1,e*3))*Math.min(1,t*200);}
   modes(o,r,[[58,.75,.07],[92,.4,.055]],.002);burst(o,r,.001,2400,1,.6,.0016);burst(o,r,1.55,3000,1.2,.22,.0012);});}
 makeKeys(){const k=this.P().keys;if(this.kt===k)return;this.kt=k;const f=SW[k]||SW.spring;const mk=(big,up)=>this.buf(.30,(o,r)=>{f(o,r,big,up);if(big&&!up){burst(o,r,.013,1500,1,.20,.003);modes(o,r,[[640,.06,.02],[1310,.04,.016]],.012,.1);}});
  this.keyB={d:[...Array(9)].map(()=>mk(false,false)),u:[...Array(6)].map(()=>mk(false,true)),D:[0,1,2].map(()=>mk(true,false)),U:[0,1,2].map(()=>mk(true,true))};}
 shot(b,to,g=1,rate=1,pan=0,at=0){if(!this.on||!b)return;const c=this.c,s=c.createBufferSource();s.buffer=b;s.playbackRate.value=rate;let n=this.gain(g);s.connect(n);if(pan&&c.createStereoPanner){const p=c.createStereoPanner();p.pan.value=pan;n.connect(p);n=p;}n.connect(to);s.start(c.currentTime+at);s.onended=()=>{n.disconnect();};return s;}
 key(code,up,big){const B=this.keyB[up?(big?'U':'u'):(big?'D':'d')];if(!B)return;let h=0;for(const q of code)h=h*31+q.charCodeAt(0)|0;h=Math.abs(h);this.shot(B[h%B.length],this.gKey,.62+.25*Math.random(),.965+(h%7)*.011+Math.random()*.014,((h>>3)%11-5)*.055);}
 beep(f,d){if(!this.on)return;const c=this.c,t=c.currentTime+.005,o=c.createOscillator(),g=this.gain(0,this.gSpk);o.type='square';o.frequency.value=f;o.connect(g);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.42,t+.001);g.gain.setValueAtTime(.42,t+d);g.gain.linearRampToValueAtTime(0,t+d+.002);o.start(t);o.stop(t+d+.01);}
 disk(n){if(!this.on)return;this.shot(this.bSpn,this.gDsk,.3);let t=.22;for(let k=0;k<n;k++){const m=1+Math.floor(Math.random()*7);for(let j=0;j<m;j++){this.shot(this.bStp,this.gDsk,.55+.2*Math.random(),.96+.08*Math.random(),0,t);t+=.012;}t+=.05+Math.random()*.12;}}
 relay(){this.shot(this.bRel,this.gEv,.5*this.P().aPow);}
 power(on){const p=this.P(),a=p.aPow;this.shot(this.bSwi,this.gEv,.55*a);if(on){this.shot(this.bThu,this.gEv,.75*a,1,0,.03);this.shot(this.bRel,this.gEv,.45*a,1,0,.16);this.shot(this.bSta,this.gEv,1.1*p.aStat*(.4+a*.6),1,0,.35+p.warm*.12);}else{this.shot(this.bRel,this.gEv,.6*a,.92,0,.02);this.shot(this.bThu,this.gEv,.22*a,1.3,0,.02);this.shot(this.bSta,this.gEv,1.3*p.aStat*(.4+a*.6),1.15,0,.03);}}
 degauss(k=1){this.shot(this.bDeg,this.gEv,.85*this.P().aDeg*k);}
 arc(k){if(this.on)this.shot(this.bArc[Math.random()*4|0],this.gEv,(.25+.75*k)*this.P().aStat,.85+.3*Math.random());}
 cut(){if(this.on){this.shot(this.bStp,this.gEv,.35*this.P().aStat+.05,1.5);this.shot(this.bArc[0],this.gEv,.10*this.P().aStat,1.4);}}
 /* v: p50 p25 p12 tri noise; t in context time */
 note(v,f,t,d,vol=.5){if(!this.on)return;const c=this.c;t=Math.max(t,c.currentTime+.002);const g=this.gain(0,this.gMus),e=g.gain;let s;if(v==='noise'){s=c.createBufferSource();s.buffer=this.noise;s.loop=true;s.playbackRate.value=Math.min(4,f/1000);const q=this.filt(f<700?'lowpass':'highpass',f<700?f*2.2:f*2,.8,g);s.connect(q);vol*=.75;}else{s=c.createOscillator();if(v==='tri'){s.type='triangle';vol*=.95;}else s.setPeriodicWave(this.waves[v]||this.waves.p25);s.frequency.value=f;s.connect(g);}
  vol*=.19;e.setValueAtTime(0,t);e.linearRampToValueAtTime(vol,t+.004);if(v==='noise')e.exponentialRampToValueAtTime(.0004,t+d);else{e.setTargetAtTime(vol*.55,t+.012,.07);e.setValueAtTime(vol*.5,Math.max(t+.013,t+d-.012));e.linearRampToValueAtTime(0,t+d);}s.start(t,v==='noise'?Math.random()*2:undefined);s.stop(t+d+.02);s.onended=()=>g.disconnect();(this.live=this.live||new Set).add(s);const o=s.onended;s.onended=()=>{o();this.live.delete(s);};}
 hush(){for(const s of this.live||[])try{s.stop();}catch(e){}}
 /* route a video element: a blend of direct sound and a 5-inch speaker */
 media(el){if(!this.on||el._crt)return;el._crt=true;const s=this.c.createMediaElementSource(el);this.mDry=this.gain(.3,this.gMed);this.mWet=this.gain(.7);this.mWet.connect(this.filt('highpass',260,.8,this.filt('peaking',1700,1.1,this.filt('lowpass',4300,.8,this.gMed))));s.connect(this.mDry);s.connect(this.mWet);}
 tick_(){this.shot(this.bStp,this.gEv,.05,2.2);}
 /* one field of the picture, as a voltage, looped at the field rate */
 picture(rows,field){if(!this.on)return;const c=this.c,sr=c.sampleRate,L=Math.max(64,Math.round(sr/field)),b=c.createBuffer(1,L,sr),o=b.getChannelData(0),n=rows.length;let av=0;
  for(let i=0;i<L;i++){const t=i/L/.925;const v=t<1?rows[Math.min(n-1,t*n|0)]:-.35+(((t-1)*180|0)%2?.16:0);o[i]=v;av+=v;}av/=L;let e=0;for(let i=0;i<L;i++){o[i]-=av;e+=o[i]*o[i];}const k=.30/Math.sqrt(e/L+.006);for(let i=0;i<L;i++)o[i]=Math.tanh(o[i]*k*1.6)*.6;
  const s=c.createBufferSource();s.buffer=b;s.loop=true;s.playbackRate.value=this.br||1;const g=this.gain(0,this.bz),t=c.currentTime;g.gain.linearRampToValueAtTime(1,t+.05);s.connect(g);
  const ph=this.slot?((t-this.slot.t)*(this.br||1))%(L/sr):0;s.start(t,Math.max(0,ph));
  if(this.slot){const q=this.slot;q.g.gain.setValueAtTime(1,t);q.g.gain.linearRampToValueAtTime(0,t+.05);q.s.stop(t+.07);q.s.onended=()=>q.g.disconnect();}this.slot={s,g,t:t-ph};}
 /* st: live tube state {hv, beam, avg, noise, roll, slow, field} */
 update(now,st){if(!this.on)return;st=st||this.st||{hv:0,beam:0,avg:.1,noise:0,roll:0,slow:1,pow:0,deg:0};this.st=st;const p=this.P(),t=this.c.currentTime,k=now?.001:.05;const S=(a,v)=>{if(Math.abs((a._v??1e9)-v)>1e-5){a._v=v;a.setTargetAtTime(v,t,k);}};
  if(+p.mains!==this.mf)this.setMains();if(p.keys!==this.kt)this.makeKeys();
  S(this.master.gain,this.mute?0:p.vol*1.25);S(this.room.gain,p.aRoom*.8);const sl=Math.max(1,st.slow);
  S(this.hum.frequency,this.mf);S(this.gHum.gain,p.aHum*.30*st.pow*(1+.5*st.avg));
  const f=p.field;S(this.def.frequency,Math.max(8,f/sl));S(this.gDef.gain,p.aDefl*.30*st.hv*(1-.92*p.collapse));
  const lf=Math.min(this.c.sampleRate*.47,Math.max(30,f*262.25*Math.pow(2,p.whineT/1200)*(.90+.10*st.hv)*(1-.004*st.avg)/sl));S(this.fly.frequency,lf);S(this.fly2.frequency,lf/2);const lv=p.aWhine*p.aWhine*.15*st.hv*(1+.35*st.avg);S(this.gFly.gain,lv*(sl>1?.7:1));S(this.flyAM.gain,lv*.5);
  S(this.gHis.gain,p.aHiss*.20*Math.min(1,st.noise*1.4)*st.beam);S(this.gCor.gain,p.aStat*(.035+.35*p.arc)*st.hv*st.hv);S(this.gFan.gain,p.aFan*.26);
  this.br=Math.max(.02,(1-st.roll/f)/sl);if(this.slot)S(this.slot.s.playbackRate,this.br);S(this.gBuz.gain,p.aBuzz*.22*st.beam*(p.conn==='rf'?1.8:p.conn==='composite'?1.2:.8));
  S(this.gRain.gain,p.aRain*.55);S(this.gTap.gain,p.aTape*.9*st.pow);S(this.gClk.gain,p.aClock*.30);S(this.gMus.gain,p.aMus);S(this.tilt.gain,p.tone*9);S(this.tilt2.gain,-p.tone*5);S(this.gMed.gain,p.aMed*(st.pow?1:0));if(this.mWet){S(this.mWet.gain,p.medFx*1.5);S(this.mDry.gain,1-p.medFx);}
  S(this.gKey.gain,p.aKey*1.05);S(this.gSpk.gain,p.aBeep*.5);S(this.gDsk.gain,p.aDisk*.5);}
}
