'use strict';
/* World Radio Map — the page. The logic that needs no page is in src/core.js. */
{
const C=window.RadioCore,X=window.RadioText,VERSION='0.11.0',ANDROID=window.RadioAndroid?new Proxy({},{get:(o,k)=>(...a)=>window.RadioAndroid.postMessage(JSON.stringify([k,...a]))}):null,IOS=window.RadioIPhone||null,NATIVE=ANDROID||IOS;   // the phone apps' bridges: MainActivity.java, ios/bridge.js
/* ---------- helpers and saved data ---------- */
const $=i=>document.getElementById(i);
const KEY='world-radio-map.v1', MAX=10000, APP_TAG='world-radio-map';
const ICON={folder:'<svg viewBox="0 0 24 24"><path d="M3 5h7l2 2.500h9V19H3z"/></svg>',play:'<svg viewBox="0 0 24 24"><path d="M7 4l14 8-14 8z"/></svg>',stop:'<svg viewBox="0 0 24 24"><path d="M5 5h14v14H5z"/></svg>',
  heart:'<svg viewBox="0 0 24 24"><path d="M12 20.500S3.500 15.500 3.500 9.200A4.700 4.700 0 0112 6.600a4.700 4.700 0 018.500 2.600c0 6.300-8.500 11.300-8.500 11.300z"/></svg>'};
C.developing(location.hostname==='localhost');
let saved;try{saved=C.restore(JSON.parse(localStorage.getItem(KEY)))}catch{saved=C.restore()}
/* ---------- the language: src/i18n.js holds the texts ---------- */
/* A text on the page is a literal string, or ['English text with {0}', value, ...]. put() remembers what it has put where, so that
   another choice of language writes everything again without touching the radio. */
const asked=new URLSearchParams(location.search).get('lang');if(X.LANGUAGES[asked])saved.lang=asked;
let lang=X.choose(navigator.languages||[navigator.language],saved.lang);
const t_=(x,...v)=>X.get(lang,x,v),words=m=>typeof m==='function'?words(m()):Array.isArray(m)?t_(m[0],...m.slice(1).map(words)):m==null?'':String(m);
const written=new Map;
function put(e,msg,what='textContent'){if(typeof e==='string')e=$(e);let o=written.get(e);if(!o)written.set(e,o={});o[what]=msg;const s=words(msg);if(what in e)e[what]=s;else e.setAttribute(what,s)}
{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;
  while(n=w.nextNode()){const x=n.data.trim();if(x&&X.has(x)&&!n.parentElement.closest('.brand h1,script')){const[a,b]=n.data.split(x);put(n,()=>a+t_(x)+b,'data')}}
  for(const e of document.body.querySelectorAll('[aria-label],[title],[placeholder]'))for(const a of['aria-label','title','placeholder'])if(e.hasAttribute(a))put(e,[e.getAttribute(a)],a)}
let warned=false;
function persist(){const d=JSON.stringify(saved);IOS?.keep(d);try{localStorage.setItem(KEY,d)}catch{if(!warned){warned=true;toast(['This browser is not letting the app save. Use Save backup under Favourites.'])}}}
const regions={},names=()=>{try{return regions[lang]||=new Intl.DisplayNames([lang],{type:'region'})}catch{return null}};
const cname=c=>{try{return names()?.of(c)||c}catch{return c}};
const fmt=n=>n.toLocaleString(lang);
const {web,norm,proj}=C;

/* ---------- map outlines (filled in once the country file has loaded) ---------- */
const land=new Path2D(), globe=new Path2D(), labels=[];
for(let i=-90;i<=90;i+=3){const[x,y]=proj(180,i);i>-90?globe.lineTo(x,y):globe.moveTo(x,y)}
for(let i=90;i>=-90;i-=3)globe.lineTo(...proj(-180,i));
globe.closePath();
let shapes=null,isoNum={};const byId={};                     // country number -> its outline on the flat map
function buildLand(topo){
/* Rings that cross the date line are unrolled past 180 degrees and drawn on both edges; the globe outline clips the excess. */
for(const f of topo){
  const g=f.geometry;if(!g)continue;
  const own=new Path2D();
  let best=null;
  for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates)poly.forEach((ring,ri)=>{
    let off=0,prev=null,lo=1e3,hi=-1e3;
    const u=ring.map(([a,b])=>{if(prev!==null){if(a-prev>180)off-=360;else if(a-prev<-180)off+=360}prev=a;a+=off;lo=Math.min(lo,a);hi=Math.max(hi,a);return[a,b]});
    const wrap=u[u.length-1][0]-u[0][0];
    if(Math.abs(wrap)>180)u.push([u[u.length-1][0],-90],[u[0][0],-90]);   // Antarctica goes round the pole
    for(const d of[0,lo<-180?360:0,hi>180?-360:0].filter((d,i)=>!i||d)){u.forEach(([a,b],i)=>{const[x,y]=proj(a+d,b);i?own.lineTo(x,y):own.moveTo(x,y)});own.closePath()}
    if(!ri){let A=0,X=0,Y=0,x0=9,x1=-9;const p=u.map(c=>proj(c[0],c[1]));
      p.forEach((q,i)=>{const r=p[(i+1)%p.length],w=q[0]*r[1]-r[0]*q[1];A+=w;X+=(q[0]+r[0])*w;Y+=(q[1]+r[1])*w;x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0])});
      if(A&&(!best||Math.abs(A)>best.a))best={a:Math.abs(A),x:X/(3*A),y:Y/(3*A),w:x1-x0}}
  });
  land.addPath(own);if(f.id!=null)(byId[f.id]||=new Path2D()).addPath(own);
  if(best){const[lo,la]=C.invert(best.x,best.y);labels.push({...best,lo,la,id:f.id,t:f.properties.name})}
}
}
const cv=$('map'),cx=cv.getContext('2d');
let W=1,H=1,D=1,view={k:200,x:0,y:0},kmin=100,moved=false;
const TOP=proj(0,80)[1],BOT=proj(0,-56)[1],XM=proj(180,0)[0];
/* The same view for the flat map and the globe: view.k is the scale. The globe adds eye, the place that faces the viewer. */
const RAD=Math.PI/180,FLAT=.8707;                             // the flat map's scale along the equator, so that switching keeps the size
let ball=!!saved.ball,eye=[12,30],TX=0,TY=0,TZ=1,trn=C.turn(12,30);
const br=()=>view.k*FLAT,bx=()=>W/2,by=()=>near&&phone.matches?H*.24:H/2;
const face=(lo,la)=>{eye=[((lo+540)%360+360)%360-180,Math.max(-88,Math.min(88,la))];trn=C.turn(eye[0],eye[1])};
function T(o){                                                // where is it on the screen? TX, TY; false when it is behind the globe
  if(!ball){TX=sx(o.x);TY=sy(o.y);TZ=1;return true}
  const v=o._v||(o._v=C.vec(o.lo,o.la)),q=v[2]*trn.cl+v[0]*trn.sl;TZ=v[1]*trn.sp+q*trn.cp;
  TX=bx()+(v[0]*trn.cl-v[2]*trn.sl)*br();TY=by()-(v[1]*trn.cp-q*trn.sp)*br();return TZ>.02}
function setBall(on){
  if(on===ball)return;cancelAnimationFrame(anim);
  if(on){const[lo,la]=C.invert((W/2-view.x)/view.k,(H/2-view.y)/view.k);
    if(cur?.la!=null&&!moved)face(cur.lo,cur.la);else face(Math.max(-180,Math.min(180,lo))||0,la);ball=true;view.k=Math.max(view.k,fit()/FLAT)}
  else{ball=false;const[x,y]=proj(eye[0],eye[1]);view.x=W/2-x*view.k;view.y=H/2-y*view.k}
  saved.ball=on?1:0;persist();v3d();clamp();if(ball)loadBall();reset();compute()}
const fit=()=>Math.min(W*.45,(H-40)*.45);
function home(whole){
  if(ball){view.k=fit()/FLAT;if(cur?.la!=null)face(cur.lo,cur.la);return}
  const pad=W<600?44:56;view.k=Math.min(W/(2*XM),(H-pad)/(BOT-TOP));view.x=W/2;view.y=pad+(H-pad-(TOP+BOT)*view.k)/2-(W<600?2:8)
  if(H>W*1.05&&!whole){const k=Math.min(2.4,(H-pad)/((BOT-TOP)*view.k)),[x,y]=cur?.la!=null?proj(cur.lo,cur.la):proj(12,30);       // a tall screen: closer in, around the last station
    view.k*=k;view.x=W/2-x*view.k;view.y=H/2-y*view.k}}
const sx=x=>x*view.k+view.x, sy=y=>y*view.k+view.y;
function clamp(){kmin=Math.min(W/(2*XM),H/(BOT-TOP))*.8;
  if(ball){view.k=Math.min(Math.max(view.k,fit()*.7/FLAT),kmin*260);return}
  view.k=Math.min(Math.max(view.k,kmin),kmin*260);
  const m=.35;view.x=Math.min(Math.max(view.x,W*m-XM*view.k),W*(1-m)+XM*view.k);
  view.y=Math.min(Math.max(view.y,H*m-BOT*view.k),H*(1-m)-TOP*view.k)}
function zoomAt(f,x,y){
  if(ball){const un=()=>C.unsee((x-bx())/br(),(by()-y)/br(),trn),a=un();view.k*=f;clamp();const b=un();if(a&&b){let d=a[0]-b[0];if(d>180)d-=360;else if(d<-180)d+=360;face(eye[0]+d,eye[1]+a[1]-b[1])}changed();return}
  const o=view.k;view.k*=f;const kk=Math.min(Math.max(view.k,kmin),kmin*260);view.k=kk;f=kk/o;view.x=x-(x-view.x)*f;view.y=y-(y-view.y)*f;changed()}
