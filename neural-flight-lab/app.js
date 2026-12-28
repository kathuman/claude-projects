// Neural Flight Lab — the page: runs the simulation, trains the network beside it, and draws both.
import { clamp, bend, Pend, Duo, Plane, Net, Trainer } from "./src/core.js?v=0.4.0";
import { gains, pid, level, rig, rng, trial, grade, startAt, fallen, PAIRS, NORMAL, TESTS, SWEEPS, GUST } from "./src/control.js?v=0.4.0";
import { bubbles } from "./src/bubbles.js?v=0.4.0";
import { CHECKPOINTS } from "./src/checkpoints.js?v=0.4.0";
var VERSION = "0.4.0";
const $=id=>document.getElementById(id),TAU=6.28319,OR='#ffcf4a',TICK='#7dd3fc',TE='#7ee0a0',GO='#ffcf4a',GN='#7ee0a0',PK='#ff8a7a',INK='#eaf6ff',DEEP='#082444',GRID='#2a5580',DIM='#8fd0f2';
const P={pend:Pend,duo:Duo,plane:Plane},mk=k=>{const d=CHECKPOINTS[k];return{hist:d.h.map(h=>({e:h[0],w:h[1]})),loss:[...d.loss],at:d.h.length-1,tr:null,on:false,net:null}};
const S={pend:mk('pend'),duo:mk('duo'),plane:mk('plane')},cart=()=>mode!=='plane',duo=()=>mode==='duo';
let mode='pend',drv='net',spd=1,paused=matchMedia('(prefers-reduced-motion:reduce)').matches,sim,trace=[],trail=[],gust=0,over=0,key={},ptr=null,wheel=0,target=200,man=[0,.2],settle=0,down=0,view='learn',io=null,ctl=null,from=null;
const cond={pend:{...NORMAL.pend},duo:{...NORMAL.duo},plane:{...NORMAL.plane}},ki={pend:0,duo:0,plane:0},live={},noise=rng(Date.now());
const cur=()=>S[mode];
function load(){const s=cur(),P0=P[mode];s.net=new Net(P0.inputs.length,P0.outputs.length,s.hist[s.at].w);fresh()}
// the shown network as gains; a running PID controller reads them from the same object
function fresh(){const n=cur().net,t=new Net(n.sz[0],n.sz[3],n.w);Object.assign(live,gains(P[mode],x=>t.run(x)))}
function run(){const r=()=>(Math.random()-.5)*.12;
 // gains only hold near their operating point, so a PID run starts there; from: a case picked on the robustness tab
 if(from)sim=startAt(P[mode],...from);
 else if(duo())sim=Duo.start(r(),r());
 else if(drv==='pid')sim=cart()?Pend.start(Math.random()<.5?.17:-.17):level(target);
 else sim=cart()?Pend.start(Math.PI+.06*(Math.random()<.5?-1:1)):Plane.start();
 if(from&&!cart()){target=100+from[1];$('tgt').value=target}from=null;
 io=rig(P[mode],sim,cond[mode],noise);ctl=pid(P[mode],live,()=>ki[mode]);down=0;sim.target=target;trace=[];trail=[];over=0;gust=0;man=[0,1];settle=0}
/* one simulation step */
function step(){
 const p=P[mode];
 if(over){over+=p.dt;if(over>2.2)run();return}
 const x=io.sense(),net=cur().net;const y=net.run(x);let u=y;
 if(drv==='pid')u=ctl(x);if(down&&duo())u=[0]; // once two poles have fallen, let them drop
 if(drv==='teach')u=p.teach(x);
 if(drv==='you'){
  if(cart()){let v=0;if(key.ArrowLeft)v=-.8;if(key.ArrowRight)v=.8;if(ptr)v=clamp((ptr.wx-sim.x)*1.3,-1,1);u=[v]}
  else{let e=0;if(key.ArrowUp)e=.45;if(key.ArrowDown)e=-.45;if(key.ArrowRight)man[1]=Math.min(1,man[1]+.012);if(key.ArrowLeft)man[1]=Math.max(-1,man[1]-.012);
   if(ptr&&!ptr.aim){e=clamp((ptr.y0-ptr.y)/110,-1,1);man[1]=clamp(ptr.t0+(ptr.x-ptr.x0)/120,-1,1)}u=[e+.08,man[1]]}}
 if(mode==='plane'){sim.target=target;gust=Math.max(0,gust-p.dt)}
 io.act(u,gust?GUST(1.6-gust):0);
 if(duo()){sim.hit=false;wheel=sim.x;settle=Math.abs(sim.a)<.1&&Math.abs(sim.b)<.1?settle+p.dt:0;if(down||fallen(sim)){down+=p.dt;if(down>1.8)run()}else if(cur().on&&sim.t>12)run()}
 else if(cart()){sim.hit=false;wheel=sim.x;settle=Math.cos(sim.a)>.95&&Math.abs(sim.w)<1?settle+p.dt:0;down=Math.cos(sim.a)<.3?down+p.dt:0;if(drv==='pid'&&down>2.5)over=.8;else if(cur().on&&(sim.t>9&&settle<1||sim.t>14))over=2}
 else{if(sim.crash)over=.01;else if(sim.h>1500||sim.x<-300||cur().on&&(sim.t>45||sim.t>9&&sim.ground))run();trail.push([sim.x,sim.h]);if(trail.length>1500)trail.shift()}
 trace.push([sim.t,u,p.teach(x)]);if(trace.length>480)trace.shift()}
