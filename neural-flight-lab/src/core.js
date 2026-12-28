// Neural Flight Lab — physics of the three machines, their teachers, and the network that learns from them. Pure, no DOM.
// Pend: a 1 m pole on a speed-controlled cart. Duo: two 0.5 m poles, hinged end to end, on the same cart. Plane: longitudinal (side-view) dynamics of an 850 kg light aircraft.
export const clamp=(v,a,b)=>v<a?a:v>b?b:v,G=9.81;
/* ---------- physics ---------- */
export const Pend={key:'pend',
 inputs:['Position','Direction x','Direction y','Angular vel','Cart speed'],outputs:['Cart speed'],T:22,dt:1/60,
 start(a=Math.PI){return{t:0,x:0,v:0,a,w:0,u:[0],hit:false,L:1,wind:0}},
 sense(s){return[s.x/3,Math.sin(s.a),Math.cos(s.a),s.w/8,s.v/4]},
 step(s,u,dt){ // cart is a speed-controlled drive; pole is a point mass on a light rod of L metres; wind is a sideways push on it in m/s²
  s.u=u;const h=dt/4;
  for(let i=0;i<4;i++){
   let acc=clamp((u[0]*4-s.v)/.2,-30,30);
   let v=s.v+acc*h;
   if(Math.abs(s.x+v*h)>3){v=0;acc=clamp((v-s.v)/h,-60,60);s.x=clamp(s.x,-3,3);s.hit=true}else s.x+=v*h;
   s.v=v;s.w+=((G*Math.sin(s.a)+(s.wind-acc)*Math.cos(s.a))/s.L-.12*s.w)*h;s.a+=s.w*h}
  s.t+=dt},
 // teacher: pump energy while the pole is low, balance it when it is high
 K:[9.43,2.63,7.01,.92],
 bal:(()=>{const p=[1.4,1.6,3.6,4.2];let c=[1];for(const r of p){const d=[...c,0];c.forEach((v,i)=>d[i+1]+=v*r);c=d}
  const kx=c[4]/G,kv=c[3]/G;return[kx,kv,c[2]+G+kx,c[1]+kv]})(), // pole placement on the linearised model
 teach(i){const K=Pend.K,b=Pend.bal,x=i[0]*3,sn=i[1],cs=i[2],w=i[3]*8,v=i[4]*4,E=w*w/2+G*(cs-1);
  const up=1/(1+Math.exp(-(cs-K[3])*25)),hold=b[0]*x+b[1]*v+b[2]*sn+b[3]*w,sw=K[0]*clamp(E,-12,6)*w*cs*.5-K[1]*x-K[2]*v*.5;
  return[clamp((v+.2*clamp(up*hold+(1-up)*sw,-18,18))/4,-.98,.98)]},
 random(){const R=Math.random,s=Pend.start(R()<.5?Math.PI+(R()-.5)*.6:R()*6.283);s.x=(R()-.5)*4;s.v=(R()-.5)*3;s.w=(R()-.5)*(R()<.5?2:10);if(R()<.4){s.a=(R()-.5)*.7;s.w=(R()-.5)*3}return s},
 shake(s){if(Math.random()<.004)s.w+=(Math.random()-.5)*4},dead(s){return s.t>14}};
/* two poles hinged end to end on the same cart: a, w are the lower pole's angle and speed, b, z the upper pole's */
// equations of motion for equal point masses on light rods of L metres, cart acceleration given
function duoAcc(a,w,b,z,L,acc){
 const c=Math.cos(a-b),n=Math.sin(a-b),r=2*(G*Math.sin(a)-acc*Math.cos(a))/L-z*z*n-.05*w,q=(G*Math.sin(b)-acc*Math.cos(b))/L+w*w*n-.05*(z-w),d=2-c*c;
 return[(r-c*q)/d,(2*q-c*r)/d]}