let anim=0;
function fly(x,y,k){cancelAnimationFrame(anim);moved=true;
  if(ball){const[lo,la]=C.invert(x,y),[a,b]=eye,k0=view.k,t0=performance.now(),dur=matchMedia('(prefers-reduced-motion:reduce)').matches?0:900;let d=lo-a;if(d>180)d-=360;else if(d<-180)d+=360;
    const far=Math.min(1,Math.hypot(d,la-b)/70);               // a long way: draw back a little on the way
    const go=t=>{let p=dur?Math.min(1,(t-t0)/dur):1;p=p*p*(3-2*p);face(a+d*p,b+(la-b)*p);view.k=Math.max(fit()*.8/FLAT,k0*Math.pow(k/k0,p)*(1-.3*far*Math.sin(Math.PI*p)));changed();if(p<1)anim=requestAnimationFrame(go)};
    anim=requestAnimationFrame(go);return}
  const s={...view},cx0=(W/2-s.x)/s.k,cy0=(H/2-s.y)/s.k,t0=performance.now(),dur=matchMedia('(prefers-reduced-motion:reduce)').matches?0:650;
  const step=t=>{let p=dur?Math.min(1,(t-t0)/dur):1;p=p*p*(3-2*p);view.k=s.k*Math.pow(k/s.k,p);
    const u=Math.abs(k-s.k)<1e-6?p:(1/s.k-1/view.k)/(1/s.k-1/k);
    view.x=W/2-(cx0+(x-cx0)*u)*view.k;view.y=H/2-(cy0+(y-cy0)*u)*view.k;changed();if(p<1)anim=requestAnimationFrame(step)};
  anim=requestAnimationFrame(step)}

/* ---------- station directory ---------- */
const all=new Map();            // id -> station
let servers=['de1.api.radio-browser.info','fi1.api.radio-browser.info','all.api.radio-browser.info'];
function place(s){if(s.la!=null&&s.x==null)[s.x,s.y]=proj(s.lo,s.la);return s}
let unchecked=[],chkT=0;
function add(rows){let n=0;for(const s of rows)if(s&&!all.has(s.id)){all.set(s.id,place(s));unchecked.push(s);n++}checkPlaces();return n}
function checkPlaces(){                                       // in small slices, so the map never stutters
  if(chkT||!shapes||!unchecked.length)return;
  chkT=setTimeout(()=>{chkT=0;const t=performance.now();let hit=false;
    while(unchecked.length&&performance.now()-t<12){const s=unchecked.pop();if(C.misplaced(s,shapes)){s._m=true;hit=true}}
    if(unchecked.length)checkPlaces();else{compute();return}if(hit)draw()},8)}
const kinds=s=>{const k=saved.issues[s.id]?.k,o=k?Object.keys(k):[];if(s._m&&!o.includes('place'))o.push('place');return o};
const english=(()=>{try{const d=new Intl.DisplayNames(['en'],{type:'region'});return c=>{try{return d.of(c)||c}catch{return c}}}catch{return c=>c}})();
const idx=s=>s._l===lang?s._q:(s._l=lang,s._q=[s.n,s.s,english(s.c),cname(s.c),s.t,...C.categories(s),...C.categories(s).map(g=>t_(g))].join(' ').toLowerCase());   // found by its English words and by the reader's own
const strip=({x,y,_q,_l,_g,_m,_v,...s})=>s;
async function api(path,ms=25000){
  let err;
  for(const host of[...servers]){
    const ac=new AbortController(),t=setTimeout(()=>ac.abort(),ms);
    try{const r=await fetch('https://'+host+path,{signal:ac.signal});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();
      servers=[host,...servers.filter(h=>h!==host)];return j}
    catch(e){err=e}finally{clearTimeout(t)}
  }
  throw err;
}
const Q=o=>'/json/stations/search?'+new URLSearchParams({hidebroken:'true',order:'clickcount',reverse:'true',...o});
/* one-day cache, so reopening is instant and the volunteer-run directory is not hammered */
const idb=(mode,fn)=>new Promise((ok,no)=>{const o=indexedDB.open(KEY,1);o.onupgradeneeded=()=>o.result.createObjectStore('c');o.onerror=()=>no(o.error);
  o.onsuccess=()=>{const tx=o.result.transaction('c',mode),q=fn(tx.objectStore('c'));tx.oncomplete=()=>{ok(q.result);o.result.close()};tx.onerror=()=>no(tx.error)}});
let loading=false;
async function load(){
  if(loading)return;loading=true;$('down').hidden=true;put('stat',['Contacting the station directory…']);
  let old=null;
  try{old=await idb('readonly',s=>s.get('list3'))}catch{}
  if(old?.rows?.length){add(C.stations(old.rows,MAX*3));refresh();if(Date.now()-old.at<864e5){done();return}}
  let off=0,got=0;
  try{
    for(const lim of[1000,3000,3000,3000]){
      const rows=await api(Q({has_geo_info:'true',limit:lim,offset:off}));
      if(!Array.isArray(rows))throw Error('Unexpected answer');
      off+=lim;got+=rows.length;add(rows.slice(0,lim).map(norm));refresh();
      put('stat',['{0} stations so far…',()=>fmt(mapped())]);
      if(rows.length<lim||got>=MAX)break;
    }
    done();
    const rows=[...all.values()].map(strip);
    idb('readwrite',s=>s.put({at:Date.now(),rows},'list3')).catch(()=>{});
  }catch(e){
    done();
    if(!got&&!old?.rows?.length){
      put('stat',['Not connected']);
      put('downmsg',[navigator.onLine===false?'You are offline. Connect to the internet, then try again.':'The station directory did not answer. It may be down for a moment, or blocked on this network.']);
      $('down').hidden=false;
    }
  }
}
const mapped=()=>{let n=0;for(const s of all.values())if(s.la!=null)n++;return n};
function done(){loading=false;put('stat',['{0} stations on the map',()=>fmt(mapped())]);refresh()}

/* ---------- filtering ---------- */
let qT=0,qN=0,cities=[];
let tab='map',near=null,limit=80,shown=[],dots=[],busy=false;
for(const g of[...C.CATEGORIES.map(c=>c.name),C.OTHER])$('genre').append(new Option(t_(g),g));
let probKind='';
const isFav=id=>saved.favs.some(f=>f.id===id);
function fill(){
  const cnt={};for(const s of all.values())if(s.c)cnt[s.c]=(cnt[s.c]||0)+1;
  const sel=$('country'),v=sel.value,o=Object.keys(cnt).map(c=>[cname(c),c]).sort((a,b)=>a[0].localeCompare(b[0],lang));
  const gc={};for(const s of all.values())for(const g of C.categories(s))gc[g]=(gc[g]||0)+1;
  for(const o of $('genre').options)if(o.value)o.textContent=t_(o.value)+(gc[o.value]?' ('+fmt(gc[o.value])+')':'');
  sel.replaceChildren(new Option(t_('All countries'),''),...o.map(([n,c])=>new Option(n,c)));sel.value=v;
}
function problems(){const m=new Map;for(const e of Object.values(saved.issues))m.set(e.s.id,all.get(e.s.id)||place(e.s));for(const s of all.values())if(s._m)m.set(s.id,s);
  const at=s=>Math.max(0,...Object.values(saved.issues[s.id]?.k||{}).map(o=>o.at));return[...m.values()].sort((a,b)=>at(b)-at(a)||b.p-a.p)}