/* canvases */
const cv={};for(const id of['c','n','o','l','q','g','v','r1','r2']){const el=$(id);cv[id]={el,x:el.getContext('2d'),w:0,h:0}}
const fit=new ResizeObserver(es=>{const d=Math.min(devicePixelRatio||1,2);for(const e of es){const c=cv[e.target.id];c.w=e.contentRect.width;c.h=e.contentRect.height;c.el.width=c.w*d;c.el.height=c.h*d;c.x.setTransform(d,0,0,d,0,0)}draw()});
for(const k in cv)fit.observe(cv[k].el);
const F="'IBM Plex Mono',ui-monospace,Menlo,monospace";
const txt=(g,s,x,y,z=13,c=INK,al='center')=>{g.font=z+'px '+F;g.fillStyle=c;g.textAlign=al;g.textBaseline='middle';g.fillText(s,x,y)};
const ln=(g,a,b,c,d,col,w=1)=>{g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()};
const dot=(g,x,y,r,f,st=INK,w=2)=>{g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=f;g.fill();if(w){g.strokeStyle=st;g.lineWidth=w;g.stroke()}};
function wheelAt(g,x,y,r,rot){dot(g,x,y,r,DEEP,INK,Math.max(1.5,r*.17));for(let i=0;i<5;i++){const a=rot+i*TAU/5;ln(g,x,y,x+Math.cos(a)*r*.95,y+Math.sin(a)*r*.95,INK,Math.max(1.2,r*.22))}dot(g,x,y,r*.22,INK,INK,0)}
let geo={};
function drawPend(g,W,H){
 const L=sim.L,k=Math.min(W/7.7,H/(2*Math.max(1,duo()?2*L:L)+.55)),cx=W/2,y=H*.5,X=m=>cx+m*k,R=Math.max(8,k*.115);geo={k,cx};
 g.strokeStyle=INK;g.lineWidth=Math.max(2,k*.018);g.beginPath();g.roundRect(X(-3)-R*.4,y-k*.045,6*k+R*.8,k*.09,k*.045);g.stroke();
 const ry=y+k*.4,z=clamp(k*.12,12,24);
 for(let i=-30;i<=30;i++){const M=i%10===0,q=X(i/10);if(!M&&k<60&&i%2)continue;ln(g,q,ry-(M?k*.1:k*.05),q,ry+(M?k*.1:k*.05),M?TICK:'#5f93b8',1.3)}
 for(let i=-3;i<=3;i++){const near=clamp(1-Math.abs(sim.x-i)*2,0,1);txt(g,i*100,X(i),ry+k*.2+z*.35+near*z*.25,z*(1+near*.55))}
 const x=X(sim.x);g.fillStyle=INK;g.fillRect(x-k*.27,y-k*.045,k*.54,k*.09);
 for(const s of[-1,1]){ln(g,x+s*k*.37,y-k*.14,x+s*k*.25,y+k*.16,INK,k*.075);wheelAt(g,x+s*k*.37,y-k*.14,k*.085,wheel/.085);wheelAt(g,x+s*k*.25,y+k*.17,k*.115,wheel/.115)}
 const bx=x+Math.sin(sim.a)*k*L,by=y-Math.cos(sim.a)*k*L;ln(g,x,y,bx,by,INK,Math.max(3,k*.04));
 dot(g,x,y,R,OR,INK,Math.max(2,k*.022));if(duo()){const cx=bx+Math.sin(sim.b)*k*L,cy=by-Math.cos(sim.b)*k*L;ln(g,bx,by,cx,cy,INK,Math.max(3,k*.04));dot(g,cx,cy,R,OR,INK,Math.max(2,k*.022))}dot(g,bx,by,duo()?R*.75:R,OR,INK,Math.max(2,k*.022));
 if(duo()&&down)txt(g,'Fell after '+Math.max(0,sim.t-down).toFixed(1)+' s',W/2,H-16,14,PK);else if(over&&drv==='pid')txt(g,'Fell: outside the range where the gains work',W/2,H-16,14,PK);else if(settle>1)txt(g,'Balanced '+settle.toFixed(0)+' s',W/2,H-16,14,TE);
 const w=cond[mode].wind;if(w)txt(g,(w<0?'← ':'')+'Wind '+Math.abs(w)+' m/s²'+(w>0?' →':''),W-20,20,14,TICK,'right')}