export const bend=v=>Math.atan2(Math.sin(v),Math.cos(v));
export const Duo={key:'duo',
 inputs:['Position','Lower angle','Upper angle','Lower speed','Upper speed','Cart speed'],outputs:['Cart speed'],dt:1/60,
 start(a=0,b=a){return{t:0,x:0,v:0,a,w:0,b,z:0,u:[0],hit:false,L:.5,wind:0}},
 sense(s){return[s.x/3,bend(s.a)/.5,bend(s.b)/.5,s.w/4,s.z/4,s.v/4]},
 step(s,u,dt){s.u=u;const h=dt/4;
  for(let i=0;i<4;i++){
   let acc=clamp((u[0]*4-s.v)/.2,-30,30),v=s.v+acc*h;
   if(Math.abs(s.x+v*h)>3){v=0;acc=clamp((v-s.v)/h,-60,60);s.x=clamp(s.x,-3,3);s.hit=true}else s.x+=v*h;
   s.v=v; // the poles by Runge-Kutta 4: they are fast and coupled
   const y=[s.a,s.w,s.b,s.z],f=(k,d)=>{const[a,w,b,z]=y.map((v,i)=>v+(k?k[i]*d:0)),[p,q]=duoAcc(a,w,b,z,s.L,acc-s.wind);return[w,p,z,q]};
   const k1=f(),k2=f(k1,h/2),k3=f(k2,h/2),k4=f(k3,h);
   [s.a,s.w,s.b,s.z]=y.map((v,i)=>v+(k1[i]+2*k2[i]+2*k3[i]+k4[i])*h/6)}
  s.t+=dt},
 // teacher: the linear-quadratic regulator of the model linearised at upright (see lqr)
 teach(i){const k=Duo.K??=lqr();return[clamp(k.reduce((u,v,j)=>u-v*i[j],0),-.98,.98)]},
 random(){const R=Math.random,s=Duo.start((R()-.5)*.24);s.b=s.a+(R()-.5)*.2;s.x=(R()-.5)*3;s.v=(R()-.5)*2;s.w=(R()-.5)*1;s.z=(R()-.5)*1;return s},
 shake(s){const R=Math.random;if(R()<.01){s.w+=(R()-.5)*.6;s.z+=(R()-.5)*.6}},
 dead(s){return s.t>10||Math.abs(s.a)>.9||Math.abs(s.b)>.9}};
// Riccati iteration on the simulator itself, linearised by small steps from upright, in the units of the readings
export function lqr(Q=[1,1,1,.1,.1,.1],R=3){
 const n=6,S=[3,.5,.5,4,4,4],put=x=>{const s=Duo.start();[s.x,s.a,s.b,s.w,s.z,s.v]=x.map((v,i)=>v*S[i]);return s},go=(x,u)=>{const s=put(x);Duo.step(s,[u],Duo.dt);return Duo.sense(s)},e=1e-5,z=Array(n).fill(0);
 const A=z.map((_,j)=>{const p=[...z],m=[...z];p[j]=e;m[j]=-e;const a=go(p,0),b=go(m,0);return a.map((v,i)=>(v-b[i])/2/e)}),B=go(z,e).map((v,i)=>(v-go(z,-e)[i])/2/e); // A[column][row]
 let P=z.map((_,i)=>z.map((_,j)=>i===j?Q[i]:0)),K=z;
 for(let it=0;it<3000;it++){
  const PB=P.map(r=>r.reduce((s,v,j)=>s+v*B[j],0)),d=R+B.reduce((s,v,i)=>s+v*PB[i],0);
  K=A.map(c=>c.reduce((s,v,i)=>s+v*PB[i],0)/d);
  // Joseph form, (A−BK)ᵀP(A−BK) + Q + RKᵀK: stays symmetric and positive, where the short form drifts
  const C=A.map((c,j)=>c.map((v,i)=>v-B[i]*K[j])),PC=C.map(c=>P.map(r=>r.reduce((s,v,j)=>s+v*c[j],0)));
  const N=z.map((_,i)=>z.map((_,j)=>(i===j?Q[i]:0)+R*K[i]*K[j]+C[i].reduce((s,v,k)=>s+v*PC[j][k],0)));P=N.map((r,i)=>r.map((v,j)=>(v+N[j][i])/2))}
 return K}