function matches(){
  const words=$('q').value.toLowerCase().trim().split(/\s+/).filter(Boolean),c=$('country').value,g=$('genre').value;
  const src=tab==='fav'?inFolder():tab==='recent'?saved.recent:tab==='prob'?problems():all.values(),out=[];
  for(const s of src){if(c&&s.c!==c)continue;if(g&&!C.categories(s).includes(g))continue;if(tab==='prob'&&probKind&&!kinds(s).includes(probKind))continue;if(words.length){const i=idx(s);if(!words.every(w=>i.includes(w)))continue}out.push(s)}
  return out;
}
const inView=s=>s.x!=null&&T(s)&&TX>=0&&TX<=W&&TY>=0&&TY<=H;
let refT=0;
function refresh(){fillSoon();compute()}
function fillSoon(){clearTimeout(refT);refT=setTimeout(fill,60)}
const count=(L,one,many)=>L.length===1?[one]:[many,fmt(L.length)];
function compute(){
  const m=matches(),searching=$('q').value.trim()||$('country').value;
  dots=m.filter(s=>s.x!=null);
  let L=m,t;
  const q=$('q').value.trim();
  if(tab==='map'){
    if(near){L=near.list.filter(s=>m.includes(s));t=count(L,'1 station at this spot','{0} stations at this spot')}
    else if(!searching&&moved){L=dots.filter(inView);t=['{0} in this map view, most played first',fmt(L.length)]}
    else t=[searching?'{0} found, most played first':'{0} stations, most played first',fmt(L.length)];
    if(busy)t=['Searching the full directory…'];
    L=[...L].sort((a,b)=>b.p-a.p);
  }else if(tab==='fav')t=count(L,'1 favourite','{0} favourites');
  else if(tab==='prob')t=count(L,'1 station with a problem','{0} stations with a problem');
  else t=['Last stations you played'];
  shown=L;put('headt',t);
  $('clear').hidden=!(near||q||$('country').value||$('genre').value);
  $('nfav').textContent=saved.favs.length||'';
  tools.hidden=tab!=='fav';$('ptools').hidden=tab!=='prob';$('folders').hidden=tab!=='fav';if(tab==='fav')drawFolders();if(tab==='prob')drawKinds();
  const np=problems().length;$('nprob').textContent=np||'';
  const badge=(p,n)=>{document.querySelector('#dock [data-pane='+p+'] i').textContent=n>999?'999+':n||''};badge('fav',saved.favs.length);badge('prob',np);
  put('clear',[near?'Close':'Clear']);document.body.classList.toggle('near',!!near);document.body.classList.toggle('few',tab!=='map'&&!q&&L.length<=12);
  draw();drawList();
}
const where=s=>[s.s,cname(s.c)].filter(Boolean).join(', ')||t_('Country not listed');
const spot=s=>s.la==null?t_('{0} (exact location not published)',where(s)):where(s);
const tools=$('tools');
function drawList(){
  const ul=$('list'),fr=document.createDocumentFragment();
  for(const s of shown.slice(0,limit)){
    const li=document.createElement('li');li.dataset.id=s.id;if(cur?.id===s.id)li.className='on';
    const b=document.createElement('button');b.className='st';
    const n=document.createElement('b');n.textContent=s.n;
    const w=document.createElement('small');w.textContent=spot(s);
    b.append(n,w);
    const g=C.categories(s),d=[g[0]===C.OTHER?s.t.split(', ').filter(Boolean).slice(0,2).join(', '):g.slice(0,3).map(x=>t_(x)).join(', '),s.b&&!(phone.matches&&tab==='fav'&&folder===null&&folderOf(s.id))?s.b+' kbps':''].filter(Boolean).join(' · ');
    if(d){const e=document.createElement('small');e.textContent=d;b.append(e)}
    const at=tab==='fav'?folderOf(s.id):null;if(at&&folder===null){const e=document.createElement('small');e.className='infolder';e.innerHTML=ICON.folder;e.append(at.n);phone.matches?w.before(e):b.append(e)}
    const pk=kinds(s);if(pk.length){const e=document.createElement('span');e.className='pk';for(const k of pk){const i=document.createElement('i');i.className='k-'+k;i.textContent=t_(C.PROBLEMS[k].name);i.title=t_(C.PROBLEMS[k].help);e.append(i)}b.append(e)}
    const h=document.createElement('button');h.className='heart';h.innerHTML=ICON.heart;const f=isFav(s.id);
    h.setAttribute('aria-pressed',f);h.setAttribute('aria-label',t_(f?'Remove {0} from favourites':'Add {0} to favourites',s.n));
    li.append(b);
    if(tab==='fav'){const m=document.createElement('button');m.className='file';m.innerHTML=ICON.folder;m.title=t_('Choose a folder');m.setAttribute('aria-label',t_('Choose a folder for {0}',s.n));m.classList.toggle('in',!!at);li.append(m)}
    li.append(h);fr.append(li);
  }
  if(shown.length>limit){const li=document.createElement('li'),b=document.createElement('button');b.className='more';b.textContent=t_('Show more');li.append(b);fr.append(li)}
  const q=$('q').value.trim(),ct=tab==='map'&&q&&!near?findPlace(q):null;
  if(ct){const li=document.createElement('li'),b=document.createElement('button'),n=document.createElement('b'),w=document.createElement('small');li.className='city';b.className='st';n.textContent=t_('Go to {0}',town(ct));w.textContent=t_('{0} on the map',cname(ct[3]));b.append(n,w);b.onclick=e=>{e.stopPropagation();goCity(ct)};li.append(b);fr.prepend(li)}
  if(!shown.length&&!ct){const li=document.createElement('li');li.className='none';
    li.textContent=t_(tab==='fav'&&!saved.favs.length?'No favourites yet. Press the heart beside any station to keep it here.':tab==='fav'&&folder&&!folderOf(null,folder)?.s.length?'This folder is empty. Press the folder button beside a favourite, or edit the folder, to fill it.':tab==='prob'?probKind?'No problems of this kind recorded.':'No problems recorded. Stations that fail to play are added here by themselves.':tab==='recent'&&!saved.recent.length?'Stations you play will be listed here.':
      busy||loading?'Loading stations…':!all.size?'No stations loaded.':moved&&!near&&!$('q').value&&!$('country').value&&tab==='map'?'No stations in this part of the map. Zoom out or drag.':'Nothing matches. Try fewer words or clear the filters.');fr.append(li)}
  if(phone.matches&&tab==='fav'){const li=document.createElement('li');li.className='tools';li.append(tools);fr.append(li)}else if(tools.parentNode!==ul.parentNode)ul.after(tools);
  ul.replaceChildren(fr);
}
$('list').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.className==='more'){limit+=120;drawList();return}
  const s=shown.find(x=>x.id===b.closest('li').dataset.id);if(!s)return;
  if(b.className==='heart')toggleFav(s);else if(b.classList.contains('file'))choose(s);else{play(s);reveal(s)}
};
function goCity(c){clearTimeout(qT);qN++;busy=false;$('q').value='';if(phone.matches)setPane('globe');moved=true;const[x,y]=proj(c[2],c[1]);fly(x,y,Math.max(view.k,kmin*45));reset();compute()}
function reset(){limit=80;$('list').scrollTop=0}
/* search also asks the directory, which holds far more stations than the map loads */
function find(){
  near=null;reset();clearTimeout(qT);const n=++qN,q=$('q').value.trim(),c=$('country').value;busy=false;
  if(tab==='map'&&(q.length>2||c)){
    busy=true;
    qT=setTimeout(async()=>{
      try{const a=c?{countrycode:c}:{};
        const jobs=q.length>2?[api(Q({...a,name:q,limit:300})),api(Q({...a,tag:q.toLowerCase(),limit:200}))]:[api(Q({...a,limit:1500}))];
        for(const r of await Promise.allSettled(jobs))if(r.value)add(r.value.map(norm))}catch{}
      if(n===qN){busy=false;refresh()}
    },q?450:0);
  }
  compute();
}
$('q').oninput=find;
$('genre').onchange=()=>{near=null;reset();compute()};
$('country').onchange=()=>{find();const c=$('country').value;if(!c)return;
  const p=[...all.values()].filter(s=>s.c===c&&s.x!=null);if(!p.length)return;
  const xs=p.map(s=>s.x).sort((a,b)=>a-b),ys=p.map(s=>s.y).sort((a,b)=>a-b),at=(a,f)=>a[Math.round((a.length-1)*f)];
  const x0=at(xs,.04),x1=at(xs,.96),y0=at(ys,.04),y1=at(ys,.96);
  fly((x0+x1)/2,(y0+y1)/2,Math.min(W*.7/Math.max(x1-x0,.05),H*.7/Math.max(y1-y0,.05)))};