const CL=[[.1,330,1],[.45,400,.7],[.8,270,1.2],[1.15,430,.9],[1.5,350,.8]];
function drawPlane(g,W,H){
 const base=H-clamp(H*.17,54,74),k=(base-26)/470,cam=Math.max(0,sim.h-400),Y=h=>base-(h-cam)*k,px=W*.42,X=m=>px+(m-sim.x)*k*1.3;geo={k,base,cam};
 g.save();g.beginPath();g.rect(0,0,W,H);g.clip();
 for(const[a,h,s]of CL){const sp=W*1.6+200,q=((a*W-sim.x*k*.45)%sp+sp)%sp-100,cy=Y(h);g.fillStyle='#1b5585';g.beginPath();g.ellipse(q,cy,46*s,12*s,0,0,TAU);g.ellipse(q-12*s,cy-9*s,20*s,14*s,0,0,TAU);g.ellipse(q+14*s,cy-7*s,16*s,11*s,0,0,TAU);g.fill()}
 // ground and distance ruler
 const gy=Y(0);if(gy<H+20){g.fillStyle=DEEP;g.fillRect(0,gy,W,H);ln(g,0,gy,W,gy,INK,3);
  const st=k*1.3*100<52?200:100,m0=sim.x-px/(k*1.3),m1=sim.x+(W-px)/(k*1.3);
  for(let m=Math.ceil(m0/(st/10))*(st/10);m<=m1;m+=st/10){const M=Math.round(m)%st===0,q=X(m);ln(g,q,gy+(M?8:12),q,gy+(M?28:22),M?TICK:'#5f93b8',1.2);if(M)txt(g,Math.round(m),q,gy+41,13)}}
 // altitude scale
 for(let h=0;h<=1600;h+=20){const q=Y(h);if(q<8||q>gy+1)continue;const M=h%100===0;ln(g,14,q,M?34:26,q,M?TICK:'#5f93b8',1.2);if(M&&h&&Math.abs(q-Y(sim.h))>18)txt(g,h,40,q,14,INK,'left')}
 if(!sim.crash)txt(g,Math.round(sim.h)+' m',40,Math.max(14,Math.min(gy-12,Y(sim.h))),20,INK,'left');
 const ty=Y(target);g.setLineDash([9,7]);ln(g,W<500?96:110,ty,W-20,ty,TE,2);g.setLineDash([]);dot(g,W-24,ty,9,TE);txt(g,'Target '+target+' m',W-40,ty-13,14,TE,'right');
 g.strokeStyle=GO;g.lineWidth=2;g.beginPath();let f=0;for(const p of trail){const q=X(p[0]);if(q<100)continue;f++?g.lineTo(q,Y(p[1])-14):g.moveTo(q,Y(p[1])-14)}g.stroke();
 if(gust)for(let i=-2;i<3;i++){const q=px+i*34,yy=Y(sim.h)+62-(1.6-gust)*30;ln(g,q,yy+22,q,yy,PK,3);ln(g,q-6,yy+7,q,yy,PK,3);ln(g,q+6,yy+7,q,yy,PK,3)}
 // aircraft, drawn larger than scale
 const s=clamp(W/900,.62,1.05);g.translate(px,Y(sim.h)-19*s);g.rotate(-sim.a);g.scale(s,s);
 g.lineJoin='round';ln(g,16,6,24,14,INK,4);wheelAt(g,24,13,7,sim.ground?sim.x/3:0);ln(g,-52,3,-55,12,INK,3);dot(g,-55,14,4,DEEP);
 g.fillStyle=INK;g.beginPath();g.moveTo(56,-3);g.quadraticCurveTo(52,-14,30,-15);g.lineTo(10,-17);g.lineTo(-30,-12);g.lineTo(-62,-9);g.lineTo(-64,-1);g.quadraticCurveTo(-20,10,26,9);g.quadraticCurveTo(52,8,56,-3);g.fill();
 g.fillStyle='#a9c9de';g.beginPath();g.moveTo(54,2);g.quadraticCurveTo(48,8,26,9);g.quadraticCurveTo(-20,10,-64,-1);g.lineTo(-63,-4);g.quadraticCurveTo(-10,5,54,2);g.fill();
 g.fillStyle='#2f86bd';g.beginPath();g.moveTo(24,-15);g.quadraticCurveTo(10,-29,-6,-26);g.quadraticCurveTo(-18,-22,-24,-13);g.fill();ln(g,4,-27,4,-16,INK,2);
 g.fillStyle=OR;g.beginPath();g.moveTo(-46,-10);g.lineTo(-62,-34);g.lineTo(-72,-34);g.lineTo(-66,-6);g.fill();
 g.beginPath();g.ellipse(6,3,27,4.6,-.04,0,TAU);g.fill();
 g.fillStyle=INK;g.fillRect(-62,-9,16,4);g.save();g.translate(-62,-7);g.rotate(sim.el*.5);g.fillStyle=OR;g.fillRect(-15,-2,15,4);g.restore();
 g.fillStyle=OR;g.beginPath();g.moveTo(55,-9);g.quadraticCurveTo(66,-3,55,3);g.fill();
 g.fillStyle='rgba(255,255,255,'+(.15+.3*sim.thr)+')';g.beginPath();g.ellipse(60,-3,3,27,0,0,TAU);g.fill();
 g.restore();
 if(W>420)txt(g,Math.round(sim.V*3.6)+' km/h   '+(sim.vz>=0?'+':'')+sim.vz.toFixed(1)+' m/s',W-24,22,16,INK,'right');
 const wv=cond.plane.wind;if(wv)txt(g,'Wind '+Math.abs(wv)+' m/s '+(wv>0?'up ↑':'down ↓'),W-24,W>420?46:20,14,TICK,'right');
 if(sim.crash){g.fillStyle='#082444ee';g.fillRect(W/2-120,H*.36-24,240,48);txt(g,'Crashed, restarting',W/2,H*.36,20,PK)}
 else if(Math.abs(sim.alpha)>.29&&!sim.ground)txt(g,'Stall',W/2,24,20,PK)}
function drawNet(){const{x:g,w:W,h:H}=cv.n;if(!W)return;g.clearRect(0,0,W,H);const net=cur().net,z=net.sz,lab=Math.min(132,W*.46),r=z[1]>7?Math.min(8,H/22):9;
 const pos=z.map((n,l)=>Array.from({length:n},(_,i)=>[lab+l*(W-lab-r-4)/3+(l?0:r),H*(i+.5)/n]));
 for(let l=0;l<3;l++)for(let j=0;j<z[l+1];j++)for(let i=0;i<z[l];i++){const w=net.w[net.off[l]+j*(z[l]+1)+i],a=Math.abs(w);if(a<.12)continue;const p=pos[l][i],q=pos[l+1][j];g.globalAlpha=clamp(a*.45,.12,.95);ln(g,p[0],p[1],q[0],q[1],w>0?GN:PK,clamp(a*1.1,.5,5))}
 g.globalAlpha=1;
 z.forEach((n,l)=>pos[l].forEach((p,i)=>{const a=clamp(net.act[l][i],-1,1),t=Math.abs(a),c=a>0?[126,224,160]:[255,138,122];dot(g,p[0],p[1],r,`rgb(${c.map((v,q)=>BASE[q]+(v-BASE[q])*t|0)})`,INK,1.5);if(!l)txt(g,P[mode].inputs[i],lab-7,p[1],13,INK,'right')}))}
function drawOut(){const{x:g,w:W,h:H}=cv.o;if(!W)return;g.clearRect(0,0,W,H);const b=H-20,R=W-46,t1=Math.max(6,sim.t),t0=t1-6,M=cart()?4:100,X=t=>4+(t-t0)/6*(R-4),Y=v=>8+(1-(v/M+1)/2)*(b-16);
 for(let t=Math.ceil(t0);t<=t1;t++){ln(g,X(t),4,X(t),b,GRID);txt(g,t+'.0',clamp(X(t),16,R-8),b+11,13,DIM)}
 for(const v of[M,M/2,0,-M/2,-M]){ln(g,4,Y(v),R,Y(v),GRID);txt(g,v,W-2,Y(v),13,DIM,'right')}
 const n=P[mode].outputs.length,V=(v,q)=>cart()?v*4:q?(v+1)*50:v*100;
 for(const src of drv==='teach'?[1]:[2,1])for(let q=n-1;q>=0;q--){g.strokeStyle=src===2?INK:q?TE:GO;g.globalAlpha=src===2?.65:1;g.setLineDash(src===2?[3,4]:[]);g.lineWidth=src===2?1.5:2.5;g.beginPath();let f=0;for(const p of trace){if(p[0]<t0)continue;const a=X(p[0]),b=Y(V(p[src][q],q));f++?g.lineTo(a,b):g.moveTo(a,b)}g.stroke()}
 g.setLineDash([]);g.globalAlpha=1;
 const u=sim.u;$('ov').textContent=cart()?(u[0]*4+1e-9).toFixed(1).replace('-0.0','0.0')+' m/s':`${(u[0]*100).toFixed(0)}%  ${((u[1]+1)*50).toFixed(0)}%`}
