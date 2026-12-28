// Neural Flight Lab — the page: runs the simulation, trains the network beside it, and draws both.
import { clamp, Pend, Plane, Net, Trainer } from "./src/core.js?v=0.2.0";
import { bubbles } from "./src/bubbles.js?v=0.2.0";
import { CHECKPOINTS } from "./src/checkpoints.js?v=0.2.0";
var VERSION = "0.2.0";
const $=id=>document.getElementById(id),TAU=6.28319,OR='#ffcf4a',TICK='#7dd3fc',TE='#7ee0a0',GO='#ffcf4a',GN='#7ee0a0',PK='#ff8a7a',INK='#eaf6ff',DEEP='#082444',GRID='#2a5580',DIM='#8fd0f2';
const P={pend:Pend,plane:Plane},mk=k=>{const d=CHECKPOINTS[k];return{hist:d.h.map(h=>({e:h[0],w:h[1]})),loss:[...d.loss],at:d.h.length-1,tr:null,on:false,net:null}};
const S={pend:mk('pend'),plane:mk('plane')};
let mode='pend',drv='net',spd=1,paused=matchMedia('(prefers-reduced-motion:reduce)').matches,sim,trace=[],trail=[],gust=0,over=0,key={},ptr=null,wheel=0,target=200,man=[0,.2],settle=0;
const cur=()=>S[mode];
function load(){const s=cur(),P0=P[mode];s.net=new Net(P0.inputs.length,P0.outputs.length,s.hist[s.at].w)}
function run(){sim=mode==='pend'?Pend.start(Math.PI+.06*(Math.random()<.5?-1:1)):Plane.start();sim.target=target;trace=[];trail=[];over=0;gust=0;man=[0,1];settle=0}
/* one simulation step */
function step(){
 const p=P[mode];
 if(over){over+=p.dt;if(over>2.2)run();return}
 const x=p.sense(sim),net=cur().net;const y=net.run(x);let u=y;
 if(drv==='teach')u=p.teach(x);
 if(drv==='you'){
  if(mode==='pend'){let v=0;if(key.ArrowLeft)v=-.8;if(key.ArrowRight)v=.8;if(ptr)v=clamp((ptr.wx-sim.x)*1.3,-1,1);u=[v]}
  else{let e=0;if(key.ArrowUp)e=.45;if(key.ArrowDown)e=-.45;if(key.ArrowRight)man[1]=Math.min(1,man[1]+.012);if(key.ArrowLeft)man[1]=Math.max(-1,man[1]-.012);
   if(ptr&&!ptr.aim){e=clamp((ptr.y0-ptr.y)/110,-1,1);man[1]=clamp(ptr.t0+(ptr.x-ptr.x0)/120,-1,1)}u=[e+.08,man[1]]}}
 if(mode==='plane'){sim.target=target;gust=Math.max(0,gust-p.dt);sim.gz=gust?9*Math.sin((1.6-gust)/1.6*Math.PI):0}
 p.step(sim,u,p.dt);
 if(mode==='pend'){sim.hit=false;wheel=sim.x;settle=Math.cos(sim.a)>.95&&Math.abs(sim.w)<1?settle+p.dt:0;if(cur().on&&(sim.t>9&&settle<1||sim.t>14))over=2}
 else{if(sim.crash)over=.01;else if(sim.h>1500||sim.x<-300||cur().on&&(sim.t>45||sim.t>9&&sim.ground))run();trail.push([sim.x,sim.h]);if(trail.length>1500)trail.shift()}
 trace.push([sim.t,u,p.teach(x)]);if(trace.length>480)trace.shift()}