$('clear').onclick=()=>{if(near){near=null;reset();compute();return}near=null;$('q').value='';$('country').value='';$('genre').value='';find()};
function setTab(t){if(t!==tab&&t!=='map'){$('q').value='';$('country').value='';$('genre').value=''}tab=t;near=null;document.body.dataset.tab=t;reset();document.querySelectorAll('#tabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===t));find()}
/* phones: 'globe' shows the map alone, the other panes show one list each */
const phone=matchMedia('(max-width:760px),(max-height:480px) and (pointer:coarse)');
function setPane(p){saved.pane=p;persist();document.body.dataset.pane=p==='globe'?'map':'list';setTab(p==='globe'?'map':p);
  for(const b of document.querySelectorAll('#dock button'))p===b.dataset.pane?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')}
$('dock').onclick=e=>{const b=e.target.closest('button');if(b)setPane(b.dataset.pane)};
function openPlayer(o){saved.open=o?1:0;persist();document.querySelector('footer').classList.toggle('open',o);$('more').setAttribute('aria-expanded',o);put('more',[o?'Fewer player controls':'More player controls'],'aria-label');closeReport()}
$('more').onclick=()=>openPlayer(!saved.open);$('now').onclick=()=>{if(phone.matches)openPlayer(!saved.open)};
phone.onchange=()=>setPane(phone.matches?saved.pane||'globe':'map');
$('tabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)setTab(b.dataset.tab)};

/* ---------- drawing ---------- */
function sprite(r,col){const c=document.createElement('canvas'),z=Math.ceil(r*2+2)*D;c.width=c.height=z;const g=c.getContext('2d');g.fillStyle=col;g.beginPath();g.arc(z/2,z/2,r*D,0,7);g.fill();return c}
let queued=false,sp={};
/* problem marks: a cross for no answer, an open ring for blocked, a triangle for a wrong location, an open violet ring for other reports */
const SHAPE=['silent','blocked','place','site','content'],COL={silent:'#ff8a7a',blocked:'#ff8a7a',place:'#d7a6ff',site:'#d7a6ff',content:'#d7a6ff'};
function glyph(k,X,Y,r){cx.strokeStyle=cx.fillStyle=COL[k];cx.lineWidth=Math.max(1.4,r*.45);cx.beginPath();
  if(k==='silent'){cx.moveTo(X-r,Y-r);cx.lineTo(X+r,Y+r);cx.moveTo(X+r,Y-r);cx.lineTo(X-r,Y+r);cx.stroke()}
  else if(k==='place'){cx.moveTo(X,Y-r*1.25);cx.lineTo(X+r*1.15,Y+r*.85);cx.lineTo(X-r*1.15,Y+r*.85);cx.closePath();cx.fill()}
  else{cx.arc(X,Y,r,0,7);cx.stroke()}}
function draw(){if(!queued){queued=true;requestAnimationFrame(paint)}}
function paint(){
  queued=false;const k=view.k,zoom=k/kmin;
  cx.setTransform(D,0,0,D,0,0);cx.clearRect(0,0,W,H);
  const lit=cur?.c?isoNum[cur.c]:null;                        // the country of the chosen station
  if(ball)paintBall(lit);else{
    cx.setTransform(D*k,0,0,D*k,D*view.x,D*view.y);
    cx.save();cx.clip(globe);cx.fillStyle='#1b527f';cx.fill(land,'evenodd');if(lit&&byId[lit]){cx.fillStyle=LIT;cx.fill(byId[lit],'evenodd')}
    cx.strokeStyle='#0a2f52';cx.lineWidth=.8/k;cx.stroke(land);cx.restore();
    cx.setTransform(D,0,0,D,0,0)}
  const boxes=[];
  if(cur&&place(cur).x!=null&&T(cur))boxes.push([TX-13,TY-15,TX+34+Math.min(30,cur.n.length)*8,TY+15]);      // city names stay clear of the station's label
  if(zoom>1.7&&zoom<40){cx.font='600 14px Barlow,Arial,sans-serif';cx.textAlign='center';cx.textBaseline='middle';cx.fillStyle='#9fcdea';
    for(const l of labels){if(!T(l)||TZ<.25)continue;const X=TX,Y=TY,name=land_(l),w=cx.measureText(name).width;if(X<0||X>W||Y<0||Y>H||l.w*k<w*(ball?2.200:1.25))continue;cx.fillText(name,X,Y);boxes.push([X-w/2-4,Y-10,X+w/2+4,Y+10])}}
  const towns=zoom>2.2&&cities.length?C.pickCities(cities,cityXY,W,H,zoom,cityWidth,boxes,ball&&br()<600?(W<600?9:16):W<600?22:60):[];
  lastTowns=towns.length;
  const r=Math.min(5.5,Math.max(W<600?1.3:1.6,1.2+Math.log2(zoom)*.75-(ball?Math.max(0,1.2-br()/900):0))),key=r.toFixed(1)+D;
  if(sp.key!==key)sp={key,d:sprite(r,'#7dd3fc'),f:sprite(r+2.200,'#ffcf4a'),hd:0};
  const w=sp.d.width/D;cx.globalAlpha=zoom<3?.8:.92;
  const odd=[];
  for(const s of dots){if(!T(s))continue;const X=TX,Y=TY;if(X>-9&&X<W+9&&Y>-9&&Y<H+9){if(s._m||saved.issues[s.id])odd.push(s,X,Y);else cx.drawImage(sp.d,X-w/2,Y-w/2,w,w)}}
  cx.globalAlpha=1;for(let i=0;i<odd.length;i+=3){const ks=kinds(odd[i]);glyph(SHAPE.find(q=>ks.includes(q)),odd[i+1],odd[i+2],Math.max(2.6,r*.95))}
  cx.globalAlpha=1;const fw=sp.f.width/D;
  for(const s of tab==='fav'?shown:saved.favs){place(s);if(s.x!=null&&tab!=='recent'&&T(s))cx.drawImage(sp.f,TX-fw/2,TY-fw/2,fw,fw)}
  if(towns.length){cx.textAlign='left';cx.textBaseline='middle';cx.lineJoin='round';cx.strokeStyle='#0a2f52';cx.lineWidth=3;
    for(const{c,x,y}of towns){cx.font=cityFont(c);cx.fillStyle='#e6f4ff';const z=c[5]?3.2:2.2;cx.fillRect(x-z,y-z,2*z,2*z);cx.strokeText(town(c),x+7,y+.5);cx.fillText(town(c),x+7,y+.5)}}
  if(near&&T(near)){cx.strokeStyle='#fff';cx.lineWidth=2;cx.beginPath();cx.arc(TX,TY,Math.max(12,r+7),0,7);cx.stroke()}
  const bc=$('beacon');bc.hidden=true;
  if(cur){place(cur);if(cur.x!=null){const seen=T(cur);let X=TX,Y=TY;const a=Math.atan2(TY-by(),TX-bx());
    if(seen){bc.hidden=X<-60||Y<-60||X>W+60||Y>H+60;bc.style.transform=`translate(${X}px,${Y}px)`+(ball?` rotate(${a}rad) scaleX(${Math.max(.15,TZ)})`:'')}   // the rings lie flat on the ground
    else{X=Math.max(16,Math.min(W-16,bx()+Math.cos(a)*(br()+12)));Y=Math.max(16,Math.min(H-16,by()+Math.sin(a)*(br()+12)))}                                    // behind the globe: an arrow at the rim
    cx.fillStyle='#1f9d5b';cx.strokeStyle='#fff';cx.lineWidth=2.500;cx.beginPath();
    if(seen)cx.arc(X,Y,7.500,0,7);else{for(const[d,q]of[[0,11],[2.500,10],[-2.500,10]])cx.lineTo(X+Math.cos(a+d)*q,Y+Math.sin(a+d)*q);cx.closePath()}cx.fill();cx.stroke();
    cx.font='600 15px Barlow,Arial,sans-serif';cx.textBaseline='middle';let t=cur.n.length>30?cur.n.slice(0,29)+'…':cur.n;if(!seen)t=t_('Far side: {0}',t);const tw=cx.measureText(t).width+18,left=X+tw+16>W;
    cx.textAlign='left';let lx=left?X-14-tw:X+14,ly=Y;if(lx<4){lx=Math.max(4,Math.min(W-tw-4,X-tw/2));ly=Y>H-60?Y-28:Y+28}      // no room beside it: below
    cx.fillStyle='#082444';cx.beginPath();cx.roundRect?cx.roundRect(lx,ly-14,tw,28,6):cx.rect(lx,ly-14,tw,28);cx.fill();cx.fillStyle='#fff';cx.fillText(t,lx+9,ly+1)}}
}
/* The globe itself. Coarse outlines when it is small, or while it moves on a slow device; fine ones otherwise. */
const LIT='#2c8f6c';
let balls={},slow=0,lastMove=0;
function loadBall(){
  const make=w=>{const o=w.objects.countries,rings=[],lines=[];
    for(const f of topojson.feature(w,o).features){const g=f.geometry;if(g)for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates)for(const q of poly)rings.push({...C.pack(q),id:f.id})}
    for(const l of topojson.mesh(w,o).coordinates)for(let i=0;i<l.length-1;i+=120)lines.push(C.pack(l.slice(i,i+121)));return{rings,lines}};
  for(const[k,p]of[['low','data/countries-110m.json'],['high','data/countries-50m.json']])if(!balls[k]){balls[k]='…';getJson(p).then(w=>{balls[k]=make(w);draw()},()=>{balls[k]=null})}
}
const grid=[];for(let a=-180;a<180;a+=30){const l=[];for(let b=-80;b<=80;b+=4)l.push([a,b]);grid.push(C.pack(l))}for(let b=-60;b<=60;b+=30){const l=[];for(let a=-180;a<=180;a+=4)l.push([a,b]);grid.push(C.pack(l))}
function paintBall(lit){
  const t0=performance.now(),r=br(),X=bx(),Y=by(),reach=r>Math.hypot(W,H)/2?Math.asin(Math.hypot(W,H)/2/r)+.02+(Y===H/2?0:.6):Math.PI/2+.01;
  const use=k=>balls[k]?.rings&&balls[k],B=(r<330||slow>22&&t0-lastMove<160?use('low'):null)||use('high')||use('low');
  const disc=q=>{cx.beginPath();cx.arc(X,Y,q,0,7)};
  if(r<Math.max(W,H)){const h=cx.createRadialGradient(X,Y,r*.98,X,Y,r*1.13);h.addColorStop(0,'rgba(125,211,252,.42)');h.addColorStop(1,'rgba(125,211,252,0)');cx.fillStyle=h;disc(r*1.13);cx.fill()}
  const sea=cx.createRadialGradient(X-r*.35,Y-r*.4,r*.1,X,Y,r);sea.addColorStop(0,'#0f4270');sea.addColorStop(1,'#07284a');cx.fillStyle=sea;disc(r);cx.fill();
  cx.strokeStyle='rgba(125,211,252,.13)';cx.lineWidth=1;cx.beginPath();for(const l of grid)C.lineTo(cx,l.p,trn,X,Y,r);cx.stroke();
  if(B){
    const seen=B.rings.filter(q=>C.inSight(q,trn,reach)),fill=(L,c)=>{cx.beginPath();for(const q of L)C.ringTo(cx,q.p,trn,X,Y,r);cx.fillStyle=c;cx.fill('evenodd')};
    fill(seen,'#2a6b9c');if(lit)fill(seen.filter(q=>q.id===lit),LIT);
    cx.strokeStyle='#0a2f52';cx.lineWidth=.8;cx.beginPath();for(const l of B.lines)if(C.inSight(l,trn,reach))C.lineTo(cx,l.p,trn,X,Y,r);cx.stroke()}
  if(r<Math.max(W,H)*2){const s=cx.createRadialGradient(X-r*.3,Y-r*.32,r*.1,X,Y,r*1.03);s.addColorStop(.35,'rgba(3,16,30,0)');s.addColorStop(.8,'rgba(3,16,30,.16)');s.addColorStop(1,'rgba(3,16,30,.62)');cx.fillStyle=s;disc(r);cx.fill()}
  if(B&&B===balls.high)slow=slow*.7+(performance.now()-t0)*.3;
}
function v3d(){put('v3d',[ball?'Flat':'3D']);put('v3d',[ball?'Show the flat map':'Show the globe in 3D'],'aria-label');put('v3d',[ball?'Flat map':'Globe in 3D'],'title');document.body.classList.toggle('ball',ball)}
$('v3d').onclick=()=>setBall(!ball);
/* brings the chosen station to the middle; without coordinates, its country */
function centre(s,k){place(s);if(s.x!=null){fly(s.x,s.y,k);return}const l=labels.find(l=>l.id!=null&&l.id===isoNum[s.c]);if(l)fly(l.x,l.y,Math.min(k,Math.max(kmin*2,W*.5/l.w)))}
$('locate').onclick=()=>{if(cur)centre(cur,Math.max(view.k,ball?fit()/FLAT:kmin*5))};

let lastTowns=0;
const cityXY=c=>{if(ball)return T(c._o||(c._o={lo:c[2],la:c[1]}))&&TZ>.12?[TX,TY]:[-1,-1];const p=c._p||(c._p=proj(c[2],c[1]));return[sx(p[0]),sy(p[1])]};
const cityFont=c=>(c[5]?'600 14px':'500 13px')+' Barlow,Arial,sans-serif';
const town=c=>X.city(lang,c[0],c[3]);
const findPlace=q=>{const k=X.cityKey(lang,q,C.fold,true);return k&&cities.find(c=>c[0]===k&&town(c)!==k)||C.findCity(cities,q)||((k=>k&&cities.find(c=>c[0]===k&&town(c)!==k))(X.cityKey(lang,q,C.fold)))||null};
const cityWidth=c=>c._wl===lang?c._w:(cx.font=cityFont(c),c._wl=lang,c._w=cx.measureText(town(c)).width);
let numIso=null;const land_=l=>{if(lang==='en')return l.t;if(!numIso){numIso={};for(const c in isoNum)numIso[isoNum[c]]=c}return numIso[l.id]?cname(numIso[l.id]):l.t};
let viewT=0;
function changed(){lastMove=performance.now();clamp();draw();clearTimeout(viewT);viewT=setTimeout(()=>{draw();if(tab==='map'&&!near){reset();compute()}},180)}
const ro=new ResizeObserver(()=>{const b=$('mapbox').getBoundingClientRect(),first=W===1,cxm=(W/2-view.x)/view.k,cym=(H/2-view.y)/view.k;
  W=b.width;H=b.height;D=Math.min(devicePixelRatio||1,2.5);cv.width=W*D;cv.height=H*D;
  if(first||!moved)home();else if(!ball){view.x=W/2-cxm*view.k;view.y=H/2-cym*view.k}clamp();draw()});
ro.observe($('mapbox'));
document.fonts?.ready.then(draw);
function reveal(s){place(s);if(ball||s.x==null){centre(s,Math.max(view.k,fit()/FLAT));return}
  if(s.x!=null&&(!inView(s)||view.k<kmin*3))fly(s.x,s.y,Math.max(view.k,kmin*5))}

/* ---------- map input ---------- */
function hits(x,y,r){const o=[];const pool=tab==='map'?dots.concat(saved.favs):dots;const seen=new Set;
  for(const s of pool){if(s.x==null||seen.has(s.id))continue;if(!T(s))continue;const d=Math.hypot(TX-x,TY-y);if(d<=r){seen.add(s.id);o.push([d,all.get(s.id)||s])}}
  return o.sort((a,b)=>a[0]-b[0]).map(a=>a[1])}
function pan(x,y){if(ball)face(eye[0]-x/br()/RAD/Math.max(.35,Math.cos(eye[1]*RAD)),eye[1]+y/br()/RAD);else{view.x+=x;view.y+=y}}
const pts=new Map();let start=null,pinch=0,tipT=0;
const at=e=>{const b=cv.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]};
cv.onpointerdown=e=>{cancelAnimationFrame(anim);try{cv.setPointerCapture(e.pointerId)}catch{}pts.set(e.pointerId,at(e));start=pts.size===1?[...at(e),false]:null;pinch=0};
cv.onpointermove=e=>{
  const p=at(e),o=pts.get(e.pointerId);
  if(!o){if(e.pointerType==='mouse'&&!tipT)tipT=requestAnimationFrame(()=>{tipT=0;if(pts.size)return;hover(p)});return}
  if(pts.size===1){if(start&&!start[2]&&Math.hypot(p[0]-start[0],p[1]-start[1])<5)return;if(start)start[2]=true;$('tip').hidden=true;cv.classList.add('drag');moved=true;near=null;pan(p[0]-o[0],p[1]-o[1]);pts.set(e.pointerId,p);changed();return}
  pts.set(e.pointerId,p);const[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(pinch){moved=true;near=null;zoomAt(d/pinch,(a[0]+b[0])/2,(a[1]+b[1])/2)}pinch=d;
};
const up=e=>{const tap=start&&!start[2]&&pts.size===1&&e.type==='pointerup';pts.delete(e.pointerId);cv.classList.remove('drag');pinch=0;if(tap)pick(...at(e),e.pointerType==='mouse'?9:18);if(!pts.size)start=null};
cv.onpointerup=cv.onpointercancel=up;
cv.onpointerleave=()=>{$('tip').hidden=true};
cv.addEventListener('wheel',e=>{e.preventDefault();cancelAnimationFrame(anim);moved=true;near=null;$('tip').hidden=true;zoomAt(Math.exp(-Math.max(-120,Math.min(120,e.deltaMode?e.deltaY*30:e.deltaY))*.0035),...at(e))},{passive:false});
function hover([x,y]){const h=hits(x,y,9),t=$('tip');cv.classList.toggle('hit',!!h.length);t.hidden=!h.length;if(!h.length)return;
  t.textContent=h.length===1?h[0].n+', '+where(h[0])+(kinds(h[0]).length?' ('+kinds(h[0]).map(k=>t_(C.PROBLEMS[k].name).toLowerCase()).join(', ')+')':''):t_('{0} stations here. Click to list them.',fmt(h.length));
  const w=t.offsetWidth;t.style.left=Math.min(x+14,W-w-8)+'px';t.style.top=(y>H-60?y-44:y+14)+'px'}
function pick(x,y,r){
  const h=hits(x,y,r);if(!h.length){if(near){near=null;compute()}return}
  if(h.length===1){play(h[0]);near=null;compute();return}
  if(tab!=='map')setTab('map');
  near={x:h[0].x,y:h[0].y,lo:h[0].lo,la:h[0].la,list:h};reset();compute();
  if(ball){if(phone.matches)fly(near.x,near.y,view.k)}
  else if(phone.matches&&sy(near.y)>H*.36){moved=true;view.y-=sy(near.y)-H*.22;clamp();draw()}      // keep the spot above the sheet
}
function step(f){moved=true;near=null;cancelAnimationFrame(anim);zoomAt(f,W/2,H/2)}
$('zin').onclick=()=>step(1.7);$('zout').onclick=()=>step(1/1.7);
$('zhome').onclick=()=>{cancelAnimationFrame(anim);moved=false;near=null;home(true);changed()};
cv.onkeydown=e=>{const m={ArrowLeft:[70,0],ArrowRight:[-70,0],ArrowUp:[0,70],ArrowDown:[0,-70]}[e.key];
  if(m){e.preventDefault();moved=true;near=null;pan(m[0],m[1]);changed()}else if(e.key==='+'||e.key==='=')step(1.5);else if(e.key==='-')step(1/1.5)};

/* ---------- player ---------- */
/* Two players. A station's sound can only be drawn if its server lets this page read it (CORS), and asking for that makes other
   servers refuse to play at all. So each address is tried as readable first, then plainly. Chrome copies the sound of the one
   player (captureStream); Firefox has to route it through the analyser, so there readable stations get a player of their own;
   Safari offers no dependable way. tests/cors_survey.py: 179 of 195 popular stations were readable on 31 December 2026. */
const TAP=IOS?'':HTMLMediaElement.prototype.captureStream?'copy':HTMLMediaElement.prototype.mozCaptureStream?'route':'';
const plain=IOS?.player||$('audio'),routed=TAP==='route'?new Audio():plain,players=new Set([plain,routed]);
let au=plain,now={u:'',tap:0};const unreadable=new Set;
let castTo='',ac=null,cur=null,state='idle',tries=[],turn=0,hls=null,wd=0,queue=[];
function say(st,msg){state=st;const on=st==='live'||st==='wait';$('play').innerHTML=on?ICON.stop:ICON.play;put('play',[on?'Stop':'Play'],'aria-label');
  put('nsub',msg);$('beacon').dataset.s=st;$('nsub').className=st==='bad'?'bad':st==='live'?'live':'';
  try{NATIVE?.state(st,cur?.n||'',st==='wait'?words(msg):castTo?t_('On {0}',castTo):cur?where(cur):'')}catch{}}
function silence(){clearTimeout(wd);unwave();if(hls){hls.destroy();hls=null}for(const a of players){a.pause();a.removeAttribute('src');a.load()}if(ac&&TAP==='copy')ac.suspend()}
const isHls=u=>cur.hls||/\.m3u8(\?|$)/i.test(u);
const hlsjs=!!window.Hls?.isSupported(),ownHls=!!plain.canPlayType('application/vnd.apple.mpegurl');
const plan=urls=>urls.flatMap(u=>!TAP||unreadable.has(u)?[{u,tap:0}]:isHls(u)?(hlsjs?[{u,tap:1}]:[]).concat(ownHls||!hlsjs?[{u,tap:0}]:[]):[{u,tap:1},{u,tap:0}]);
function play(s,keep){
  if(!keep)queue=shown.includes(s)?[...shown]:queue;
  cur=s;turn++;silence();
  tries=plan([...new Set([s.u,s.u2].filter(Boolean))]);wake();
  $('nname').textContent=s.n;$('nheart').disabled=$('locate').disabled=false;const h=web(s.h);$('site').hidden=!h;if(h){$('site').href=h;$('site').textContent='↗ '+new URL(h).host;put('site',['Station website: {0}',h],'title')}
  saved.recent=[strip(s),...saved.recent.filter(r=>r.id!==s.id)].slice(0,30);persist();
  heart();$('flag').disabled=false;closeReport();
  if(castTo){castPlay();if(tab==='recent')compute();else{draw();mark()}return}
  const t=turn;if(TAP==='route'&&ac&&ac.state!=='running')Promise.race([ac.resume(),new Promise(k=>setTimeout(k,600))]).catch(()=>{}).then(()=>attempt(t));else attempt(t);
  fetch('https://'+servers[0]+'/json/url/'+encodeURIComponent(s.id)).catch(()=>{});   // counts the listen, as the directory asks
  if(!IOS&&'mediaSession'in navigator&&window.MediaMetadata)navigator.mediaSession.metadata=new MediaMetadata({title:s.n,artist:where(s),album:'World radio map'});
  if(tab==='recent')compute();else{draw();mark()}
}
function mark(){document.querySelectorAll('#list li').forEach(l=>l.classList.toggle('on',!!l.dataset.id&&l.dataset.id===cur?.id))}
function attempt(t){
  if(t!==turn)return;const next=tries.shift();
  if(!next){silence();
    if(navigator.onLine===false){say('bad',['You are offline, so nothing was recorded against this station.']);return}
    const k=C.failure([cur.u,cur.u2].filter(Boolean),location.protocol==='https:'&&!NATIVE);
    C.unmark(saved.issues,cur.id,['silent','blocked']);C.mark(saved.issues,strip(cur),k,'app',Date.now());persist();
    say('bad',[k==='blocked'?'This station streams without encryption, which your browser blocks. Marked on the map; the phone apps can usually play it.':'No answer from this station. Marked on the map. Try the next one.']);compute();return}
  say('wait',['Tuning in…']);clearTimeout(wd);unwave();if(hls){hls.destroy();hls=null}
  now=next;const{u,tap}=now,h=isHls(u)&&hlsjs&&(!!tap||!ownHls);
  if(TAP==='route'&&tap&&ac?.state!=='running'){               // the routed player would be silent
    if(h){tries.unshift({u,tap:0})}attempt(t);return}
  const el=TAP==='route'&&tap?routed:plain;
  if(el!==au){au.pause();au.removeAttribute('src');au.load();au=el}
  let failed=false;const fail=slow=>{if(failed||t!==turn)return;failed=true;if(NATIVE)console.info('stream failed, readable '+tap+': '+(slow===true?'too slow':el.error?.message||el.error?.code||'?'));if(slow===true)tries=tries.filter(x=>x.u!==u);attempt(t)};
  wd=setTimeout(()=>fail(true),15000);
  au.onerror=()=>{if(el===au&&el.getAttribute('src')&&!hls)fail()};
  const go=()=>el.play().catch(e=>{if(t!==turn||failed)return;if(e.name==='NotAllowedError'){clearTimeout(wd);silence();say('idle',['Your browser held the sound. Press play.'])}else if(e.name==='NotSupportedError')fail()});
  if(h){el.removeAttribute('crossorigin');
    hls=new Hls({xhrSetup:(x,u)=>{if(!web(u))throw Error('not a public address')}});hls.on(Hls.Events.ERROR,(_,d)=>{if(d.fatal)fail()});hls.loadSource(u);hls.attachMedia(el);go();
  }else{if(tap)el.crossOrigin='anonymous';else el.removeAttribute('crossorigin');
    el.src=u;go()}
}
for(const p of players){
p.onplaying=()=>{if(p!==au||!cur)return;clearTimeout(wd);if(!now.tap&&TAP)unreadable.add(now.u);if(cur&&C.unmark(saved.issues,cur.id,['silent','blocked'])){persist();compute()}const from=['On air from {0}',()=>spot(cur)];say('live',NATIVE&&/^http:/i.test(now.u)?['{0}, not encrypted',from]:from);wave()};
p.onwaiting=()=>{if(p!==au||state!=='live')return;say('wait',['Reconnecting…']);const t=turn;clearTimeout(wd);wd=setTimeout(()=>{if(t===turn&&state==='wait'){tries=plan([now.u||cur.u]);attempt(t)}},12000)};
p.onended=()=>{if(p===au&&state==='live'){tries=plan([now.u||cur.u]);attempt(turn)}};
}

/* ---------- the sound: spectrum analyser or oscilloscope ---------- */
const wv=$('wave'),wx=wv.getContext('2d'),calm=matchMedia('(prefers-reduced-motion:reduce)');
let an=null,srcNode=null,routeNode=null,buf=null,fft=null,wraf=0,loud=.05,refDb=-60,caps=[],heard=false,wlast=0;
function wake(){                                               // from a press: browsers start sound processing only then
  if(!TAP)return;
  try{if(!ac){ac=new AudioContext();an=ac.createAnalyser();an.fftSize=4096;an.smoothingTimeConstant=.72;an.minDecibels=-110;buf=new Float32Array(an.fftSize);fft=new Float32Array(an.frequencyBinCount);
      if(TAP==='route'){routeNode=ac.createMediaElementSource(routed);routeNode.connect(an);routeNode.connect(ac.destination)}}
    ac.resume().catch(()=>{})}catch{ac=null}
}
function unwave(){cancelAnimationFrame(wraf);wraf=0;heard=false;if(srcNode){srcNode.disconnect();srcNode=null}put('wmsg','');flat()}
function wsize(){const b=wv.getBoundingClientRect(),w=Math.round(b.width*D),h=Math.round(b.height*D);if(wv.width!==w||wv.height!==h){wv.width=w;wv.height=h}return[w,h]}
const scope=()=>saved.view==='scope',scopeName=()=>scope()?'Oscilloscope of the station playing':'Spectrum analyser of the station playing';
function flat(){caps=[];const[w,h]=wsize(),y=scope()?h/2:h-D;wx.clearRect(0,0,w,h);wx.strokeStyle='#2a5580';wx.lineWidth=1.5*D;wx.beginPath();wx.moveTo(0,y);wx.lineTo(w,y);wx.stroke()}
function wave(){
  if(wraf)return;
  let ok=!!(TAP&&ac&&now.tap);if(ok&&!document.hidden)ac.resume();
  if(ok&&TAP==='copy')try{const st=au.captureStream();if(srcNode)srcNode.disconnect();srcNode=null;
      const tie=()=>{if(!srcNode&&st.getAudioTracks().length){srcNode=ac.createMediaStreamSource(st);srcNode.connect(an)}};tie();if(!srcNode)st.onaddtrack=tie}catch{ok=false}
  put(wv,[ok?scopeName():'No sound display'],'aria-label');
  if(!ok){flat();put('wmsg',[TAP?'This station does not share its sound':IOS?'No sound display on iPhone':'This browser cannot show the sound']);return}
  loud=.05;refDb=-60;caps=[];wraf=requestAnimationFrame(wdraw);
}
function wdraw(t){
  wraf=requestAnimationFrame(wdraw);
  if(t-wlast<(calm.matches?500:30))return;wlast=t;
  an.getFloatTimeDomainData(buf);const[w,h]=wsize(),top=C.peak(buf);
  if(top>.002&&!heard){heard=true;if(NATIVE)console.info('wave: signal '+(hls?'hls':'direct'))}
  wx.clearRect(0,0,w,h);
  if(scope()){
    loud=Math.max(top,loud*.985,.02);                          // quiet stations fill the strip too
    const n=Math.max(2,Math.round(w/(2*D))),y=C.trace(buf,n,.92/loud);
    wx.strokeStyle='#7dd3fc';wx.lineWidth=1.8*D;wx.lineJoin='round';wx.beginPath();
    for(let i=0;i<n;i++){const X=i*w/(n-1),Y=h/2-y[i]*h/2;i?wx.lineTo(X,Y):wx.moveTo(X,Y)}wx.stroke();return}
  an.getFloatFrequencyData(fft);
  const n=Math.max(16,Math.round(w/(7*D))),v=C.bands(fft,ac.sampleRate,n),slot=w/n,bw=Math.max(1,slot-2*D);
  refDb=Math.max(...v,refDb-.12,-75);                          // the top of the scale follows the station's own loudness
  wx.fillStyle='#7dd3fc';
  const lev=v.map(x=>Math.max(0,1+(x-refDb)/50));               // 50 dB from bottom to top
  lev.forEach((l,i)=>{const H=Math.max(D,l*(h-4*D));wx.fillRect(i*slot+D,h-H,bw,H)});
  if(caps.length!==n)caps=lev.slice();
  wx.fillStyle='#ffcf4a';                                      // the highest recent level, sinking slowly
  caps.forEach((c,i)=>{caps[i]=Math.max(lev[i],c-.011);if(caps[i]>.03)wx.fillRect(i*slot+D,h-caps[i]*(h-4*D)-3*D,bw,2*D)});
}
function wname(){put('wmode',[scope()?'Scope':'Spectrum']);put('wmode',[scope()?'Oscilloscope. Press to switch.':'Spectrum analyser. Press to switch.'],'aria-label');
  put(wv,[scope()?'Oscilloscope: the shape of the sound, about 45 thousandths of a second at a time':'Spectrum analyser: how loud each pitch is, from 50 Hz on the left to 16,000 Hz on the right'],'title')}
$('wmode').onclick=()=>{saved.view=scope()?'spectrum':'scope';persist();wname();if(wraf){caps=[];put(wv,[scopeName()],'aria-label')}else flat()};
wname();
document.addEventListener('visibilitychange',()=>{if(ac&&TAP==='copy')document.hidden?ac.suspend():state==='live'&&ac.resume()});   // saves battery; the radio itself plays on
new ResizeObserver(()=>{if(!wraf)flat()}).observe(wv);
function stop(msg){turn++;silence();if(castTo){clearTimeout(cwd);curl='';CAST?.stop()}say('idle',msg||['Stopped'])}
const toggle=()=>{if(state==='live'||state==='wait')stop();else if(cur)play(cur,true);else if(shown.length)play(shown[0])};
function hop(d){const q=queue.length?queue:shown;if(!q.length)return;const i=q.findIndex(s=>s.id===cur?.id);const s=q[i<0?0:(i+d+q.length)%q.length];play(s,true);reveal(s)}
function random(){const ok=dots.filter(s=>!saved.issues[s.id]?.k.silent&&!saved.issues[s.id]?.k.blocked),p=ok.length?ok:shown;if(!p.length)return;const s=p[Math.random()*p.length|0];play(s);reveal(s)}
$('play').onclick=toggle;$('next').onclick=()=>hop(1);$('prev').onclick=()=>hop(-1);$('rand').onclick=random;
$('vol').value=saved.vol;for(const p of players)p.volume=saved.vol/100;$('vol').oninput=e=>{if(castTo){CAST?.volume(e.target.value/100);return}saved.vol=+e.target.value;for(const p of players)p.volume=saved.vol/100;persist()};
if('mediaSession'in navigator)for(const[a,f]of[['play',toggle],['pause',()=>stop()],['stop',()=>stop()],['nexttrack',()=>hop(1)],['previoustrack',()=>hop(-1)]])try{navigator.mediaSession.setActionHandler(a,f)}catch{}
function asleep(){if(state==='live'||state==='wait')stop(['Stopped by the sleep timer']);$('sleep').value='0'}
let slT=0;$('sleep').onchange=e=>{clearTimeout(slT);const m=+e.target.value;IOS?.sleep(m);if(m){if(!IOS)slT=setTimeout(asleep,m*6e4);toast(['Radio stops in {0} minutes',m])}else toast(['Sleep timer off'])};
document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|SELECT|BUTTON|^A$/.test(e.target.tagName)&&e.key!=='Escape')return;
  if(e.key===' '){e.preventDefault();toggle()}else if(e.key==='/'){e.preventDefault();$('q').focus()}else if(e.key==='f'&&cur)toggleFav(cur)});

