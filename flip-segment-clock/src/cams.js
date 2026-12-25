// The cam section of the page: one cam at work, all seven grooves, the stack, and the timing of the bars.
import { SEGMENTS, LEVER, pose, lit, forwardTo } from "./mechanism.js?v=0.2.0";

const root = document.getElementById("cams");
// models/cams.json: for each cam its groove's outer and inner wall, then the groove's radius straight up and straight down
fetch("models/cams.json?v=0.2.0").then((r) => { if (!r.ok) throw new Error("cams.json " + r.status); return r.json(); })
  .then(start).catch((e) => { console.error(e); document.getElementById("cam-say").textContent = "The cam drawings could not be loaded."; });

function start(G) {
const X={"spindle":[[34.4,42.5],[34.4,33.5]],"magnet":[[37.7,41.4],[37.7,38.6]],"motor":[[7.2,39.1],[7.2,22]],"cam_g":[[80.8,74.5],[80.8,44.8]],"cam_a":[[76.4,72.5],[76.4,42.7]],"cam_d":[[69.6,69.3],[69.6,39.5]],"cam_f":[[62.9,66.2],[62.9,36.4]],"cam_c":[[56.2,63.1],[56.2,33.3]],"cam_b":[[49.4,59.9],[49.4,30.1]],"cam_e":[[42.7,56.8],[42.7,27]],"bars":[[95.2,85.7],[95.2,47]],"lever_a":[[74.7,55.8],[74.7,40.2]],"lever_b":[[54.3,51.1],[54.3,28.6]],"lever_c":[[60.5,59.3],[60.5,36.8]],"lever_d":[[71,71.7],[71,56.1]],"lever_e":[[42.3,60.4],[42.3,37.9]],"lever_f":[[60.7,63.7],[60.7,41.1]],"lever_g":[[86.5,64.4],[86.5,48.1]],"carrier":[[89.9,92.6],[89.9,35.2]],"rear":[[23.4,56.6],[23.4,9.1]]};   // where the parts are in models/cam-stack.webp, in % of its size
const $=i=>document.getElementById('cam-'+i), ORDER=['g','a','d','f','c','b','e'], HOLES={g:1,a:2,d:3,f:4,c:5,b:6,e:7};
const SEAT={a:[0,30.5],b:[15.25,15.25],c:[15.25,-15.25],d:[0,-30.5],e:[-15.25,-15.25],f:[-15.25,15.25],g:[0,0]};
// the side to which the black face leaves as the bar turns
const AWAY={a:-1,b:1,c:-1,d:1,e:-1,f:1,g:1};
const PLACE={a:'top',b:'top right',c:'bottom right',d:'bottom',e:'bottom left',f:'top left',g:'middle'};
const POST={a:'top left',e:'top left',c:'top right',g:'top right',b:'bottom right',d:'bottom right',f:'bottom left'};
const RAD2=Math.PI/180, n2=v=>v.toFixed(2);
const rot=(p,a,o=[0,0])=>{const c=Math.cos(a*RAD2),s=Math.sin(a*RAD2),x=p[0]-o[0],y=p[1]-o[1];return[o[0]+c*x-s*y,o[1]+s*x+c*y]};
const P=p=>n2(p[0])+','+n2(-p[1]);              // y points up in the CAD, down in SVG
const loop=(pts,a)=>'M'+pts.map(p=>P(rot(p,a))).join('L')+'Z';
let drum=54, cam='a', goal=null, play=false;

function disc(s,a,op=1){
  const rim=[...Array(HOLES[s])].map((_,i)=>P(rot([10.4,0],a+210+22*i)).split(','));
  let h=`<circle r="21.4" fill="var(--cam)" opacity="${op}"/><path d="${loop(G[s][0],a)}${loop(G[s][1],a)}" fill="var(--groove)" fill-rule="evenodd" opacity="${op}"/>`;
  h+=rim.map(c=>`<circle cx="${c[0]}" cy="${c[1]}" r=".8" fill="var(--hole)"/>`).join('');
  const f=[]; for(let t=0;t<=360;t+=6){const p=[4.5*Math.cos(t*RAD2),Math.min(3.5,4.5*Math.sin(t*RAD2))];f.push(p)}
  return h+`<path d="${loop(f,a)}" fill="var(--hole)" stroke="var(--edge)" stroke-width=".4"/>`;
}
function bar(s,th){
  const flat=s==='a'||s==='d'||s==='g', c=Math.cos(th*RAD2), n=Math.sin(th*RAD2), k=AWAY[s], o=SEAT[s];
  const face=(mid,half,fill)=>{ if(half<.05) return '';
    const e=[[-13.05,0],[-8.55,half],[8.55,half],[13.05,0],[8.55,-half],[-8.55,-half]].map(([l,w])=>flat?[o[0]+l,o[1]+mid+w]:[o[0]+mid+w,o[1]+l]);
    return `<polygon points="${e.map(P).join(' ')}" fill="${fill}" stroke="var(--edge)" stroke-width=".35"/>`; };
  return face(-k*4.5*c,4.5*n,'var(--shut)')+face(k*4.5*n,4.5*c,'#1b1d1f');
}
function lever(s,a){
  const l=LEVER[s], sw=pose(s,a).lever, q=p=>rot(p,sw,l.pivot), piv=l.pivot, pin=q(LEVER[s].pin), fork=q(l.fork);
  const ln=(...p)=>`<polyline points="${p.map(P).join(' ')}" fill="none" stroke="var(--lev)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const ring=q([0,0]), dot=(p,r,f)=>`<circle cx="${n2(p[0])}" cy="${n2(-p[1])}" r="${r}" fill="${f}" stroke="var(--edge)" stroke-width=".4"/>`;
  const arm=s==='g'?ln(piv,pin,q([4.5,4]),piv)+`<circle cx="${n2(ring[0])}" cy="${n2(-ring[1])}" r="6" fill="none" stroke="var(--lev)" stroke-width="2.4"/>`:ln(piv,pin,fork);
  return arm+dot(piv,2,'var(--hole)')+dot(pin,1.5,'var(--lev)')+dot(fork,1.5,'var(--hole)');
}
const T=(x,y,t,a='middle')=>`<text x="${x}" y="${y}" font-size="2.9" text-anchor="${a}" font-weight="600">${t}</text>`;

function big(){
  const l=LEVER[cam], side=l.pivot[0]<0?-1:1;
  $('big').innerHTML=`<rect x="-24" y="-39" width="48" height="78" rx="4" fill="var(--case)"/>`+SEGMENTS.filter(s=>s!==cam).map(s=>`<g opacity=".38">${bar(s,pose(s,drum).bar)}</g>`).join('')
   +disc(cam,drum,.93)+bar(cam,pose(cam,drum).bar)+lever(cam,drum)
   +T(side*31.5,-l.pivot[1]+1,'post')+T(28,-31,'cam '+cam.toUpperCase())+`<path d="M23-32C12-31 14-26 11.500-18.800" fill="none" stroke="var(--edge)" stroke-width=".35"/>`;
}
$('cams').innerHTML=ORDER.map(s=>`<button data-c="${s}"><svg viewBox="-22 -22 44 44" aria-hidden="true"></svg><b>Cam ${s.toUpperCase()}</b><span>${PLACE[s]} bar</span><span class="st"></span></button>`).join('');
$('pick').innerHTML=ORDER.map(s=>`<button class="btn" data-c="${s}" aria-label="Cam ${s.toUpperCase()}">${s.toUpperCase()}</button>`).join('');
$('digits').innerHTML=[...Array(10).keys()].map(d=>`<button class="btn" data-d="${d}">${d}</button>`).join('');
const minis=[...document.querySelectorAll('#cam-cams button')];
const names=a=>a.map(s=>s.toUpperCase()).join(', ').replace(/, ([^,]*)$/,' and $1');
const state=s=>{const b=pose(s,drum).bar;return b<1?'black out':b>89?'white out':'turning'};

function draw(){
  const a=drum%360, near=Math.round(a/36), still=Math.abs(a-near*36)<=1.01, from=Math.floor(a/36+1e-9)%10, to=(from+1)%10;
  drum=a; big();
  for(const b of minis){const s=b.dataset.c,p=rot(LEVER[s].pin,pose(s,a).lever,LEVER[s].pivot);
    b.firstChild.innerHTML=disc(s,a)+`<circle cx="${n2(p[0])}" cy="${n2(-p[1])}" r="1.8" fill="var(--lev)" stroke="var(--edge)" stroke-width=".4"/>`; b.lastChild.textContent=state(s);}
  $('deg').textContent=a.toFixed(0)+'°'; if(document.activeElement!==$('drum')||play||goal!==null) $('drum').value=a;
  for(const b of root.querySelectorAll('[data-d]')) b.setAttribute('aria-pressed',still&&near%10==b.dataset.d);
  for(const b of root.querySelectorAll('button[data-c]')) b.setAttribute('aria-pressed',b.dataset.c===cam);
  const C=cam.toUpperCase(), base=still?near%10:from, nx=(base+1)%10, l0=lit(cam,base), l1=lit(cam,nx);
  $('say').textContent=(still?`The clock shows ${base}. Cam ${C} holds the ${PLACE[cam]} bar ${l0?'black':'white'}. `:`Between ${from} and ${to}. `)
    +(l0===l1?`On the way to ${nx} its groove keeps the same distance, so this bar doesn't move.`:`On the way to ${nx} its groove shifts the pin, lever ${C} swings about 1/${cam==='a'||cam==='d'?27:cam==='g'?28:33} of a turn on its ${POST[cam]} post, and the bar flips to ${l1?'black':'white'}.`);
  const wb=SEGMENTS.filter(s=>!lit(s,base)&&lit(s,nx)), bw=SEGMENTS.filter(s=>lit(s,base)&&!lit(s,nx)), k=wb.length+bw.length;
  $('chT').textContent=`From ${base} to ${nx}, ${k} bar${k===1?' turns':'s turn'}`;
  $('chP').textContent=[wb.length&&`${names(wb)} go${wb.length>1?'':'es'} white to black.`,bw.length&&`${names(bw)} go${bw.length>1?'':'es'} black to white.`,`The other ${7-k} stay still.`].filter(Boolean).join(' ');
  const cur=$('cur'); if(cur){const x=X0+(a+18)%360/360*cw; cur.setAttribute('x1',x);cur.setAttribute('x2',x);}
}
let X0=30,cw=600;
function chart(){
  const el=$('chart'), W=el.clientWidth, H=34, gap=8, top=26; cw=W-X0-2; el.setAttribute('viewBox',`0 0 ${W} ${top+7*(H+gap)}`);
  let h=[...Array(10).keys()].map(d=>`<text x="${X0+(d+.5)*cw/10}" y="16" text-anchor="middle" font-size="17" font-weight="600">${d}</text>`).join('');
  SEGMENTS.forEach((s,i)=>{const y=top+i*(H+gap); let p=`M${X0},${y+H}`;
    for(let t=0;t<=360;t+=1) p+=`L${n2(X0+t/360*cw)},${n2(y+pose(s,(t+342)%360).bar/90*H)}`;
    h+=`<text x="2" y="${y+23}" font-size="17" font-weight="600">${s.toUpperCase()}</text><rect x="${X0}" y="${y}" width="${cw}" height="${H}" fill="var(--shut)"/><path d="${p}L${X0+cw},${y+H}Z" fill="#1b1d1f"/>`;});
  h+=[...Array(10).keys()].map(d=>`<rect data-go="${d}" x="${X0+d*cw/10}" y="0" width="${cw/10}" height="${top+7*(H+gap)}" fill="transparent" style="cursor:pointer"/>`).join('');
  el.innerHTML=h+`<line id="cam-cur" y1="${top-4}" y2="${top+7*(H+gap)-gap}" stroke="var(--lev)" stroke-width="3" pointer-events="none"/>`; draw();
}
// side section: CAD depth in mm from the front (bars at 4.8) to the motor
{ const k=12, x=y=>(y+3)*k, m=165, yy=z=>m-z*5.6, F={g:18.4,a:21.2,d:26.6,f:32,c:37.4,b:42.8,e:48.2}, LV={g:[14.9,3.2],a:[24.3,2],d:[29.7,2],f:[35.1,2],c:[40.5,2],b:[45.9,2],e:[51.3,2]};
  const r=(a,w,lo,hi,f,o='')=>`<rect x="${n2(x(a))}" y="${n2(yy(hi))}" width="${n2(w*k)}" height="${n2((hi-lo)*5.6)}" fill="${f}" ${o}/>`, t=(X,Y,s,a='middle')=>`<text x="${X}" y="${Y}" font-size="15" font-weight="600" text-anchor="${a}">${s}</text>`;
  let h=r(12.8,18,-1.5,1.5,'var(--dim)')+r(18.4,35.6,-4.5,3.5,'var(--case)','stroke="var(--ink)"')+r(53.6,.8,-6.5,6.5,'var(--case)','stroke="var(--ink)"');
  for(const s of ORDER){ const at=G[s][2]; h+=r(F[s],2.8,3.6,21.4,'var(--cam)','stroke="var(--ink)"')+r(F[s],2.8,-21.4,-4.6,'var(--cam)','stroke="var(--ink)"');
    const gx=s==='g'?F[s]:F[s]+1; for(const [i,sg] of [[0,1],[1,-1]]) h+=r(gx,1.8,Math.min(sg*(at[i]-1.65),sg*(at[i]+1.65)),Math.max(sg*(at[i]-1.65),sg*(at[i]+1.65)),'var(--groove)');
    const [a,w]=LV[s], up=LEVER[s].pin[1]>0; h+=up?r(a,w,8,19,'var(--lev)'):r(a,w,-19,-8,'var(--lev)'); h+=t(x(F[s]+1.4),yy(23),s.toUpperCase()); }
  h+=r(49,4,7,11,'#c9ccd0','stroke="var(--ink)"')+r(54.900,1.500,7.500,10.500,'#26282b','stroke="var(--ink)"')+r(44.3,16,-2.5,2.5,'none','stroke="var(--mid)" stroke-width="1.5" stroke-dasharray="5 4"');
  h+=t(x(12.4),yy(-.8),'front pin','end')+t(x(60.6),yy(-.8),'motor shaft','start')+t(x(57.2),yy(8),'sensor','start')+`<path d="M${x(51)} ${yy(7)}L${x(56.5)} ${yy(-9)}" stroke="var(--mid)" stroke-width="1.5" fill="none"/>`+t(x(56.8),yy(-11),'magnet on cam E','start')
    +t(x(12.4),yy(17),'lever G','end')+`<path d="M${x(12.600)} ${yy(16.200)}H${x(14.700)}" stroke="var(--ink)"/>`+t(x(11),yy(-14),'groove','end')+`<path d="M${x(11.3)} ${yy(-13.300)}L${x(19)} ${yy(-G.g[2][1])}" stroke="var(--ink)"/>`+t(x(35),yy(-26),'disc 2.8 mm, next disc 5.4 mm on');
  $('cut').innerHTML=h; }
{ const N={motor:'Motor',rear:'Rear plate, 4 posts',spindle:'Spindle',magnet:'Magnet',cam_e:'E',cam_b:'B',cam_c:'C',cam_f:'F',cam_d:'D',cam_a:'A',cam_g:'G',carrier:'Front plate',bars:'Bars'};
  const at={motor:[7.2,47],rear:[22,72],spindle:[34.4,67],magnet:[37.7,74],carrier:[89.9,33],bars:[95.200,45]};
  $('ex').insertAdjacentHTML('beforeend',Object.entries(N).map(([k,v])=>{const p=at[k]||[X[k][0][0]-1,X[k][0][1]+(k==='cam_e'?4:6)], up=k==='spindle'||k==='magnet';
    return `<span class="tag" style="left:${p[0]}%;top:${p[1]}%">${v}</span>`+(up?`<svg style="position:absolute;inset:0;height:100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${p[0]} ${p[1]-5}V${X[k][0][1]}" stroke="var(--ink)" vector-effect="non-scaling-stroke"/></svg>`:'')}).join('')); }

const go=d=>{play=false;$('play').textContent='Play';goal=forwardTo(drum,d);if(goal<drum)goal+=360;run()};
root.addEventListener('click',e=>{const c=e.target.closest('button[data-c]'),d=e.target.closest('[data-d],[data-go]');
  if(c){cam=c.dataset.c;draw()} if(d)go(+(d.dataset.d??d.dataset.go))});
$('drum').oninput=e=>{play=false;goal=null;$('play').textContent='Play';drum=+e.target.value;draw()};
$('next').onclick=()=>go((Math.floor(drum/36+1e-6)+1)%10);
$('play').onclick=()=>{play=!play;goal=null;$('play').textContent=play?'Pause':'Play';if(play)run()};
const calm=matchMedia('(prefers-reduced-motion: reduce)'); let on=false,last=0,rest=0;
function run(){ if(goal!==null&&calm.matches){drum=goal;goal=null;draw();return} if(!on){on=true;last=performance.now();requestAnimationFrame(step)} }
function step(t){ const dt=Math.min(.05,(t-last)/1000); last=t;
  if(goal!==null){drum=Math.min(goal,drum+dt*35);if(drum>=goal)goal=null;else if(drum>=360){drum-=360;goal-=360}draw(); }
  else if(play){ if(rest>0)rest-=dt; else{const b=Math.floor(drum/36+1e-6),n=drum+dt*24;if(n>=(b+1)*36){drum=(b+1)*36;rest=.8}else drum=n;draw()} }
  if(goal!==null||play)requestAnimationFrame(step);else on=false; }
const ro=new ResizeObserver(chart);ro.observe($('chart'));chart();
}
