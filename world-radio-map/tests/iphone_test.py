# The page inside the iPhone app, with a made-up phone behind the bridge: python3 tests/iphone_test.py [webkit|chromium]
import nopolicy,functools,http.server,json,os,re,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
  def do_GET(self):nopolicy.serve(self,HERE) or super().do_GET()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
ST=[dict(stationuuid=f's{i}',name=f'Radio number {i}',url=f'http://s.test/{i}',url_resolved=f'http://s.test/{i}',countrycode='DE',tags='jazz',bitrate=128,clickcount=999-i,geo_lat=48+i%7,geo_long=8+i%6) for i in range(30)]
def route(r):
  u=r.request.url
  if u.startswith('http://localhost'):return r.continue_()
  if 'radio-browser' in u:return r.fulfill(json=ST if 'search' in u else {},headers={'access-control-allow-origin':'*'})
  if 'api.github' in u:return r.fulfill(json=[dict(tag_name='world-radio-map-v9.0.0',body='',assets=[dict(name='world-radio-map.'+k,browser_download_url='https://github.com/kathuman/x/'+k) for k in('apk','ipa')])],headers={'access-control-allow-origin':'*'})
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
# the phone: station 3 never answers, the others play at once
PHONE="window.sent=[];Object.defineProperty(window,'webkit',{configurable:true,value:{messageHandlers:{radio:{postMessage:m=>{sent.push(m);if(m.do==='play')setTimeout(()=>RadioIPhone.heard(m.id,/\\/3$/.test(m.url)?'error':'playing','test'),20);if(m.do==='probe')setTimeout(()=>RadioIPhone.probed(m.id,true),20)}}}}});"
with sync_playwright() as p:
  kind=sys.argv[1] if len(sys.argv)>1 else 'webkit'
  b=getattr(p,kind).launch(executable_path=os.environ.get('CHROME') or None)
  c=b.new_context(bypass_csp=True,viewport=dict(width=390,height=750),has_touch=True,is_mobile=True);c.route(re.compile('^http'),route);g=c.new_page();errs=[];g.on('pageerror',lambda e:errs.append(str(e)))
  kept=json.dumps(dict(favs=[dict(id='s5',n='Radio number 5',u='http://s.test/5',u2='',h='',c='DE',s='',t='jazz',k='',b=128,p=1,hls=0,la=50,lo=10)],recent=[],vol=60,issues={}))
  c.add_init_script(PHONE+'window.RADIO_KEPT='+json.dumps(kept)+';\n'+open(HERE+'/ios/bridge.js').read())
  g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')")
  last=lambda k:g.evaluate("k=>sent.filter(m=>m.do===k).at(-1)",k)
  sub=lambda:g.inner_text('#nsub')
  ok('it says it is ready',last('ready') is not None)
  g.click('#dock [data-pane=fav]');ok("favourites come back from the phone's own copy",'Radio number 5' in g.inner_text('#list'))
  ok('the volume reaches the player',abs(last('volume')['v']-.6)<1e-6)
  g.click('#list .st');g.wait_for_timeout(200);ok('a station without encryption plays: '+sub(),last('play')['url']=='http://s.test/5' and sub().startswith('On air'))
  ok('the lock screen gets its name',last('state')['state']=='live' and last('state')['name']=='Radio number 5')
  g.evaluate("RadioIPhone.heard(999,'error','old')");ok('an answer about an earlier station is ignored',sub().startswith('On air'))
  g.evaluate("RadioIPhone.heard(sent.filter(m=>m.do==='play').at(-1).id,'waiting','')");ok('a hiccup shows',sub().startswith('Reconnecting'))
  g.evaluate("RadioIPhone.heard(sent.filter(m=>m.do==='play').at(-1).id,'playing','')")
  g.evaluate("RadioIPhone.heard(sent.filter(m=>m.do==='play').at(-1).id,'paused','')");ok('a phone call stops it: '+sub(),sub()=='Stopped')
  g.evaluate("radioApp.toggle()");g.wait_for_timeout(200);ok('and it goes on afterwards',sub().startswith('On air'))
  g.click('#more');g.select_option('#sleep','15');ok('the sleep timer runs on the phone',last('sleep')['minutes']==15)
  g.evaluate("radioApp.asleep()");ok('and ends the radio',sub()=='Stopped by the sleep timer' and g.input_value('#sleep')=='0')
  g.click('#dock [data-pane=map]');g.evaluate("[...document.querySelectorAll('#list li')].find(l=>l.dataset.id==='s3').querySelector('button').click()");g.wait_for_timeout(300);ok('a silent station is recorded: '+sub(),sub().startswith('No answer'))
  g.click('#dock [data-pane=prob]');g.click('#retest');g.wait_for_timeout(400);ok('testing again asks the phone',last('probe')['url'].endswith('/3') and '1 station answers' in g.inner_text('#toast'))
  g.click('#outbtn');t=g.inner_text('#out');ok('speakers: AirPlay, no Google','AirPlay' in t and 'Google' not in t and 'Connect a new speaker' not in t);g.click('#btout');ok("it opens the phone's list",last('output') is not None);g.click('#out [data-close]')
  g.click('#update');g.wait_for_timeout(400);ok('a newer version leads to the iPhone page',g.get_attribute('#uget','href').endswith('about.html#iphone'));g.click('#updates [data-close]')
  g.click('#dock [data-pane=fav]');g.click('#exp');ok('the backup goes to the phone','Radio number 5' in last('save')['text'])
  ok('what is saved is kept on the phone too','Radio number 5' in last('keep')['text'])
  ok('nothing sticks out',g.evaluate("document.documentElement.scrollWidth<=innerWidth"));ok('no script errors '+str(errs),not errs)
  nopolicy.check(c,f'http://localhost:{srv.server_port}',ok)
  g.screenshot(path=os.environ.get('SHOT','/tmp/iphone.png'))
sys.exit(bad>0)
