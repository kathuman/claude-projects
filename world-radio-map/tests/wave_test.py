# The spectrum analyser and oscilloscope against real local streams, sharing, and the Android update check: python3 tests/wave_test.py [chromium|firefox]
import nopolicy,functools,http.server,math,os,re,struct,sys,threading,time
from urllib.parse import urlparse,unquote
from playwright.sync_api import sync_playwright
KIND=sys.argv[1] if len(sys.argv)>1 else 'chromium'
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TONE=b''.join(struct.pack('<h',int(9000*math.sin(2*math.pi*220*i/8000))) for i in range(8000))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
  def end_headers(self):
    if 'fixtures' in self.path:self.send_header('Access-Control-Allow-Origin','*')
    super().end_headers()
  def do_GET(self):
    p=urlparse(self.path).path
    if nopolicy.serve(self,HERE):return
    if not p.startswith('/live/'):return super().do_GET()
    self.send_response(200);self.send_header('Content-Type','audio/wav')
    if 'open' in p:self.send_header('Access-Control-Allow-Origin','*')
    self.end_headers()
    try:
      self.wfile.write(b'RIFF'+struct.pack('<I',2**31)+b'WAVEfmt '+struct.pack('<IHHIIHH',16,1,1,8000,16000,2,16)+b'data'+struct.pack('<I',2**31-36))
      for i in range(120):self.wfile.write(TONE);self.wfile.flush();time.sleep(0 if i<8 else 1)
    except OSError:pass