/* ---------- favourites ---------- */
function heart(){const b=$('nheart'),f=!!cur&&isFav(cur.id);b.innerHTML=ICON.heart;b.setAttribute('aria-pressed',f);put(b,[f?'Remove from favourites':'Add to favourites'],'aria-label')}
function toggleFav(s){
  const i=saved.favs.findIndex(f=>f.id===s.id);
  if(i<0){saved.favs.unshift(strip(s));toast(['Added {0}',s.n],()=>choose(s),'Choose folder')}
  else{const[o]=saved.favs.splice(i,1),was=folderOf(o.id)?.n;C.file(saved.folders,'',[o.id]);toast(['Removed {0}',s.n],()=>{if(!isFav(o.id)){saved.favs.splice(i,0,o);if(was)C.file(saved.folders,was,[o.id])}persist();heart();compute()})}
  persist();heart();compute();
}
$('nheart').onclick=()=>cur&&toggleFav(cur);

/* ---------- folders of favourites ---------- */
let folder=null;                                               // the one being looked at: null is all of them, '' those in no folder, else its name
function folderOf(id,name){return saved.folders.find(f=>name?f.n===name:f.s.includes(id))}
function inFolder(){
  if(folder&&!folderOf(null,folder)||folder===''&&!saved.folders.length)folder=null;
  if(folder===null)return saved.favs;
  const ids=new Set(folder?folderOf(null,folder).s:saved.folders.flatMap(f=>f.s));return saved.favs.filter(s=>ids.has(s.id)===!!folder)}