/* canvases */
const cv={};for(const id of['c','n','o','l','q']){const el=$(id);cv[id]={el,x:el.getContext('2d'),w:0,h:0}}
const fit=new ResizeObserver(es=>{const d=Math.min(devicePixelRatio||1,2);for(const e of es){const c=cv[e.target.id];c.w=e.contentRect.width;c.h=e.contentRect.height;c.el.width=c.w*d;c.el.height=c.h*d;c.x.setTransform(d,0,0,d,0,0)}draw()});
for(const k in cv)fit.observe(cv[k].el);
const F="'IBM Plex Mono',ui-monospace,Menlo,monospace";
const txt=(g,s,x,y,z=13,c=INK,al='center')=>{g.font=z+'px '+F;g.fillStyle=c;g.textAlign=al;g.textBaseline='middle';g.fillText(s,x,y)};
const ln=(g,a,b,c,d,col,w=1)=>{g.strokeStyle=col;g.lineWidth=w;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()};
const dot=(g,x,y,r,f,st=INK,w=2)=>{g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=f;g.fill();if(w){g.strokeStyle=st;g.lineWidth=w;g.stroke()}};
function wheelAt(g,x,y,r,rot){dot(g,x,y,r,DEEP,INK,Math.max(1.5,r*.17));for(let i=0;i<5;i++){const a=rot+i*TAU/5;ln(g,x,y,x+Math.cos(a)*r*.95,y+Math.sin(a)*r*.95,INK,Math.max(1.2,r*.22))}dot(g,x,y,r*.22,INK,INK,0)}
let geo={};
function drawPend(g,W,H){
 const k=Math.min(W/7.7,H/2.55),cx=W/2,y=H*.5,X=m=>cx+m*k,R=Math.max(8,k*.115);geo={k,cx};
 g.strokeStyle=INK;g.lineWidth=Math.max(2,k*.018);g.beginPath();g.roundRect(X(-3)-R*.4,y-k*.045,6*k+R*.8,k*.09,k*.045);g.stroke();
 const ry=y+k*.4,z=clamp(k*.12,12,24);
 for(let i=-30;i<=30;i++){const M=i%10===0,q=X(i/10);if(!M&&k<60&&i%2)continue;ln(g,q,ry-(M?k*.1:k*.05),q,ry+(M?k*.1:k*.05),M?TICK:'#5f93b8',1.3)}
 for(let i=-3;i<=3;i++){const near=clamp(1-Math.abs(sim.x-i)*2,0,1);txt(g,i*100,X(i),ry+k*.2+z*.35+near*z*.25,z*(1+near*.55))}
 const x=X(sim.x);g.fillStyle=INK;g.fillRect(x-k*.27,y-k*.045,k*.54,k*.09);
 for(const s of[-1,1]){ln(g,x+s*k*.37,y-k*.14,x+s*k*.25,y+k*.16,INK,k*.075);wheelAt(g,x+s*k*.37,y-k*.14,k*.085,wheel/.085);wheelAt(g,x+s*k*.25,y+k*.17,k*.115,wheel/.115)}
 const bx=x+Math.sin(sim.a)*k,by=y-Math.cos(sim.a)*k;ln(g,x,y,bx,by,INK,Math.max(3,k*.04));
 dot(g,x,y,R,OR,INK,Math.max(2,k*.022));dot(g,bx,by,R,OR,INK,Math.max(2,k*.022));
 if(settle>1)txt(g,'Balanced '+settle.toFixed(0)+' s',W/2,H-16,14,TE)}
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
 if(sim.crash){g.fillStyle='#082444ee';g.fillRect(W/2-120,H*.36-24,240,48);txt(g,'Crashed, restarting',W/2,H*.36,20,PK)}
 else if(Math.abs(sim.alpha)>.29&&!sim.ground)txt(g,'Stall',W/2,24,20,PK)}
function drawNet(){const{x:g,w:W,h:H}=cv.n;if(!W)return;g.clearRect(0,0,W,H);const net=cur().net,z=net.sz,lab=Math.min(132,W*.46),r=z[1]>7?Math.min(8,H/22):9;
 const pos=z.map((n,l)=>Array.from({length:n},(_,i)=>[lab+l*(W-lab-r-4)/3+(l?0:r),H*(i+.5)/n]));
 for(let l=0;l<3;l++)for(let j=0;j<z[l+1];j++)for(let i=0;i<z[l];i++){const w=net.w[net.off[l]+j*(z[l]+1)+i],a=Math.abs(w);if(a<.12)continue;const p=pos[l][i],q=pos[l+1][j];g.globalAlpha=clamp(a*.45,.12,.95);ln(g,p[0],p[1],q[0],q[1],w>0?GN:PK,clamp(a*1.1,.5,5))}
 g.globalAlpha=1;
 z.forEach((n,l)=>pos[l].forEach((p,i)=>{const a=clamp(net.act[l][i],-1,1),t=Math.abs(a),c=a>0?[126,224,160]:[255,138,122];dot(g,p[0],p[1],r,`rgb(${c.map((v,q)=>BASE[q]+(v-BASE[q])*t|0)})`,INK,1.5);if(!l)txt(g,P[mode].inputs[i],lab-7,p[1],13,INK,'right')}))}
