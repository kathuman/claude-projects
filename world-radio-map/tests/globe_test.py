# The globe, and the place the chosen station plays from: python3 tests/globe_test.py
import functools,http.server,math,os,re,struct,sys,threading,time
from urllib.parse import urlparse,unquote
from playwright.sync_api import sync_playwright
KIND=sys.argv[1] if len(sys.argv)>1 else 'chromium'
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TONE=b''.join(struct.pack('<h',int(9000*math.sin(2*math.pi*220*i/8000))) for i in range(8000))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
  def do_GET(self):
    p=urlparse(self.path).path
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
ST=[dict(stationuuid=k.replace(' ','-'),name=k,url=f'{LIVE}/live/open.wav',url_resolved=f'{LIVE}/live/open.wav',countrycode=c,tags='jazz',clickcount=9-i,geo_lat=la,geo_long=lo) for i,(k,c,la,lo) in enumerate([('Santiago FM','CL',-33.45,-70.67),('Tokyo FM','JP',35.7,139.7),('Nowhere FM','BR',None,None)])]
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
GREEN="""()=>{const c=document.getElementById('map'),D=c.width/c.clientWidth,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0,X=0,Y=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-44)<16&&Math.abs(d[i+1]-143)<34&&Math.abs(d[i+2]-108)<26){n++;X+=(i>>2)%c.width;Y+=(i>>2)/c.width|0}return{n,x:X/n/c.width,y:Y/n/c.height}}"""
SPOT="""()=>{const b=document.getElementById('beacon'),m=document.getElementById('mapbox').getBoundingClientRect(),r=b.getBoundingClientRect();return{off:b.hidden,x:(r.left-m.left)/m.width,y:(r.top-m.top)/m.height,s:b.dataset.s,moves:getComputedStyle(b.querySelector('i:nth-child(2)')).animationName}}"""
near=lambda p,x=.5,y=.5,d=.03:abs(p['x']-x)<d and abs(p['y']-y)<d
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
  for w,h in((1200,800),(390,800)):
    c=b.new_context(bypass_csp=True,viewport=dict(width=w,height=h));c.route(re.compile('^http'),route);g=c.new_page();errs=[];g.on('pageerror',lambda e:errs.append(str(e)));g.goto(PAGE+'/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");g.wait_for_timeout(600)
    phone=g.is_visible('#dock');pane=lambda k:phone and g.click(f'#dock [data-pane={k}]')
    def tune(i):
      pane('map');g.fill('#q',ST[i]['name']);g.wait_for_timeout(700);g.locator('#list li:not(.city) .st').first.click();g.wait_for_selector('#nsub.live',timeout=20000);pane('globe');g.wait_for_timeout(1300)
    tune(0);s=g.evaluate(SPOT);q=g.evaluate(GREEN);ok(f'{w}: flat map: rings at the station, moving ({s})',not s['off'] and s['s']=='live' and s['moves']=='ping');ok(f'{w}: its country is lit ({q})',q['n']>500 or phone and q['n']>150)
    g.click('#v3d');g.wait_for_timeout(1200);s=g.evaluate(SPOT);ok(f'{w}: the globe keeps the place in view ({s})',not s['off'])
    tune(1);s=g.evaluate(SPOT);q=g.evaluate(GREEN);ok(f'{w}: the globe turns to Tokyo ({s})',near(s) and not s['off']);ok(f'{w}: Japan is lit beside it ({q})',q['n']>60 and near(q,d=.12))
    if os.environ.get('SHOTS'):g.screenshot(path=os.environ['SHOTS']+f'/globe{w}.png')
    m=g.locator('#map').bounding_box();cx,cy=m['x']+m['width']/2,m['y']+m['height']/2
    for _ in range(3):
      g.mouse.move(cx-m['width']*.35,cy);g.mouse.down();g.mouse.move(cx,cy,steps=5);g.mouse.move(cx+m['width']*.35,cy,steps=5);g.mouse.up()
      g.wait_for_timeout(100)
      if g.evaluate(SPOT)['off']:break
    ok(f'{w}: turned away, the rings go',g.evaluate(SPOT)['off'])
    g.click('#locate');g.wait_for_timeout(1300);ok(f'{w}: the locate button brings it back',near(g.evaluate(SPOT)))
    tune(2);q=g.evaluate(GREEN);ok(f'{w}: without coordinates its country faces us ({q})',g.evaluate(SPOT)['off'] and q['n']>500 and near(q,d=.12))
    g.click('#zin');g.click('#zout');g.click('#zhome');g.focus('#map');g.keyboard.press('ArrowLeft');g.keyboard.press('+');g.mouse.move(cx,cy);g.mouse.wheel(0,-200);g.wait_for_timeout(300)
    g.reload();g.wait_for_timeout(900);ok(f'{w}: the choice is remembered',g.inner_text('#v3d')=='Flat');g.click('#v3d');g.wait_for_timeout(300);ok(f'{w}: and back to flat',g.inner_text('#v3d')=='3D');ok('no script errors '+str(errs),not errs)
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