function show(name){folder=name;reset();compute();$('fchips').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})}
function drawFolders(){
  const had=$('fchips').contains(document.activeElement),filed=saved.folders.reduce((n,f)=>n+f.s.length,0),rest=saved.favs.length-filed;
  const chip=(name,text,n)=>{const b=document.createElement('button'),i=document.createElement('i');i.textContent=fmt(n);b.append(text,' ',i);b.setAttribute('aria-pressed',folder===name);b.onclick=()=>show(name);return b};
  $('fchips').replaceChildren(...saved.folders.length?[chip(null,t_('All'),saved.favs.length),...saved.folders.map(f=>chip(f.n,f.n,f.s.length)),...rest||folder===''?[chip('',t_('No folder'),rest)]:[]]:[]);
  if(had)$('fchips').querySelector('[aria-pressed=true]')?.focus();
  $('fopen').hidden=!folder;$('folders').classList.toggle('some',!!saved.folders.length)}
/* one window to make a folder, rename it, tick what belongs in it, and delete it */
let editing=null,bring='';
function edit(f,id=''){
  editing=f;bring=id;put('fh',[f?'Edit folder':'New folder']);$('fname').value=f?f.n:'';put('ferr','');$('fdel').hidden=!f;$('fset').hidden=!saved.favs.length;
  $('fall').replaceChildren(...saved.favs.map(s=>{const l=document.createElement('label'),c=document.createElement('input'),x=document.createElement('span'),at=folderOf(s.id);
    c.type='checkbox';c.value=s.id;c.checked=f?at===f:s.id===id;x.textContent=s.n;l.append(c,x);if(at&&at!==f){const e=document.createElement('small');e.textContent=at.n;x.append(e)}return l}));
  $('fdlg').showModal();$('fdlg').scrollTop=$('fall').scrollTop=0;if(!f)$('fname').focus();if(id)$('fall').querySelector(':checked')?.scrollIntoView({block:'nearest'})}