function drawOut(){const{x:g,w:W,h:H}=cv.o;if(!W)return;g.clearRect(0,0,W,H);const b=H-20,R=W-46,t1=Math.max(6,sim.t),t0=t1-6,M=mode==='pend'?4:100,X=t=>4+(t-t0)/6*(R-4),Y=v=>8+(1-(v/M+1)/2)*(b-16);
 for(let t=Math.ceil(t0);t<=t1;t++){ln(g,X(t),4,X(t),b,GRID);txt(g,t+'.0',clamp(X(t),16,R-8),b+11,13,DIM)}
 for(const v of[M,M/2,0,-M/2,-M]){ln(g,4,Y(v),R,Y(v),GRID);txt(g,v,W-2,Y(v),13,DIM,'right')}
 const n=P[mode].outputs.length,V=(v,q)=>mode==='pend'?v*4:q?(v+1)*50:v*100;
 for(const src of drv==='teach'?[1]:[2,1])for(let q=n-1;q>=0;q--){g.strokeStyle=src===2?INK:q?TE:GO;g.globalAlpha=src===2?.65:1;g.setLineDash(src===2?[3,4]:[]);g.lineWidth=src===2?1.5:2.5;g.beginPath();let f=0;for(const p of trace){if(p[0]<t0)continue;const a=X(p[0]),b=Y(V(p[src][q],q));f++?g.lineTo(a,b):g.moveTo(a,b)}g.stroke()}
 g.setLineDash([]);g.globalAlpha=1;
 const u=sim.u;$('ov').textContent=mode==='pend'?(u[0]*4+1e-9).toFixed(1).replace('-0.0','0.0')+' m/s':`${(u[0]*100).toFixed(0)}%  ${((u[1]+1)*50).toFixed(0)}%`}
function drawLoss(){const{x:g,w:W,h:H}=cv.l;if(!W)return;g.clearRect(0,0,W,H);const L=cur().loss,b=H-20,l=44,n=Math.max(50,L.length),X=i=>l+i/n*(W-l-8),Y=v=>8+(0-Math.log10(clamp(v,1e-4,1)))/4*(b-12);
 for(let i=0;i<=4;i++){const v=10**-i;ln(g,l,Y(v),W-4,Y(v),GRID);txt(g,v.toFixed(i).replace('0.','.'),l-6,Y(v),13,DIM,'right')}
 g.strokeStyle=TE;g.lineWidth=2;g.beginPath();L.forEach((v,i)=>i?g.lineTo(X(i+1),Y(v)):g.moveTo(X(1),Y(v)));g.stroke();
 const e=cur().hist[cur().at].e;ln(g,X(e),4,X(e),b,OR,2);txt(g,'epoch '+n,W-6,b+11,13,DIM,'right');txt(g,'0',l,b+11,13,DIM);$('lv').textContent=e&&L[e-1]?L[e-1].toFixed(4):'–'}
/* action maps: the network's answer for a grid of situations, next to the teacher's */
const BASE=[8,36,68],MW=64,MH=40,mapC=[0,1].map(()=>{const c=document.createElement('canvas');c.width=MW;c.height=MH;return c});let mapKey='',gap=0;
const point=(a,b)=>mode==='pend'?[0,Math.sin(a*Math.PI),Math.cos(a*Math.PI),b,0]:[a*1.5,b,.1,0,.24];
function maps(){const net=cur().net,kk=mode+cur().hist[cur().at].e+cur().hist.length+net.w[0];if(kk===mapKey)return;mapKey=kk;const t=new Net(net.sz[0],net.sz[3],net.w);gap=0;
 const im=mapC.map(c=>c.getContext('2d').createImageData(MW,MH));
 for(let j=0;j<MH;j++)for(let i=0;i<MW;i++){const x=point((i+.5)/MW*2-1,1-(j+.5)/MH*2),v=[t.run(x)[0],P[mode].teach(x)[0]];gap+=Math.abs(v[0]-v[1])<.15;
  v.forEach((a,m)=>{const z=Math.sqrt(Math.abs(a)),c=a>0?[126,224,160]:[255,138,122],k=(j*MW+i)*4;for(let q=0;q<3;q++)im[m].data[k+q]=BASE[q]+(c[q]-BASE[q])*z;im[m].data[k+3]=255})}
 im.forEach((d,m)=>mapC[m].getContext('2d').putImageData(d,0,0));gap/=MW*MH}