export const Plane={key:'plane',
 inputs:['Altitude error','Climb rate','Pitch','Pitch rate','Airspeed'],outputs:['Elevator','Throttle'],T:75,dt:1/60,
 start(){return{t:0,x:0,h:0,vx:0,vz:0,a:0,w:0,u:[0,-1],thr:0,el:0,target:200,gx:0,gz:0,ground:true,crash:false,alpha:0,V:0,m:850}},
 sense(s){return[clamp((s.target-s.h)/80,-1.5,1.5),s.vz/15,s.a/.5,s.w,(s.V-50)/25]},
 step(s,u,dt){ // rigid-body longitudinal dynamics: lift, drag, moment, thrust, stall
  s.u=u;s.el+=(u[0]-s.el)*Math.min(1,dt/.08);s.thr+=((u[1]+1)/2-s.thr)*Math.min(1,dt/.5);
  const n=2,h=dt/n,m=s.m,S=16.2,c=1.49,I=1825;
  for(let i=0;i<n;i++){
   const ax=s.vx-s.gx,az=s.vz-s.gz,V=Math.hypot(ax,az),ga=Math.atan2(az,ax);
   let al=V>1?s.a-ga:0;al=Math.atan2(Math.sin(al),Math.cos(al));
   const Vs=Math.max(V,8),q=.5*1.225*Math.exp(-s.h/8500)*V*V*S,qh=clamp(s.w*c/(2*Vs),-.15,.15),de=-s.el*.42;
   const st=1/(1+Math.exp(-(Math.abs(al)-.27)*45)),sa=Math.sin(al);
   const CLl=.31+5.14*al+3.9*qh+.43*de,CL=(1-st)*CLl+st*2*Math.sign(al)*sa*sa*Math.cos(al);
   const CD=(1-st)*(.031+.054*CLl*CLl)+st*(.05+2*sa*sa);
   const Cm=-.015-.89*sa-12.4*qh-1.28*de;
   const L=q*CL,D=q*CD,Th=s.thr*Math.min(4500,179000/Math.max(V,20)),cg=Math.cos(ga),sg=Math.sin(ga);
   let Fx=Th*Math.cos(s.a)-D*cg-L*sg,Fz=Th*Math.sin(s.a)-D*sg+L*cg-m*G,M=q*c*Cm;
   if(s.ground){const N=Math.max(0,-Fz);Fx-=N*.03*Math.sign(s.vx);M-=N*.28;if(Fz<0)Fz=0}
   s.vx+=Fx/m*h;s.vz+=Fz/m*h;s.w+=M/I*h;s.a+=s.w*h;s.x+=s.vx*h;s.h+=s.vz*h;
   if(s.ground){if(s.vx<0)s.vx=0;if(s.a<0){s.a=0;if(s.w<0)s.w=0}if(s.a>.21){s.a=.21;if(s.w>0)s.w=0}if(s.h>.02)s.ground=false;else{s.h=Math.max(0,s.h);if(s.vz<0)s.vz=0}}
   else if(s.h<=0){const p=Math.atan2(Math.sin(s.a),Math.cos(s.a));
    if(s.vz<-4||p<-.12||p>.35||s.vx<0){s.crash=true;s.h=0;return}
    s.ground=true;s.h=0;s.vz=0;s.a=Math.max(0,p)}
   s.alpha=al;s.V=V}
  s.t+=dt},
 // teacher: altitude error -> climb rate -> pitch -> elevator; throttle holds airspeed
 teach(i){const e=i[0]*80,vz=i[1]*15,th=i[2]*.5,q=i[3],V=Math.max(i[4]*25+50,18);
  const vc=clamp(e*.35,-9,9),al=clamp((850*G/(.5*1.2*V*V*16.2)-.31)/5.14,-.06,.17);
  const tc=clamp(al+clamp(vz+(vc-vz)*1.5,-14,14)/V,-.3,.36);
  const ff=(.015+.89*al)/1.28/.42;
  return[clamp(ff+2.2*(tc-th)-.55*q,-.95,.95),clamp((56-V)*.09+vc*.09-.25,-.95,.95)]},
 random(){const R=Math.random,s=Plane.start();s.target=60+R()*380;if(R()<.7){s.ground=false;s.h=60+R()*380;s.vx=36+R()*40;s.vz=(R()-.5)*16;s.a=(R()-.4)*.5;s.w=(R()-.5)*.8;s.thr=R()}return s},
 shake(s){const R=Math.random;s.gz+=(R()-.5)*1.2-s.gz*.02;if(R()<.002)s.target=60+R()*380},dead(s){return s.crash||s.t>30||s.h>900}};