class S(http.server.ThreadingHTTPServer):daemon_threads=True
srv=[S(('127.0.0.1',0),functools.partial(H,directory=HERE)) for _ in range(2)]                             # two ports: two origins
for s in srv:threading.Thread(target=s.serve_forever,daemon=True).start()
PAGE,LIVE=(f'http://localhost:{s.server_port}' for s in srv)
ST=[dict(stationuuid=k,name=k+' radio',url=f'{LIVE}/live/{k}.wav',url_resolved=f'{LIVE}/live/{k}.wav',countrycode='DK',tags='jazz',clickcount=9-i,geo_lat=55.7+i,geo_long=11) for i,k in enumerate(['open','closed'])]
ST.append(dict(stationuuid='hls',name='hls radio',url=f'{LIVE}/tests/fixtures/tone.m3u8',url_resolved=f'{LIVE}/tests/fixtures/tone.m3u8',hls=1,countrycode='DK',tags='jazz',clickcount=1,geo_lat=58,geo_long=11))
REL=[]
def route(r):
  u=r.request.url
  if u.startswith('http://localhost'):return r.continue_()
  h={'access-control-allow-origin':'*'}
  if 'api.github.com' in u:return r.fulfill(json=REL,headers=h) if REL is not None else r.fulfill(status=403,json={},headers=h)
  if 'radio-browser' in u:return r.fulfill(json=ST if 'has_geo_info' in u else {},headers=h)
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
INK="""()=>{const c=document.getElementById('wave'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let lo=1e9,hi=-1;for(let i=3;i<d.length;i+=4)if(d[i]>99){const y=(i>>2)/c.width|0;lo=Math.min(lo,y);hi=Math.max(hi,y)}return(hi-lo)/c.height}"""
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox']) if KIND=='chromium' else p.firefox.launch(firefox_user_prefs={'media.autoplay.default':0})
  def page(native=False,w=1200):
    c=b.new_context(bypass_csp=True,viewport=dict(width=w,height=800));c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    if native:c.add_init_script("window.sent=[];window.nat=[];window.RadioAndroid={postMessage:t=>{const[k,...a]=JSON.parse(t);k==='share'?sent.push(a[0]):nat.push([k,...a])}}")
    g.goto(PAGE+'/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");return g
  PEAK="""()=>{const c=document.getElementById('wave'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let bx=0,by=1e9;for(let i=3;i<d.length;i+=4)if(d[i]>99&&d[i-3]<200){const y=(i>>2)/c.width|0,x=(i>>2)%c.width;if(y<by){by=y;bx=x}}return bx/c.width}"""
  def tune(g,i):
    if g.is_visible('#dock'):g.click('#dock [data-pane=map]')
    g.locator('#list .st').nth(i).click();g.wait_for_selector('#nsub.live',timeout=20000);g.wait_for_timeout(2500);return g.evaluate(INK)
  g=page();v=tune(g,0);ok(f'a readable station draws its spectrum ({v:.2f} of the height{g.inner_text("#wmsg") and ", "+g.inner_text("#wmsg")})',v>.5)
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/wave.png')
  x=g.evaluate(PEAK);ok(f'the 220 Hz test tone is the tallest bar, in its place ({x:.2f}, expected {math.log(220/50)/math.log(320):.2f})',abs(x-math.log(220/50)/math.log(320))<.05)
  g.click('#wmode');g.wait_for_timeout(400);v=g.evaluate(INK);ok(f'the oscilloscope ({v:.2f}, {g.inner_text("#wmode")})',v>.7 and 'scope' in g.inner_text('#wmode').lower())
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/scope.png')
  g.reload();g.wait_for_timeout(1500);ok('the choice is remembered','scope' in g.inner_text('#wmode').lower());g.click('#wmode')
  v=tune(g,1);t=g.inner_text('#wmsg');ok(f'an unreadable one still plays, flat and labelled ({v:.2f}, {t})',v<.1 and 'does not share' in t)
  ok('it is really playing',g.evaluate("(async()=>{const a=document.getElementById('audio'),x=a.currentTime;await new Promise(r=>setTimeout(r,1200));return a.currentTime-x})()")>.8)
  v=tune(g,0);ok(f'back to a readable one ({v:.2f})',v>.5 and not g.inner_text('#wmsg'))
  v=tune(g,2);ok(f'a station in HLS format ({v:.2f})',v>.5)
  g.click('#play');g.wait_for_timeout(200);ok('stop flattens it',g.evaluate(INK)<.1)
  ok('no update button on the web',not g.is_visible('#update'))
  g.click('#sharebtn');g.fill('#smsg','Hør & se?\nhttps://x.test/#a');m,s=g.get_attribute('#smail','href'),g.get_attribute('#ssms','href')
  ok('email carries the message',unquote(m).startswith('mailto:?subject=World Radio Map&body=Hør & se?\r\n') and '%26%20se%3F%0D%0A' in m);ok('text message too',s.startswith('sms:?&body=H%C3%B8r%20%26'))
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/share.png')
  g.click('#share [data-close]');ok('closes',not g.is_visible('#share'));ok('no script errors '+str(g.errs),not g.errs)
  g=page(True,390);v=tune(g,0);ok(f'closed player: the sound moves behind the name ({v:.2f})',v>.3);g.click('#more');v=tune(g,0);ok(f'the spectrum in the Android layout ({v:.2f})',v>.5)
  mk=lambda v,body='':dict(tag_name='world-radio-map-v'+v,published_at='2027-01-05T00:00:00Z',body=body,assets=[dict(name='world-radio-map.apk',browser_download_url=f'https://github.com/kathuman/claude-projects/releases/download/world-radio-map-v{v}/world-radio-map.apk')])
  REL=[mk('0.3.0')];g.click('#update');g.wait_for_timeout(400);ok('up to date: '+g.inner_text('#umsg'),'newest' in g.inner_text('#umsg') and not g.is_visible('#uget'))
  REL=[mk('99.1.0','uninstall it first'),mk('0.3.0')];g.click('#uagain');g.wait_for_timeout(400);ok('update found: '+g.inner_text('#umsg'),'99.1.0' in g.inner_text('#umsg') and '99.1.0' in g.get_attribute('#uget','href') and g.is_visible('#unote'))
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/update.png')
  REL=None;g.click('#uagain');g.wait_for_timeout(400);ok('limit: '+g.inner_text('#umsg'),'hour' in g.inner_text('#umsg') and not g.is_visible('#uget'))
  g.click('#updates [data-close]')
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/native.png')
  g.click('#sharebtn');g.click('#sother');ok('hands the text to Android','world-radio-map' in g.evaluate('sent[0]'));ok('no sideways scroll',g.evaluate('document.documentElement.scrollWidth<=innerWidth'));ok('no script errors '+str(g.errs),not g.errs)
  g=page(False,390)
  if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+'/phone.png')
  ok('phone web: no sideways scroll',g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
  nopolicy.check(g.context,PAGE,ok)
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