$('fdlg').querySelector('form').onsubmit=e=>{e.preventDefault();
  const n=C.folderName($('fname').value),twin=saved.folders.find(f=>f!==editing&&C.sameName(f.n,n));
  const wrong=!n?'Give the folder a name.':twin?'There is already a folder with that name.':!editing&&saved.folders.length>=C.FOLDERS?'There is no room for more folders. Delete one first.':'';
  if(wrong){put('ferr',[wrong]);$('fname').focus();return}
  const ids=[...$('fall').querySelectorAll(':checked')].map(c=>c.value).filter(isFav),f=editing||{n,s:[]};
  if(!editing)saved.folders.push(f);f.n=n;f.s=[];C.file(saved.folders,n,ids);
  $('fdlg').close();persist();if(!bring||tab!=='fav')folder=n;if(tab==='fav')show(folder);if(bring)toast(['Moved to {0}',n])};
$('fdel').onclick=()=>{const f=editing,i=saved.folders.indexOf(f);$('fdlg').close();if(i<0)return;saved.folders.splice(i,1);persist();show(null);
  toast(['Folder {0} deleted. Its stations are still favourites.',f.n],()=>{                    // put back, with the stations that have not gone elsewhere since
    if(!saved.folders.some(o=>C.sameName(o.n,f.n))){f.s=f.s.filter(id=>isFav(id)&&!folderOf(id));saved.folders.splice(i,0,f);persist();compute()}})};
$('fnew').onclick=()=>edit(null);$('fopen').onclick=()=>{const f=folderOf(null,folder);if(f)edit(f)};
let picked=null;
function choose(s){
  if(!isFav(s.id))return;if(!saved.folders.length){edit(null,s.id);return}
  picked=s;$('fpn').textContent=s.n;const at=folderOf(s.id);
  $('fpl').replaceChildren(...[null,...saved.folders].map(f=>{const b=document.createElement('button');b.innerHTML=f?ICON.folder:'';b.append(f?f.n:t_('No folder'));b.setAttribute('aria-pressed',at===(f||undefined));
    b.onclick=()=>{$('fpick').close();if(!isFav(s.id))return;C.file(saved.folders,f?.n,[s.id]);persist();compute();toast(f?['Moved to {0}',f.n]:['Now in no folder'])};return b}));
  $('fpick').showModal()}
$('fpnew').onclick=()=>{$('fpick').close();edit(null,picked.id)};

const backup=()=>JSON.stringify({app:APP_TAG,version:VERSION,favourites:saved.favs.map(strip),folders:saved.folders,problems:saved.issues},null,1);
$('exp').onclick=()=>{if(!saved.favs.length&&!saved.folders.length&&!Object.keys(saved.issues).length){toast(['There is nothing to save yet']);return}
  if(NATIVE){NATIVE.save('world-radio-backup.json',backup());return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([backup()],{type:'application/json'}));a.download='world-radio-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5e3)};
$('imp').onclick=()=>$('file').click();
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>5e6){toast(['That file is too large to be a backup from this app']);return}
  try{const d=JSON.parse(await f.text());if(d?.app!==APP_TAG||!Array.isArray(d.favourites))throw 0;let n=0;
    const list=C.stations(d.favourites,C.MOST);
    for(const s of list)if(!isFav(s.id)&&saved.favs.length<C.MOST){saved.favs.push(s);n++}
    C.joinFolders(saved.folders,d.folders,saved.favs);
    for(const[id,e]of Object.entries(C.issues(d.problems)))if(!saved.issues[id])saved.issues[id]=e;else for(const k in e.k)saved.issues[id].k[k]??=e.k[k];
    persist();compute();toast(n===1?['Backup loaded: 1 new favourite']:['Backup loaded: {0} new favourites',n])}catch{toast(['That file is not a backup from this app'])}};
let toT=0;function toast(m,undo,label){const t=$('toast');put(t.firstChild,m);const b=t.lastChild;b.hidden=!undo;put(b,[label||'Undo']);b.onclick=()=>{t.hidden=true;undo()};t.hidden=false;clearTimeout(toT);toT=setTimeout(()=>t.hidden=true,undo?7000:3000)}

/* ---------- reporting, the problem list and re-testing ---------- */
function closeReport(){$('report').hidden=true;$('flag').setAttribute('aria-expanded','false')}
$('flag').onclick=()=>{const o=$('report').hidden;if(!o){closeReport();return}
  $('rname').textContent=cur.n;const k=saved.issues[cur.id]?.k||{};
  document.querySelectorAll('#report [data-k]').forEach(b=>b.setAttribute('aria-pressed',!!k[b.dataset.k]));
  $('report').hidden=false;$('flag').setAttribute('aria-expanded','true')};
$('report').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.k;
  if(k){if(saved.issues[cur.id]?.k[k])C.unmark(saved.issues,cur.id,[k]);else C.mark(saved.issues,strip(cur),k,'you',Date.now());persist();compute();b.setAttribute('aria-pressed',!!saved.issues[cur.id]?.k[k])}else closeReport()};
addEventListener('keydown',e=>{if(e.key==='Escape')closeReport()});
function drawKinds(){const n={};for(const s of problems())for(const k of kinds(s))n[k]=(n[k]||0)+1;
  $('kinds').replaceChildren(...['',...SHAPE].filter(k=>!k||n[k]||k===probKind).map(k=>{const b=document.createElement('button');b.className=k?'k-'+k:'';b.textContent=k?t_(C.PROBLEMS[k].name)+' '+(n[k]||0):t_('All');b.title=k?t_(C.PROBLEMS[k].help):'';b.setAttribute('aria-pressed',k===probKind);b.onclick=()=>{probKind=k;reset();compute()};return b}))}
let testing=0;
const probe=s=>IOS?IOS.probe(s.u):new Promise(done=>{const a=new Audio();a.muted=true;a.preload='auto';const end=r=>{clearTimeout(t);a.oncanplay=a.onerror=null;a.removeAttribute('src');a.load();done(r)},t=setTimeout(()=>end(false),12000);a.oncanplay=()=>end(true);a.onerror=()=>end(false);a.src=s.u});
$('retest').onclick=async()=>{
  if(testing){testing=0;return}
  const L=Object.values(saved.issues).filter(e=>(e.k.silent||e.k.blocked)&&!e.s.hls&&!/\.m3u8/i.test(e.s.u)).map(e=>e.s);
  if(!L.length){toast(['No silent stations to test']);return}
  const run=testing=Date.now();let i=0,back=0;put('retest',['Stop testing']);
  const work=async()=>{while(i<L.length&&testing===run){const s=L[i++];put('headt',['Testing {0} of {1}…',i,L.length]);if(await probe(s)&&C.unmark(saved.issues,s.id,['silent','blocked'])){back++;persist()}}};
  await Promise.all([work(),work(),work()]);testing=0;put('retest',['Test again']);compute();toast(back===1?['1 station answers again']:['{0} stations answer again',back])};
$('forget').onclick=()=>{const old=saved.issues;if(!Object.keys(old).length){toast(['The record is already empty']);return}saved.issues={};persist();compute();toast(['Record cleared'],()=>{saved.issues=old;persist();compute()})};
if(saved.key===true&&innerWidth<760&&!saved.keyset)saved.key=false;
function key(){$('key').hidden=!saved.key;$('keyb').setAttribute('aria-expanded',!!saved.key)}
$('keyb').onclick=()=>{saved.key=!saved.key;saved.keyset=1;persist();key()};

/* ---------- speakers: Google Cast (single speakers and speaker groups) and Bluetooth ---------- */
/* Cast: the speaker is given the station's address and fetches it itself; this page only gives orders. Two ways to give them:
   Google's script in Chrome and Edge, and the Android app's own link (CastLink.java). Both report back through cast(). */
let CAST=null,cwd=0,curl='',ctries=[];
function cast(what,a){                                         // on|off|playing|buffering|failed|level, and a name, address or number
  if(what==='on'){const was=state;castTo=a||t_('the speaker');saved.cast=1;persist();outState();
    if(cur&&(was==='live'||was==='wait'))play(cur,true);else castNote()}
  else if(what==='off'){if(!castTo)return;castTo='';curl='';clearTimeout(cwd);saved.cast=0;persist();$('vol').value=saved.vol;outState();castNote();
    if(state==='live'||state==='wait'){turn++;say('idle',['No longer on the speaker. Press play to listen here.'])}}
  else if(!castTo)return;
  else if(what==='level')$('vol').value=Math.round(a*100);
  else if(what==='playing'){if(!cur)return;clearTimeout(cwd);say('live',['On {0}, from {1}',castTo,()=>where(cur)])}
  else if(what==='buffering'){if(state==='live')say('wait',['The speaker is buffering…'])}
  else if(what==='failed'&&curl&&(!a||a===curl)){curl='';castNext()}
}
function castPlay(){ctries=[...new Set([cur.u,cur.u2].filter(Boolean))];castNext()}
function castNext(){clearTimeout(cwd);castNote();
  if(!ctries.length){CAST?.stop();say('bad',['{0} could not play this station. Try another, or listen on this device.',castTo]);return}      // not a fault of the station, so not recorded
  curl=ctries.shift();say('wait',['Starting on {0}…',castTo]);const u=curl;cwd=setTimeout(()=>cast('failed',u),20000);
  CAST.load({url:u,type:C.mime(cur.k,u,cur.hls),title:cur.n,sub:where(cur)})}