/* ---------- neural network: inputs > 8 > 8 > outputs, tanh, trained with Adam ---------- */
export class Net{
 constructor(I,O,w){this.sz=[I,8,8,O];this.act=this.sz.map(n=>new Float64Array(n));this.del=this.sz.map(n=>new Float64Array(n));
  let n=0;this.off=[];for(let l=0;l<3;l++){this.off.push(n);n+=(this.sz[l]+1)*this.sz[l+1]}
  this.w=new Float64Array(n);this.g=new Float64Array(n);this.m=new Float64Array(n);this.v=new Float64Array(n);this.k=0;
  if(w)this.w.set(w);else for(let l=0;l<3;l++){const a=this.sz[l],r=Math.sqrt(6/(a+this.sz[l+1]));for(let j=0;j<this.sz[l+1];j++)for(let i=0;i<a;i++)this.w[this.off[l]+j*(a+1)+i]=(Math.random()*2-1)*r}}
 run(x){const A=this.act,w=this.w;for(let i=0;i<this.sz[0];i++)A[0][i]=x[i];
  for(let l=0;l<3;l++){const n=this.sz[l],a=A[l],b=A[l+1];let k=this.off[l];for(let j=0;j<b.length;j++){let s=0;for(let i=0;i<n;i++)s+=w[k++]*a[i];s+=w[k++];b[j]=Math.tanh(s)}}
  return Array.from(A[3])}
 back(y){const A=this.act,D=this.del,w=this.w,g=this.g;let L=0; // squared error, gradient by the chain rule
  for(let j=0;j<y.length;j++){const o=A[3][j],e=o-y[j];L+=e*e;D[3][j]=e*(1-o*o+.02)}
  for(let l=2;l>=0;l--){const n=this.sz[l],a=A[l],d=D[l+1],p=D[l];p.fill(0);let k=this.off[l];
   for(let j=0;j<d.length;j++){for(let i=0;i<n;i++){p[i]+=w[k]*d[j];g[k++]+=d[j]*a[i]}g[k++]+=d[j]}
   if(l)for(let i=0;i<n;i++)p[i]*=1-a[i]*a[i]}
  return L/y.length}
 adam(lr,n){this.k++;const c1=1-.9**this.k,c2=1-.999**this.k;for(let i=0;i<this.w.length;i++){const g=this.g[i]/n;this.m[i]=.9*this.m[i]+.1*g;this.v[i]=.999*this.v[i]+.001*g*g;this.w[i]-=lr*this.m[i]/c1/(Math.sqrt(this.v[i]/c2)+1e-8);this.g[i]=0}}}
export class Trainer{
 constructor(P,w,epoch=0){this.P=P;this.net=new Net(P.inputs.length,P.outputs.length,w);this.epoch=epoch;this.X=[];this.Y=[];this.p=0;this.s=P.random()}
 // one epoch: 600 fresh states visited by the network, labelled by the teacher, then 60 minibatches of 64
 step(){const P=this.P,net=this.net;
  for(let i=0;i<600;i++){const x=P.sense(this.s),y=P.teach(x);if(i%3===0){this.X[this.p]=x;this.Y[this.p]=y;this.p=(this.p+1)%40000}
   const u=net.run(x),t=this.epoch<15?y:u;P.shake(this.s);P.step(this.s,t,P.dt);if(P.dead(this.s)||(i%600===0&&Math.random()<.3))this.s=P.random()}
  let L=0;const lr=Math.max(3e-4,.006*.5**(this.epoch/150));
  for(let b=0;b<60;b++){for(let k=0;k<64;k++){const j=Math.random()*this.X.length|0;net.run(this.X[j]);L+=net.back(this.Y[j])}net.adam(lr,64)}
  this.epoch++;return L/60/64}}
