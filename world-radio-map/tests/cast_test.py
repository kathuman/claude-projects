# Casting, against a stand-in for Google's script and for the Android side: python3 tests/cast_test.py
import functools,http.server,os,re,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
ST=[dict(stationuuid=k,name=k+' radio',url=u2,url_resolved=u,countrycode='DK',tags='jazz',codec=c,clickcount=9-i,geo_lat=55.7+i,geo_long=11) for i,(k,u,u2,c) in enumerate([('good','http://s.test/good','http://s.test/good','AAC+'),('second','http://s.test/refused','http://s.test/good2','MP3'),('refused','http://s.test/refused','http://s.test/refused','MP3')])]
SDK="""(()=>{const L={},P={},on=(o,t,f)=>(o[t]||=[]).push(f),go=(o,t,e)=>(o[t]||[]).forEach(f=>f(e));window.did=[];
let ses=null;const p={isMediaLoaded:false,playerState:null};const st=s=>{p.playerState=s;go(P,'pl')};
const S={getCastDevice:()=>({friendlyName:'Whole house'}),getVolume:()=>.3,setVolume:v=>did.push(['volume',v]),getMediaSession:()=>({idleReason:null}),
 loadMedia:r=>{did.push(['load',r.media.contentId,r.media.contentType,r.media.streamType,r.media.metadata.title]);return new Promise((ok,no)=>setTimeout(()=>{if(/refused/.test(r.media.contentId))no('error');else{p.isMediaLoaded=true;ok();st('BUFFERING');st('PLAYING')}},150))}};
const ctx={setOptions:o=>did.push(['options',o.receiverApplicationId]),addEventListener:(t,f)=>on(L,t,f),getCurrentSession:()=>ses,requestSession:()=>{if(window.deny)return Promise.reject('timeout');ses=S;go(L,'ses',{sessionState:'started'});return Promise.resolve()},endCurrentSession:()=>{ses=null;go(L,'ses',{sessionState:'ended'})}};
window.chrome=window.chrome||{};chrome.cast={AutoJoinPolicy:{ORIGIN_SCOPED:'o'},media:{DEFAULT_MEDIA_RECEIVER_APP_ID:'CC1AD845',StreamType:{LIVE:'LIVE'},MediaInfo:function(u,t){this.contentId=u;this.contentType=t},MusicTrackMediaMetadata:function(){},LoadRequest:function(m){this.media=m}}};
window.cast={framework:{CastContext:{getInstance:()=>ctx},SessionState:{SESSION_STARTED:'started',SESSION_RESUMED:'resumed',SESSION_ENDED:'ended'},CastContextEventType:{SESSION_STATE_CHANGED:'ses'},RemotePlayerEventType:{PLAYER_STATE_CHANGED:'pl'},RemotePlayer:function(){return p},RemotePlayerController:function(){this.addEventListener=(t,f)=>on(P,t,f);this.stop=()=>{did.push(['stop']);p.isMediaLoaded=false}}}};
window.__onGCastApiAvailable(true)})()"""
asked=[]
def route(r):
  u=r.request.url;h={'access-control-allow-origin':'*'}
  if u.startswith('http://localhost'):return r.continue_()
  if 'radio-browser' in u:return r.fulfill(json=ST if 'has_geo_info' in u else {},headers=h)
  if 'cast_sender' in u:
    asked.append(u);return r.fulfill(body=SDK,content_type='text/javascript')
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
  def page(native=False,w=1200):
    c=b.new_context(bypass_csp=True,viewport=dict(width=w,height=800));c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    c.add_init_script("window.nat=[];window.RadioAndroid={postMessage:t=>{nat.push(JSON.parse(t))}}" if native else "window.chrome=window.chrome||{}")
    g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");return g
  T=lambda i:g.inner_text(i)
  st=lambda i:g.locator('#list .st').nth(i).click()
  shot=lambda n:os.environ.get('SHOTS') and g.screenshot(path=os.environ['SHOTS']+'/'+n)
  g=page();ok('nothing is asked of Google before the panel is opened',not asked)
  g.click('#outbtn');g.wait_for_selector('#castgo:enabled');shot('out.png');ok('the panel: '+T('#outnow'),'computer' in T('#outnow') and not g.is_visible('#btacts'))
  g.evaluate('window.deny=1');g.click('#castgo');g.wait_for_timeout(100);ok('a speaker that does not answer: '+T('#casthelp'),'No speaker answered' in T('#casthelp'));g.evaluate('window.deny=0')
  g.click('#castgo');g.wait_for_timeout(200);ok('the panel closes once connected',not g.is_visible('#out'))
  st(0);g.wait_for_selector('#nsub.live');ok('plays there: '+T('#nsub')+' / '+T('#wmsg'),'Whole house' in T('#nsub') and 'Whole house' in T('#wmsg'))
  ok('the speaker is told what it needs',g.evaluate("JSON.stringify(did.find(d=>d[0]==='load'))")=='["load","http://s.test/good","audio/aac","LIVE","good radio"]')
  ok('nothing plays here meanwhile',g.evaluate("!document.getElementById('audio').getAttribute('src')"))
  ok('volume follows the speaker',g.input_value('#vol')=='30');g.evaluate("(()=>{const v=document.getElementById('vol');v.value=50;v.dispatchEvent(new Event('input'))})()");ok('and sets it',g.evaluate("did.at(-1).join()")=='volume,0.5')
  shot('casting.png')
  st(1);g.wait_for_selector('#nsub.live');ok('a refused address falls back to the next',g.evaluate("did.filter(d=>d[0]==='load').at(-1)[1]")=='http://s.test/good2')
  st(2);g.wait_for_selector('#nsub.bad');ok('refused: '+T('#nsub'),'could not play' in T('#nsub'));ok('and is not held against the station',g.evaluate("Object.keys(JSON.parse(localStorage.getItem('world-radio-map.v1')).issues).length")==0)
  st(0);g.wait_for_selector('#nsub.live');g.click('#play');ok('stop stops the speaker',g.evaluate("did.at(-1)[0]")=='stop' and 'Stopped' in T('#nsub'))
  st(0);g.wait_for_selector('#nsub.live');g.click('#outbtn');g.click('#castend');g.wait_for_timeout(100);ok('end: '+T('#nsub'),'No longer' in T('#nsub') and g.input_value('#vol')=='80' and not T('#wmsg'));ok('no script errors '+str(g.errs),not g.errs)
  g=page(True,360);N=lambda k:g.evaluate("k=>nat.filter(n=>n[0]===k)",k);ok('the page asks Android where things stand',len(N('castReady'))==1)
  g.click('#more');g.click('#dock [data-pane=map]');g.click('#outbtn');shot('out-native.png');ok('Android panel: '+T('#outnow'),'phone' in T('#outnow') and g.is_visible('#btout'));g.click('#btout');g.click('#btpair');g.click('#castgo');ok('its buttons',len(N('output'))==len(N('bluetooth'))==len(N('castChoose'))==1)
  g.evaluate("radioApp.cast('on','Kitchen')");g.click('#out [data-close]');st(0);ok('load goes to Android',N('castLoad')==[['castLoad','http://s.test/good','audio/aac','good radio','Denmark']]);g.evaluate("radioApp.cast('playing')");ok('live, and the notification says where',N('state')[-1]==['state','live','good radio','On Kitchen'])
  st(1);g.evaluate("radioApp.cast('failed','http://s.test/good')");n=len(N('castLoad'));g.evaluate("radioApp.cast('failed','http://s.test/refused');radioApp.cast('failed','http://s.test/refused')");ok('late and double failures count once',n==2 and len(N('castLoad'))==3)
  ok('the player buttons share one row',g.evaluate("Math.abs(document.getElementById('prev').getBoundingClientRect().top-document.getElementById('sleep').getBoundingClientRect().top)<20"))
  ok('no sideways scroll at 360 px',g.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('footer *')].every(e=>e.getBoundingClientRect().right<=innerWidth)"));shot('native360.png');ok('no script errors '+str(g.errs),not g.errs)
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