function drawLoss(){const{x:g,w:W,h:H}=cv.l;if(!W)return;g.clearRect(0,0,W,H);const L=cur().loss,b=H-20,l=58,n=Math.max(50,L.length),X=i=>l+i/n*(W-l-8),Y=v=>8+(0-Math.log10(clamp(v,1e-5,1)))/5*(b-12);
 for(let i=0;i<=5;i++){const v=10**-i;ln(g,l,Y(v),W-4,Y(v),GRID);txt(g,v.toFixed(i).replace('0.','.'),l-6,Y(v),13,DIM,'right')}
 g.strokeStyle=TE;g.lineWidth=2;g.beginPath();L.forEach((v,i)=>i?g.lineTo(X(i+1),Y(v)):g.moveTo(X(1),Y(v)));g.stroke();
 const e=cur().hist[cur().at].e;ln(g,X(e),4,X(e),b,OR,2);txt(g,'epoch '+n,W-6,b+11,13,DIM,'right');txt(g,'0',l,b+11,13,DIM)}
/* action maps: the network's answer for a grid of situations, next to the teacher's */
const BASE=[8,36,68],MW=64,MH=40,mapC=[0,1,2].map(()=>{const c=document.createElement('canvas');c.width=MW;c.height=MH;return c});let mapKey='',gap=0,same=0;
const point=(a,b)=>duo()?[0,a*.7,b*.7,0,0,0]:mode==='pend'?[0,Math.sin(a*Math.PI),Math.cos(a*Math.PI),b,0]:[a*1.5,b,.1,0,.24];
function maps(){const net=cur().net,kk=mode+cur().hist[cur().at].e+cur().hist.length+net.w[0];if(kk===mapKey)return;mapKey=kk;const t=new Net(net.sz[0],net.sz[3],net.w),lin=pid(P[mode],{...live});gap=same=0;
 const im=mapC.map(c=>c.getContext('2d').createImageData(MW,MH));
 for(let j=0;j<MH;j++)for(let i=0;i<MW;i++){const x=point((i+.5)/MW*2-1,1-(j+.5)/MH*2),v=[t.run(x)[0],P[mode].teach(x)[0],lin(x)[0]],near=Math.abs(v[0]-v[2])<.15;gap+=Math.abs(v[0]-v[1])<.15;same+=near;
  v.forEach((a,m)=>{const z=Math.sqrt(Math.abs(a))*(m===2&&!near?.22:1),c=a>0?[126,224,160]:[255,138,122],k=(j*MW+i)*4;for(let q=0;q<3;q++)im[m].data[k+q]=BASE[q]+(c[q]-BASE[q])*z;im[m].data[k+3]=255})}
 im.forEach((d,m)=>mapC[m].getContext('2d').putImageData(d,0,0));gap/=MW*MH;same/=MW*MH}
function drawMaps(id,list){const{x:g,w:W,h:H}=cv[id];if(!W)return;g.clearRect(0,0,W,H);const col=W<520,mw=col?W-44:(W-84)/2,mh=(col?H/2:H)-62,pd=mode==='pend',du=duo();
 list.forEach((m,at)=>{const x=40+(col?0:at*(mw+42)),y=24+(col?at*H/2:0);txt(g,['What the network does','Correct action (teacher)',mw<330?'What the gains do':'What the gains do (dim: they differ)'][m],x,y-12,14,INK,'left');
  g.imageSmoothingEnabled=true;g.drawImage(mapC[m],x,y,mw,mh);g.strokeStyle=GRID;g.lineWidth=1.5;g.strokeRect(x,y,mw,mh);
  const L=du?['-20°','-10°','0°','10°','20°']:pd?['down','left','upright','right','down']:['-120','-60','0','60','120'];L.forEach((s,i)=>txt(g,s,x+mw*i/4+(i===0?2:i===4?-2:0),y+mh+12,13,DIM,i===0?'left':i===4?'right':'center'));
  txt(g,du?'Lower pole angle (+ leans right)':pd?'Pole angle':'Metres to target',x+mw/2,y+mh+28,13,DIM);
  g.save();g.translate(x-14,y+mh/2);g.rotate(-Math.PI/2);txt(g,du?'Upper pole':pd?'Swing speed':'Climb rate',0,0,13,DIM);g.restore();
  const s=P[mode].sense(sim),a=du?s[1]/.7:pd?Math.atan2(s[1],s[2])/Math.PI:s[0]/1.5,b=du?s[2]/.7:pd?s[3]:s[1];dot(g,x+(clamp(a,-1,1)+1)/2*mw,y+(1-clamp(b,-1,1))/2*mh,6,OR,INK,2)})}
function draw(){if(!sim)return;const{x:g,w:W,h:H}=cv.c;if(W){g.clearRect(0,0,W,H);(cart()?drawPend:drawPlane)(g,W,H)}
 $('clk').textContent=sim.t.toFixed(2);drawNet();drawOut();drawLoss();maps();const e=cur().hist[cur().at].e,L=cur().loss;$('lv').textContent=e&&L[e-1]?L[e-1].toFixed(L[e-1]<.0005?6:4):'–';$('mv').textContent=(gap*100).toFixed(0)+'%';drawMaps('q',[0,1]);drawMaps('v',[0,2]);drawGains();compare()}
