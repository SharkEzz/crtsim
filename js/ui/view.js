import { $, P, calm, state } from './state.js';

/* view */
export const st=$('stage');
export function fit(){const r=$('stage').getBoundingClientRect();state.tube.resize(Math.max(50,r.width),Math.max(50,r.height),Math.min(devicePixelRatio||1,3));if(state.tube.mode!=='free'){state.tv=state.tube.fit();state.tube.view={...state.tv};}state.tube.caseDirty=true;}
export function zoom(m){state.tube.mode=m;state.tv=state.tube.fit(m);if(calm)state.tube.view={...state.tv};$('bZoom').textContent=m==='monitor'?'Zoom in':'Zoom out';}
export const togZ=()=>zoom(state.tube.mode==='monitor'?'glass':'monitor');
export const lims=()=>{const f=state.tube.fit('monitor');state.tv.s=Math.min(f.s,Math.max(1/(105*46),state.tv.s));if(state.tv.s>=f.s*.999){state.tube.mode='monitor';state.tv=f;}state.tv.x=Math.max(-1.7,Math.min(1.7,state.tv.x));state.tv.y=Math.max(-1.8,Math.min(1.3,state.tv.y));$('bZoom').textContent=state.tube.mode==='monitor'?'Zoom in':'Zoom out';};
export const xy=e=>{const r=st.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];};
export const hit=([x,y])=>{const b=(cx,w,h)=>Math.abs(x-cx)<w&&Math.abs(y+1.35)<h;return b(1.37,.12,.075)?'pow':b(1.02,.08,.06)?'deg':Math.hypot(x-.42,y+1.35)<.1?'bright':Math.hypot(x-.68,y+1.35)<.1?'contrast':null;};
/* pointer -> faceplate -> deflection -> picture, the same path the shader takes */
export function pick(e){const[X,Y]=state.tube.toTube(...xy(e)),cx=P.curveX,cy=P.curveY,sf=(x,y)=>{const z=.5*(cx*x*x*.56+cy*y*y),a=x*(1+z*.3),b=y*(1+z*.3);return[a*(1+.16*(cx*cx*a*a*.56+cy*b*b*.5)),b*(1+.16*(cy*cy*b*b+cx*a*a*.5))];},A=1.33333,r=sf(X,Y);let x=r[0]*A/sf(A,0)[0],y=r[1]/sf(0,1)[1];const inside=Math.abs(x)<A&&Math.abs(y)<1;x-=P.hpos;y-=P.vpos;const a=P.rot*Math.PI/180,c=Math.cos(a),s=Math.sin(a);[x,y]=[c*x+s*y,-s*x+c*y];x*=1+P.trap*y*.5+P.pin*.18*(y*y-.5);y*=1+P.pin*.14*(x*x*.56-.5);x+=P.linH*.16*(x*x*.56-.5)+P.skew*.18*y;y+=P.linV*.2*(y*y-.5)+P.bow*.13*(x*x*.56-.5);const u=x/(A*P.hsize)*.5+.5,v=.5-y/P.vsize*.5;return{u:Math.max(0,Math.min(.999,u)),v:Math.max(0,Math.min(.999,v)),inside};}