function drawMaps(){const{x:g,w:W,h:H}=cv.q;if(!W)return;maps();g.clearRect(0,0,W,H);const col=W<520,mw=col?W-44:(W-84)/2,mh=(col?H/2:H)-62,pd=mode==='pend';
 [0,1].forEach(m=>{const x=40+(col?0:m*(mw+42)),y=24+(col?m*H/2:0);txt(g,m?'Correct action (teacher)':'What the network does',x,y-12,14,INK,'left');
  g.imageSmoothingEnabled=true;g.drawImage(mapC[m],x,y,mw,mh);g.strokeStyle=GRID;g.lineWidth=1.5;g.strokeRect(x,y,mw,mh);
  const L=pd?['down','left','upright','right','down']:['-120','-60','0','60','120'];L.forEach((s,i)=>txt(g,s,x+mw*i/4+(i===0?2:i===4?-2:0),y+mh+12,13,DIM,i===0?'left':i===4?'right':'center'));
  txt(g,pd?'Pole angle':'Metres to target',x+mw/2,y+mh+28,13,DIM);
  g.save();g.translate(x-14,y+mh/2);g.rotate(-Math.PI/2);txt(g,pd?'Swing speed':'Climb rate',0,0,13,DIM);g.restore();
  const s=P[mode].sense(sim),a=pd?Math.atan2(s[1],s[2])/Math.PI:s[0]/1.5,b=pd?s[3]:s[1];dot(g,x+(clamp(a,-1,1)+1)/2*mw,y+(1-clamp(b,-1,1))/2*mh,6,OR,INK,2)});
 $('mv').textContent=(gap*100).toFixed(0)+'%'}
function draw(){if(!sim)return;const{x:g,w:W,h:H}=cv.c;if(W){g.clearRect(0,0,W,H);(mode==='pend'?drawPend:drawPlane)(g,W,H)}
 $('clk').textContent=sim.t.toFixed(2);drawNet();drawOut();drawLoss();drawMaps()}
/* interface */
const H={pend:{net:'Tap either side of the cart to shove the pole. The network has to recover.',teach:'The teacher is the hand-designed controller the network learns from.',you:'Hold the left or right arrow, or drag on the track, to move the cart.'},
 plane:{net:'Drag the target line to a new altitude, or send a gust.',teach:'The teacher is the hand-designed autopilot the network learns from.',you:'Up and down arrows pitch the nose, left and right set throttle. Or drag on the sky.'}};
function ui(){const s=cur(),n=s.net;$('ep').textContent=s.hist[s.at].e;$('tag').textContent=drv==='you'?'You have control':drv==='teach'?'Teacher has control':s.on?(s.at<s.hist.length-1?'Training, older network shown':'Training live'):s.at<s.hist.length-1?'Earlier network':s.hist[s.at].e<60?'Partly trained':'Trained';
 $('hist').max=s.hist.length-1;$('hist').value=s.at;$('hv').textContent=s.hist[s.at].e;$('tv').textContent=target+' m';$('hist').setAttribute('aria-valuetext','epoch '+s.hist[s.at].e);
 for(const k of['pend','plane'])$('m-'+k).setAttribute('aria-pressed',k===mode);for(const k of['net','teach','you'])$('d-'+k).setAttribute('aria-pressed',k===drv);for(const k of[1,2,4])$('s'+k).setAttribute('aria-pressed',k===spd);
 $('hint').textContent=H[mode][drv];$('push').textContent=mode==='pend'?'Push pole':'Send gust';$('tl').hidden=mode==='pend';$('tgt').value=target;$('pause').textContent=paused?'Play':'Pause';$('more').textContent=s.on?'Stop training':'Keep training';
 $('stats').textContent=`${n.sz[1]+n.sz[2]} hidden nodes, ${n.w.length} weights. Green pushes up, red pushes down.`;
 $('mt').innerHTML=mode==='pend'?`Decision map: drive <span style="color:${GN}">right</span> or <span style="color:${PK}">left</span>`:`Decision map: nose <span style="color:${GN}">up</span> or <span style="color:${PK}">down</span>`;
 $('on').innerHTML=mode==='pend'?'Cart speed (correct dotted)':`<span style="color:${GO}">Elevator</span>, <span style="color:${TE}">Throttle</span> (correct dotted)`;
 $('note').textContent=mode==='pend'?'What you are seeing: the network drives the cart, a teacher controller marks what it should have done in every state it visited, and backpropagation shrinks the gap. The pole starts hanging down, is 1 m long, and the track is 3 m each way. In the decision map every spot is one situation, the yellow dot is the pole right now, and other readings are held at zero. Situations the pole rarely visits stay rough, so the match never reaches 100%. The error jumps after epoch 15 because the teacher then stops steering the practice runs and the network drives them itself.':'What you are seeing: the network flies, a teacher autopilot marks what it should have done in every state it visited, and backpropagation shrinks the gap. Side-view flight physics: lift, drag, stall, pitch and thrust for an 850 kg light aircraft. The airplane is drawn larger than scale. In the decision map every spot is one situation, the yellow dot is the airplane right now, and other readings are held at cruise. The error can jump after epoch 15 because the teacher then stops steering the practice flights and the network flies them itself.';
 document.body.classList.toggle('touch',drv==='you'||mode==='plane')}