/* interface */
const H={pend:{net:'Tap either side of the cart to shove the pole. The network has to recover.',pid:'The network\'s own gains, working alone. They can balance the pole but not swing it up, so the run starts near upright.',teach:'The teacher is the hand-designed controller the network learns from.',you:'Hold the left or right arrow, or drag on the track, to move the cart.'},
 duo:{net:'Tap either side of the cart to nudge the upper pole. Runs start near upright: this network learns to balance, not to swing up.',pid:'The network\'s own gains, working alone. With two poles near upright they do almost the same as the network.',teach:'The teacher is a linear-quadratic regulator: the best straight-line rule for this machine near upright.',you:'Hold the left or right arrow, or drag on the track. You will not manage it for long.'},
 plane:{net:'Drag the target line to a new altitude, or send a gust.',pid:'The network\'s own gains, working alone. They hold near level flight, so the run starts in the air. Move the target far away to see them fail.',teach:'The teacher is the hand-designed autopilot the network learns from.',you:'Up and down arrows pitch the nose, left and right set throttle. Or drag on the sky.'}};
function ui(){const s=cur(),n=s.net;$('ep').textContent=s.hist[s.at].e;$('tag').textContent=drv==='you'?'You have control':drv==='teach'?'Teacher has control':drv==='pid'?'Its PID gains have control':s.on?(s.at<s.hist.length-1?'Training, older network shown':'Training live'):s.at<s.hist.length-1?'Earlier network':s.hist[s.at].e<(duo()?10:60)?'Partly trained':'Trained';
 $('hist').max=s.hist.length-1;$('hist').value=s.at;$('hv').textContent=s.hist[s.at].e;$('tv').textContent=target+' m';$('hist').setAttribute('aria-valuetext','epoch '+s.hist[s.at].e);
 for(const k of['pend','duo','plane'])$('m-'+k).setAttribute('aria-pressed',k===mode);for(const k of['net','pid','teach','you'])$('d-'+k).setAttribute('aria-pressed',k===drv);for(const k of[1,2,4])$('s'+k).setAttribute('aria-pressed',k===spd);
 $('hint').textContent=H[mode][drv];$('push').textContent=duo()?'Nudge pole':cart()?'Push pole':'Send gust';$('tl').hidden=cart();$('tgt').value=target;$('pause').textContent=paused?'Play':'Pause';$('more').textContent=s.on?'Stop training':'Keep training';
 $('stats').textContent=`${n.sz[1]+n.sz[2]} hidden nodes, ${n.w.length} weights. Green pushes up, red pushes down.`;
 $('mt').innerHTML=cart()?`Decision map: drive <span style="color:${GN}">right</span> or <span style="color:${PK}">left</span>`:`Decision map: nose <span style="color:${GN}">up</span> or <span style="color:${PK}">down</span>`;
 $('on').innerHTML=cart()?'Cart speed (correct dotted)':`<span style="color:${GO}">Elevator</span>, <span style="color:${TE}">Throttle</span> (correct dotted)`;
 $('note').textContent=duo()?'What you are seeing: the network drives the cart to keep two poles upright, one hinged on top of the other. A teacher marks what it should have done in every state it visited, and backpropagation shrinks the gap. Each pole is 0.5 m long. Near upright the right answer is almost a straight-line rule, so this network learns in a few epochs, and training runs slower here so you can follow it. What is hard is the machine: it falls in about a second without the right action. In the decision map every spot is a pair of pole angles, the yellow dot is the poles right now, and other readings are held at zero.':cart()?'What you are seeing: the network drives the cart, a teacher controller marks what it should have done in every state it visited, and backpropagation shrinks the gap. The pole starts hanging down, is 1 m long, and the track is 3 m each way. In the decision map every spot is one situation, the yellow dot is the pole right now, and other readings are held at zero. Situations the pole rarely visits stay rough, so the match never reaches 100%. The error jumps after epoch 15 because the teacher then stops steering the practice runs and the network drives them itself.':'What you are seeing: the network flies, a teacher autopilot marks what it should have done in every state it visited, and backpropagation shrinks the gap. Side-view flight physics: lift, drag, stall, pitch and thrust for an 850 kg light aircraft. The airplane is drawn larger than scale. In the decision map every spot is one situation, the yellow dot is the airplane right now, and other readings are held at cruise. The error can jump after epoch 15 because the teacher then stops steering the practice flights and the network flies them itself.';
 document.body.classList.toggle('touch',drv==='you'||mode==='plane');labUi()}