function castNote(){put('wmsg',castTo?['Playing on {0}',castTo]:'')}
function outState(){$('outbtn').setAttribute('aria-pressed',!!castTo);put('outnow',castTo?['Playing on {0}',castTo]:[NATIVE||matchMedia('(pointer:coarse)').matches?'Playing on this phone, or the Bluetooth speaker it is connected to.':'Playing on this computer, or the Bluetooth speaker it is connected to.']);
  $('castgo').hidden=!!castTo;$('castend').hidden=!castTo}
const castHelp=x=>put('casthelp',x?[x]:'');
const CASTINFO='Choose a speaker or a speaker group on the same Wi-Fi as this device.';

/* Chrome and Edge: Google's script, fetched only when someone opens the speaker panel (or was casting before) */
let webCast=null;
function webCaster(){
  return webCast||=new Promise((ok,no)=>{
    if(!window.chrome||/iPhone|iPad/.test(navigator.userAgent))return no('Casting works in Chrome and Edge on a computer or an Android phone, and in the Android app. This browser cannot do it.');
    const t=setTimeout(()=>no('Google\'s casting service did not load. Check the connection, or whether something blocks it.'),15000);
    window.__onGCastApiAvailable=y=>{clearTimeout(t);if(!y)return no('This browser cannot cast. Try Chrome or Edge.');
      const F=cast_(),M=chrome.cast.media,x=F.CastContext.getInstance(),S=F.SessionState,E=F.RemotePlayerEventType;
      x.setOptions({receiverApplicationId:M.DEFAULT_MEDIA_RECEIVER_APP_ID,autoJoinPolicy:chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED});
      const p=new F.RemotePlayer(),pc=new F.RemotePlayerController(p),ses=()=>x.getCurrentSession();
      x.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED,e=>{
        if(e.sessionState===S.SESSION_STARTED||e.sessionState===S.SESSION_RESUMED){cast('on',ses().getCastDevice().friendlyName);cast('level',ses().getVolume())}
        else if(e.sessionState===S.SESSION_ENDED)cast('off')});
      pc.addEventListener(E.PLAYER_STATE_CHANGED,()=>{const s=p.playerState;if(s==='PLAYING')cast('playing');else if(s==='BUFFERING')cast('buffering');
        else if(s==='IDLE'&&ses()?.getMediaSession()?.idleReason==='ERROR')cast('failed')});
      CAST={choose:()=>x.requestSession(),end:()=>x.endCurrentSession(true),stop:()=>{if(p.isMediaLoaded)pc.stop()},volume:v=>ses()?.setVolume(v),
        load:m=>{const i=new M.MediaInfo(m.url,m.type);i.streamType=M.StreamType.LIVE;i.metadata=new M.MusicTrackMediaMetadata();i.metadata.title=m.title;i.metadata.artist=m.sub;
          ses()?.loadMedia(new M.LoadRequest(i)).then(()=>{},()=>cast('failed',m.url))}};
      ok(CAST)};
    const e=document.createElement('script');e.src='https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';e.onerror=()=>{clearTimeout(t);no('Google\'s casting service did not load. Check the connection, or whether something blocks it.')};document.head.append(e);
  });
}
const cast_=()=>window.cast.framework;
if(ANDROID)CAST={choose:()=>NATIVE.castChoose(),end:()=>NATIVE.castEnd(),stop:()=>NATIVE.castStop(),volume:v=>NATIVE.castVolume(v),load:m=>NATIVE.castLoad(m.url,m.type,m.title,m.sub)};
$('outbtn').onclick=()=>{outState();$('out').showModal();castHelp(CASTINFO);
  if(IOS)castHelp('');else if(!ANDROID){$('castgo').disabled=true;webCaster().then(()=>{$('castgo').disabled=false},m=>castHelp(m))}};
$('castgo').onclick=async()=>{try{await CAST.choose();if(!NATIVE&&castTo)$('out').close()}catch(e){if(e!=='cancel')castHelp('No speaker answered. Is it on, and on the same Wi-Fi as this device?')}};
$('castend').onclick=()=>CAST?.end();
$('btout').onclick=()=>NATIVE.output();$('btpair').onclick=()=>NATIVE.bluetooth();
$('btacts').hidden=!NATIVE;$('btweb').hidden=!!ANDROID;
if(IOS){document.querySelectorAll('.gcast').forEach(e=>e.hidden=true);put('bth',['AirPlay and Bluetooth']);put('btout',['Choose AirPlay or Bluetooth']);$('btpair').hidden=true;put('btweb',['Connect a new Bluetooth speaker in the iPhone\'s Settings first. After that it appears in this list.'])}
window.radioCastHelp=castHelp;                                 // the Android app explains itself here
outState();if(ANDROID)NATIVE.castReady();else if(!IOS&&saved.cast)webCaster().catch(()=>{});

/* ---------- telling others about the app ---------- */
const HOME='https://kathuman.github.io/claude-projects/world-radio-map/';
const about=()=>'about'+(lang==='en'?'':'.'+lang)+'.html';
const pitch=()=>t_('I am listening to radio stations from all over the world on this map. It is free and needs no account:\n{0}\n\nThere are Android and iPhone versions too:\n{1}',HOME,HOME+about()+'#phones');let pitched='';
const line=t=>encodeURIComponent(t.replace(/\r?\n/g,'\r\n'));
function links(){const t=$('smsg').value;$('smail').href='mailto:?subject='+line('World Radio Map')+'&body='+line(t);$('ssms').href='sms:?&body='+encodeURIComponent(t)}
function offer(){if($('smsg').value===pitched)$('smsg').value=pitched=pitch();links()}      // a message someone has changed is left alone
offer();$('smsg').oninput=links;
$('sharebtn').onclick=()=>$('share').showModal();
$('sother').hidden=!(NATIVE||navigator.share);
$('sother').onclick=async()=>{if(NATIVE)NATIVE.share($('smsg').value);else try{await navigator.share({title:'World Radio Map',text:$('smsg').value})}catch{}};
$('scopy').onclick=async()=>{const m=$('smsg');try{await navigator.clipboard.writeText(m.value);put('snote',['Copied. Paste it where you like.'])}catch{m.focus();m.select();put('snote',[document.execCommand('copy')?'Copied. Paste it where you like.':'Select the text above and copy it.'])}};
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d&&d.id!=='fdlg'||e.target.closest('[data-close]'))d.close()});

/* ---------- phone apps: is there a newer version? ---------- */
$('update').hidden=!NATIVE;
$('update').onclick=()=>{$('updates').showModal();check()};
async function check(){
  const m=$('umsg'),g=$('uget'),n=$('unote');g.hidden=n.hidden=true;put(m,['Asking GitHub…']);
  try{
    const r=await fetch('https://api.github.com/repos/kathuman/claude-projects/releases?per_page=100',{cache:'no-store',headers:{Accept:'application/vnd.github+json'}});
    if(r.status===403||r.status===429){put(m,['GitHub is not taking more questions from this network for now. Try again in an hour.']);return}
    if(!r.ok)throw 0;
    const l=C.latest(await r.json(),VERSION,IOS?'ipa':'apk');
    if(!l)throw 0;
    if(!C.newer(l.version,VERSION)){put(m,['You have the newest version, {0}.',VERSION]);return}
    put(m,[l.date?'Version {0} is out ({2}). You have {1}.':'Version {0} is out. You have {1}.',l.version,VERSION,l.date]);g.href=IOS?HOME+about()+'#iphone':l.url;put(g,[IOS?'How to update':'Download']);g.hidden=false;n.hidden=IOS||!l.reinstall;
  }catch{put(m,['GitHub did not answer. Check your connection and try again.'])}
}
$('uagain').onclick=check;

/* ---------- choosing the language ---------- */
for(const l in X.LANGUAGES){const o=new Option(X.LANGUAGES[l],l);o.lang=l;$('langsel').append(o)}
function speak(){
  document.documentElement.lang=lang;NATIVE?.lang?.(lang);$('langsel').value=lang;$('langcode').textContent=lang.toUpperCase();
  for(const a of document.querySelectorAll('a[data-about]'))a.setAttribute('href',about()+a.dataset.about);
  for(const[e,o]of written)for(const k in o)put(e,o[k],k);
  offer()}
$('langsel').onchange=e=>{lang=saved.lang=e.target.value;persist();speak();
  try{NATIVE?.state(state,cur?.n||'',state==='wait'?$('nsub').textContent:castTo?t_('On {0}',castTo):cur?where(cur):'')}catch{}
  fill();compute()};
speak();

/* ---------- start ---------- */
if(NATIVE)document.body.classList.add('native');
window.radioApp={cast,toggle,stop,asleep,next:()=>hop(1),prev:()=>hop(-1)};     // called from the notification and the lock screen
async function getJson(p){const r=await fetch(p+'?v='+VERSION);if(!r.ok)throw Error(p);return r.json()}
async function boot(){
  const get=getJson;v3d();if(ball)loadBall();
  key();load();
  try{const[w,iso]=await Promise.all([get('data/countries-50m.json'),get('data/iso.json')]),f=topojson.feature(w,w.objects.countries).features;
    isoNum=iso;buildLand(f);draw();shapes=C.makeShapes(f,iso);checkPlaces()}catch{toast(['The map outlines did not load. Refresh the page to try again.'])}
  try{cities=await get('data/cities.json');draw()}catch{}
}
$('retry').onclick=load;
addEventListener('online',()=>{if(!all.size)load()});
$('play').innerHTML=ICON.play;heart();
if(saved.recent[0]){cur=saved.recent[0];$('nname').textContent=cur.n;put('nsub',['Last played. Press play.']);$('nheart').disabled=$('flag').disabled=$('locate').disabled=false;heart()}
openPlayer(!!saved.open);if(phone.matches)setPane(saved.pane||'globe');else setPane('map');boot();
IOS?.ready();
}