const go=(f,r)=>()=>{f();if(r)run();ui();draw()};
for(const k of['pend','plane'])$('m-'+k).onclick=go(()=>{mode=k;first()},1);
for(const k of['net','teach','you'])$('d-'+k).onclick=go(()=>drv=k,k!=='teach');
for(const k of[1,2,4])$('s'+k).onclick=go(()=>spd=k);
$('again').onclick=go(()=>{},1);$('pause').onclick=go(()=>paused=!paused);
let side=1;const shove=d=>{if(mode==='pend')sim.w+=d*1.8;else if(!sim.ground)gust=1.6};
$('push').onclick=()=>shove(side*=-1);
const zero=()=>{const s=cur();s.end=0;s.tr=new Trainer(P[mode]);s.hist=[{e:0,w:s.tr.net.w.slice()}];s.loss=[];s.at=0;s.on=true;drv='net';load()};
$('train').onclick=go(()=>{paused=false;zero()},1);
$('skip').onclick=go(()=>{S[mode]=mk(mode);S[mode].seen=1;drv='net';load()},1);
$('more').onclick=go(()=>{const s=cur();if(s.on){s.on=false;return}const h=s.hist.at(-1);if(!s.tr||s.tr.epoch!==h.e)s.tr=new Trainer(P[mode],h.w,h.e);s.at=s.hist.length-1;s.on=true;s.end=h.e+400;drv='net';paused=false;load()});
$('hist').oninput=go(()=>{cur().at=+$('hist').value;drv='net';load()},1);$('tgt').oninput=()=>{target=+$('tgt').value;$('tv').textContent=target+' m'};
const st=$('stage'),at=e=>{const r=cv.c.el.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const aim=y=>{target=clamp(Math.round(((geo.base-y)/geo.k+geo.cam)/5)*5,50,420);$('tgt').value=target;$('tv').textContent=target+' m'};
st.onpointerdown=e=>{const[x,y]=at(e);if(drv==='you'){ptr={x0:x,y0:y,x,y,t0:man[1],wx:(x-geo.cx)/geo.k};st.setPointerCapture(e.pointerId)}else if(mode==='pend')shove(x<geo.cx+sim.x*geo.k?1:-1);else{ptr={aim:1};st.setPointerCapture(e.pointerId);aim(y)}};
st.onpointermove=e=>{if(!ptr)return;const[x,y]=at(e);if(ptr.aim)aim(y);else{ptr.x=x;ptr.y=y;ptr.wx=(x-geo.cx)/geo.k}};st.onpointerup=st.onpointercancel=()=>ptr=null;
addEventListener('keydown',e=>{if(!/^Arrow/.test(e.key)||e.target.type==='range')return;if(drv==='you'){key[e.key]=1;e.preventDefault()}});addEventListener('keyup',e=>delete key[e.key]);addEventListener('blur',()=>key={});
/* main loop: physics at 60 Hz, 1.5 epochs per simulated second */
let last=0,acc=0,ta=0;
function frame(now){const d=Math.min(.05,(now-last)/1000);last=now;
 if(!paused){acc+=d*spd;while(acc>=1/60){step();acc-=1/60}
  const s=cur();if(s.on){ta+=d*spd*1.5;if(ta>=1){ta=0;const end=s.at===s.hist.length-1;s.loss.push(s.tr.step());s.hist.push({e:s.tr.epoch,w:Float32Array.from(s.tr.net.w)});if(end){s.at=s.hist.length-1;s.net.w.set(s.tr.net.w)}if(s.tr.epoch>=(s.end||400)){s.on=false;s.end=0}ui()}}
  draw()}
 requestAnimationFrame(frame)}
const first=()=>{const s=cur();if(!s.seen&&!paused)zero();else load();s.seen=1};
first();run();ui();if(paused)for(let i=0;i<300;i++)step();document.fonts?.ready.then(draw);requestAnimationFrame(t=>{last=t;frame(t)});
$('ver').textContent='v'+VERSION;
bubbles(()=>mode);