const go=(f,r)=>()=>{f();if(r)run();ui();draw()};
for(const k of['pend','duo','plane'])$('m-'+k).onclick=go(()=>{mode=k;first()},1);
for(const k of['net','pid','teach','you'])$('d-'+k).onclick=go(()=>drv=k,k!=='teach');
for(const k of[1,2,4])$('s'+k).onclick=go(()=>spd=k);
$('again').onclick=go(()=>{},1);$('pause').onclick=go(()=>paused=!paused);
let side=1;const shove=d=>{if(duo())sim.z+=d*.4;else if(cart())sim.w+=d*1.8;else if(!sim.ground)gust=1.6};
$('push').onclick=()=>shove(side*=-1);
const zero=()=>{const s=cur();s.end=0;s.tr=new Trainer(P[mode]);s.hist=[{e:0,w:s.tr.net.w.slice()}];s.loss=[];s.at=0;s.on=true;drv='net';load()};
$('train').onclick=go(()=>{paused=false;zero()},1);
$('skip').onclick=go(()=>{S[mode]=mk(mode);S[mode].seen=1;drv='net';load()},1);
$('more').onclick=go(()=>{const s=cur();if(s.on){s.on=false;return}const h=s.hist.at(-1);if(!s.tr||s.tr.epoch!==h.e)s.tr=new Trainer(P[mode],h.w,h.e);s.at=s.hist.length-1;s.on=true;s.end=h.e+400;if(drv!=='pid')drv='net';paused=false;load()});
$('hist').oninput=go(()=>{cur().at=+$('hist').value;if(drv!=='pid')drv='net';load()},1);$('tgt').oninput=()=>{target=+$('tgt').value;$('tv').textContent=target+' m'};
const st=$('stage'),at=e=>{const r=cv.c.el.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const aim=y=>{target=clamp(Math.round(((geo.base-y)/geo.k+geo.cam)/5)*5,50,420);$('tgt').value=target;$('tv').textContent=target+' m'};
st.onpointerdown=e=>{const[x,y]=at(e);if(drv==='you'){ptr={x0:x,y0:y,x,y,t0:man[1],wx:(x-geo.cx)/geo.k};st.setPointerCapture(e.pointerId)}else if(cart())shove(x<geo.cx+sim.x*geo.k?1:-1);else{ptr={aim:1};st.setPointerCapture(e.pointerId);aim(y)}};
st.onpointermove=e=>{if(!ptr)return;const[x,y]=at(e);if(ptr.aim)aim(y);else{ptr.x=x;ptr.y=y;ptr.wx=(x-geo.cx)/geo.k}};st.onpointerup=st.onpointercancel=()=>ptr=null;
addEventListener('keydown',e=>{if(!/^Arrow/.test(e.key)||e.target.type==='range')return;if(drv==='you'){key[e.key]=1;e.preventDefault()}});addEventListener('keyup',e=>delete key[e.key]);addEventListener('blur',()=>key={});
/* PID gains, comparison and robustness */
const CTL=[['net','Network',GO],['teach','Teacher',INK],['pid','PID',TICK]],PC=[TICK,TE,GO,PK,'#c9a6ff',INK];
const num=v=>{const a=Math.abs(v);return a>=9.995?v.toFixed(1):a>=.9995?v.toFixed(2):v.toFixed(3)};
const UNIT={pend:{out:'m/s²',size:v=>v.toFixed(2)+' m',wind:v=>v+' m/s²'},duo:{out:'m/s²',size:v=>v.toFixed(2)+' m',wind:v=>v+' m/s²'},plane:{out:'elevator',size:v=>v+' kg',wind:v=>(v>0?'+':'')+v+' m/s'}};
const RANGE={duo:{size:[.1,2,.05],noise:.08,wind:[-1.5,1.5,.1],ki:[2,.1]},pend:{size:[.25,3,.05],noise:.15,wind:[-4,4,.25],ki:[3,.1]},plane:{size:[500,1800,50],noise:.4,wind:[-6,6,.5],ki:[.01,.0005]}};
const DUOKI='The network has no memory, so it has no I term of its own. Set a wind of 0.5 m/s²: without I the cart parks about 0.9 m off centre. An I of 0.5 brings it back. It takes the sign of the position gain, which is negative here.';
let test={pend:'shove',duo:'shove',plane:'climb'},cmpKey='',cmp=null,labMode='',gKey='',teachG={};
const teacher=()=>teachG[mode]??=gains(P[mode],P[mode].teach).pairs;
// a fresh controller for one test run, from the network as it is shown now
function maker(){const n=cur().net,t=new Net(n.sz[0],n.sz[3],n.w),p=P[mode],g={...live},i=ki[mode];return{net:()=>x=>t.run(x),teach:()=>p.teach,pid:()=>pid(p,g,i)}}
const netKey=()=>mode+cur().hist[cur().at].e+'|'+cur().net.w[0]+'|'+ki[mode];
function labUi(){const m=mode,c=cond[m],R=RANGE[m];
 if(labMode!==m){labMode=m;
  const set=(id,a,b,s)=>Object.assign($(id),{min:a,max:b,step:s});set('c-size',...R.size);set('c-wind',...R.wind);$('c-noise').max=R.noise;$('c-noise').step=m==='duo'?.005:.01;set('ki',0,...R.ki);
  $('cn-size').textContent=m==='duo'?'Length of each pole':cart()?'Pole length':'Mass';$('cn-wind').textContent=cart()?'Steady wind on the pole':'Steady wind (up is +)';
  $('kn').textContent=cart()?'Add an I term on cart position':'Add an I term on altitude error';
  $('kh').textContent=m==='duo'?DUOKI:m==='pend'?'The network has no memory, so it has no I term of its own. Set a wind of 1 m/s²: without I the cart parks about 1.5 m off centre. An I of 1.5 brings it back.':'The network has no memory, so it has no I term of its own. Set a wind of 3 m/s: without I the airplane settles about 5 m off target. An I of 0.003 removes that.';
  $('tests').innerHTML=Object.entries(TESTS[m]).map(([k,t])=>`<button data-t="${k}">${t.name}</button>`).join('');
  $('k2').textContent=m==='duo'?'survives a shove and a bent start':m==='pend'?'balances and swings up':'climbs 40 m and takes off';$('k1').textContent=m==='duo'?'survives a shove only':m==='pend'?'balances only':'climbs only';
  $('gl').innerHTML=PAIRS[m].flatMap((p,i)=>['P','D'].map((q,j)=>`<span class="key"><i style="width:14px;height:3px;background:${PC[i*2+j]}"></i>${p.name} ${q}</span>`)).join('');
  buildSweeps()}
 for(const k of['size','delay','noise','wind'])$('c-'+k).value=c[k];$('ki').value=ki[m];
 $('cv-size').textContent=UNIT[m].size(c.size);$('cv-delay').textContent=Math.round(c.delay/.06)+' ms';$('cv-noise').textContent=+(c.noise*100).toFixed(1)+'%';$('cv-wind').textContent=UNIT[m].wind(c.wind);
 $('kv').textContent=ki[m]?(cart()?ki[m].toFixed(1)+' per s':ki[m].toFixed(4)+' per m·s'):'off';
 const T=teacher();$('gt').innerHTML=`<thead><tr><th>Acts on</th><th>P</th><th>I</th><th>D</th></tr></thead><tbody>`+PAIRS[m].map((p,i)=>{const I=i===(cart()?PAIRS[m].length-1:0)&&ki[m]?(cart()?(Math.sign(live.pairs[i][0])*ki[m]).toFixed(1):ki[m].toFixed(4)):'–';
  return`<tr><th>${p.name}<br><small>${UNIT[m].out} per ${p.unit}</small></th><td>${num(live.pairs[i][0])}<small>teacher ${num(T[i][0])}</small></td><td>${I}</td><td>${num(live.pairs[i][1])}<small>teacher ${num(T[i][1])}</small></td></tr>`}).join('')+'</tbody>';
 for(const k of['learn','pid','compare','robust']){const on=k===view;$('t-'+k).setAttribute('aria-selected',on);$('t-'+k).tabIndex=on?0:-1;$('v-'+k).hidden=!on}
 for(const b of $('tests').children)b.setAttribute('aria-pressed',b.dataset.t===test[m]);
 const odd=[c.size!==NORMAL[m].size&&UNIT[m].size(c.size),c.delay&&$('cv-delay').textContent+' delay',c.noise&&$('cv-noise').textContent+' noise',c.wind&&UNIT[m].wind(c.wind)+' wind'].filter(Boolean);
 $('cc').textContent=odd.length?'Conditions: '+odd.join(', '):'Under normal conditions. Change them in the control panel.';
 $('normal').hidden=!odd.length}
/* gains by epoch, as multiples of the teacher's */
function drawGains(){const{x:g,w:W,h:H}=cv.g;if(!W)return;g.clearRect(0,0,W,H);const s=cur(),h=s.hist,T=teacher().flat(),n=Math.max(50,h.at(-1).e),b=H-20,l=34,lo=-.5,hi=2.5,X=e=>l+e/n*(W-l-8),Y=v=>6+(hi-clamp(v,lo,hi))/(hi-lo)*(b-10);
 for(const e of h)if(!e.r){const t=new Net(s.net.sz[0],s.net.sz[3],e.w);e.r=gains(P[mode],x=>t.run(x)).pairs.flat().map((v,i)=>v/T[i])}
 for(const v of[0,1,2]){ln(g,l,Y(v),W-4,Y(v),v===1?DIM:GRID);txt(g,v+'×',l-6,Y(v),13,DIM,'right')}txt(g,'teacher',W-6,Y(1)-9,13,DIM,'right');
 T.forEach((_,i)=>{g.strokeStyle=PC[i];g.lineWidth=2;g.beginPath();h.forEach((e,j)=>j?g.lineTo(X(e.e),Y(e.r[i])):g.moveTo(X(e.e),Y(e.r[i])));g.stroke()});
 const e=h[s.at].e;ln(g,X(e),4,X(e),b,OR,2);txt(g,'0',l,b+11,13,DIM);txt(g,'epoch '+n,W-6,b+11,13,DIM,'right');
 const vn=`The gains match the network in ${(same*100).toFixed(0)}% of the situations on this map. The yellow dot is the live view right now: while it stays in the bright area, the gains and the network do nearly the same thing.`;if($('vn').textContent!==vn)$('vn').textContent=vn}
/* the three controllers on the same test */
function compare(){if(view!=='compare')return;const m=mode,k=test[m],key=netKey()+k+JSON.stringify(cond[m]),pend=cart();
 if(key!==cmpKey){cmpKey=key;const mk=maker();cmp=CTL.map(([id])=>trial(P[m],mk[id](),k,cond[m]));
  $('r1t').textContent=pend?'Cart position (m)':'Altitude (m)';$('r1l').innerHTML=CTL.map(([,n,c])=>`<span class="key"><i style="width:14px;height:3px;background:${c}"></i>${n}</span>`).join('');$('r2t').textContent=m==='duo'?'Upper pole angle (°, 0 is upright)':pend?'Pole angle (°, 0 is upright)':'Elevator (%)';
  const rows=[['Settling time','settle',v=>v===null?'never':v.toFixed(1)+' s'],[pend?'Largest cart travel':k==='gust'?'Largest deviation':'Overshoot','peak',v=>v.toFixed(2)+' m'],['Steady error','steady',v=>pend?(v*100).toFixed(1)+' cm':v.toFixed(2)+' m'],['Effort','effort',v=>v.toFixed(1)+(pend?' m/s²':'%')]];
  $('st').innerHTML='<thead><tr><th></th>'+CTL.map(c=>`<th>${c[1]}</th>`).join('')+'</tr></thead><tbody>'+rows.map(([n,q,f])=>{const v=cmp.map(r=>r.ok?r[q]??Infinity:Infinity),b=Math.min(...v),shown=cmp.map((r,i)=>v[i]===Infinity?'':f(r[q]));
   return`<tr><th>${n}</th>`+cmp.map((r,i)=>!r.ok?`<td class="bad">${q==='settle'?pend?'fell':r.crash?'crashed':'missed':'–'}</td>`:`<td class="${b<Infinity&&shown[i]===f(b)&&shown.filter(s=>s===f(b)).length<3?'best':''}">${f(r[q])}</td>`).join('')+'</tr>'}).join('')+'</tbody>';
  $('sn').textContent=pend?'Settled means the cart stays within 10 cm of the centre with the pole up. Steady error is over the last 3 seconds. Effort is the average cart acceleration (RMS). Lower is better in every row.':'Settled means staying within 2 m of the target. Steady error is over the last 3 seconds. Effort is how much the elevator moves around its average (RMS). Lower is better in every row.'}
 plot('r1','y',pend?[-1,1]:null);plot('r2','z',m==='duo'?[-5,5]:pend?[-20,20]:[-10,10])}
function plot(id,q,least){const{x:g,w:W,h:H}=cv[id];if(!W)return;g.clearRect(0,0,W,H);const b=H-20,l=46,T=cmp[0].T;let lo=Infinity,hi=-Infinity;
 for(const r of cmp)if(r.ok||cmp.every(c=>!c.ok))for(let i=0;i<r.n;i+=3){lo=Math.min(lo,r[q][i]);hi=Math.max(hi,r[q][i])}
 if(q==='y'){lo=Math.min(lo,cmp[0].y0);hi=Math.max(hi,cmp[0].y0)}if(least){lo=Math.min(lo,least[0]);hi=Math.max(hi,least[1])}if(hi-lo<4&&!least){lo-=3;hi+=3}
 const raw=(hi-lo)/4,p=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].find(m=>m*p>=raw)*p;lo=Math.floor(lo/st+1e-6)*st;hi=Math.ceil(hi/st-1e-6)*st;
 const X=t=>l+t/T*(W-l-8),Y=v=>8+(hi-v)/(hi-lo)*(b-14),d=st<1?1:0;
 for(let v=lo;v<=hi+st/2;v+=st){ln(g,l,Y(v),W-8,Y(v),GRID);txt(g,(Math.abs(v)<1e-9?0:v).toFixed(d),l-6,Y(v),13,DIM,'right')}
 const ts=T>30?10:5;for(let t=0;t<=T;t+=ts){ln(g,X(t),4,X(t),b,GRID);txt(g,t+(t+ts>T?' s':''),clamp(X(t),l,W-14),b+11,13,DIM)}
 g.save();g.beginPath();g.rect(l,2,W-l-6,b);g.clip();
 CTL.map((c,i)=>[c,cmp[i]]).reverse().forEach(([c,r])=>{g.strokeStyle=c[2];g.lineWidth=c[0]==='teach'?1.8:2.4;g.setLineDash(c[0]==='teach'?[5,4]:[]);g.beginPath();let pv=null;for(let i=0;i<r.n;i+=2){const v=r[q][i];pv===null||q==='z'&&Math.abs(v-pv)>180?g.moveTo(X(i/60),Y(v)):g.lineTo(X(i/60),Y(v));pv=v}g.stroke();if(r.crash&&r.n)dot(g,X(r.n/60),Y(r[q][r.n-1]),5,PK,INK,1.5)});
 g.setLineDash([]);g.restore()}
/* robustness: one case at a time between frames, so the live view keeps running */
let job=null,jobKey='',cells=[];
function buildSweeps(){cells=[];jobKey='';job=null;const m=mode;$('sw').innerHTML=SWEEPS[m].map((s,a)=>`<div class="sweep"><b>${s.name}</b><u></u>`+s.values.map(v=>`<u class="${v===NORMAL[m][s.id]?'base':''}">${s.show?s.show(v):v}</u>`).join('')+CTL.map(([,n],c)=>`<span>${n}</span>`+s.values.map((v,i)=>`<button class="cell${v===NORMAL[m][s.id]?' base':''}" tabindex="-1" data-c="${a},${c},${i}"></button>`).join('')).join('')+'</div>').join('');
 for(const b of $('sw').querySelectorAll('.cell'))cells.push(b)}
function*sweeps(){const m=mode,mk=maker(),at=cur().hist[cur().at].e;let n=0;
 for(const s of SWEEPS[m])for(const[id,name]of CTL)for(const v of s.values){const q=grade(P[m],mk[id],s,v),b=cells[n++];b.classList.remove('g0','g1','g2');b.classList.add('g'+q);
  b.setAttribute('aria-label',`${name}, ${s.name} ${s.show?s.show(v):v}: ${['fails',$('k1').textContent,s.start?'works':$('k2').textContent][q]}`);yield n}
 $('rs').textContent=`Tested on the network from epoch ${at}: ${n} cases.`}
function sweepOn(){if(view!=='robust')return;const k=netKey();if(!job||k!==jobKey&&(job.done||!cur().on)){jobKey=k;job={it:sweeps(),done:false}}
 if(job.done)return;const t=performance.now();while(performance.now()-t<7){const r=job.it.next();if(r.done){job.done=true;break}$('rs').textContent=`Testing case ${r.value} of ${cells.length}`}}
$('sw').onclick=e=>{const b=e.target.closest('.cell');if(!b)return;const[a,c,i]=b.dataset.c.split(',').map(Number),s=SWEEPS[mode][a],v=s.values[i];
 Object.assign(cond[mode],NORMAL[mode]);if(s.start)from=[s.id,v];else{cond[mode][s.id]=v}drv=CTL[c][0];paused=false;run();ui();draw();$('stage').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})};
for(const k of['size','delay','noise','wind'])$('c-'+k).oninput=()=>{cond[mode][k]=+$('c-'+k).value;ui();draw()};
$('normal').onclick=go(()=>Object.assign(cond[mode],NORMAL[mode]));
$('ki').oninput=()=>{ki[mode]=+$('ki').value;ui();draw()};
$('fly').onclick=go(()=>{drv='pid';paused=false},1);
$('tests').onclick=e=>{const b=e.target.closest('button');if(b){test[mode]=b.dataset.t;ui();draw()}};
const VIEWS=['learn','pid','compare','robust'];
VIEWS.forEach((k,i)=>{const b=$('t-'+k);b.onclick=go(()=>view=k);b.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?3:0;if(!d)return;e.preventDefault();e.stopPropagation();view=VIEWS[(i+d)%4];ui();draw();$('t-'+view).focus()}});
/* main loop: physics at 60 Hz, 1.5 epochs per simulated second (0.5 for two poles, which learn in a few) */
let last=0,acc=0,ta=0;
function frame(now){const d=Math.min(.05,(now-last)/1000);last=now;
 if(!paused){acc+=d*spd;while(acc>=1/60){step();acc-=1/60}
  const s=cur();if(s.on){ta+=d*spd*(duo()?.5:1.5);if(ta>=1){ta=0;const end=s.at===s.hist.length-1;s.loss.push(s.tr.step());s.hist.push({e:s.tr.epoch,w:Float32Array.from(s.tr.net.w)});if(end){s.at=s.hist.length-1;s.net.w.set(s.tr.net.w);fresh()}if(s.tr.epoch>=(s.end||400)){s.on=false;s.end=0}ui()}}
  draw()}
 sweepOn();requestAnimationFrame(frame)}
const first=()=>{const s=cur();if(!s.seen&&!paused)zero();else load();s.seen=1};
first();run();ui();if(paused)for(let i=0;i<300;i++)step();document.fonts?.ready.then(draw);requestAnimationFrame(t=>{last=t;frame(t)});
$('ver').textContent='v'+VERSION;
bubbles(()=>mode);
