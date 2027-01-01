# The phone layout: how much room the lists get, and getting around: python3 tests/phone_test.py
import functools,http.server,json,os,re,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
ST=[dict(stationuuid=f's{i}',name=f'Radio number {i}',url=f'https://s.test/{i}',url_resolved=f'https://s.test/{i}',countrycode='DE',tags='jazz',bitrate=128,clickcount=999-i,geo_lat=50 if i<5 else 48+i%7,geo_long=10 if i<5 else 8+i%6) for i in range(60)]
FAV=[dict(id=s['stationuuid'],n=s['name'],u=s['url'],u2='',h='',c='DE',s='',t='jazz',k='',b=128,p=1,hls=0,la=s['geo_lat'],lo=s['geo_long']) for s in ST[5:35]]
def route(r):
  u=r.request.url
  if u.startswith('http://localhost'):return r.continue_()
  if 'radio-browser' in u:return r.fulfill(json=ST if 'search' in u else {},headers={'access-control-allow-origin':'*'})
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
  def page(w,h,native):
    c=b.new_context(bypass_csp=True,viewport=dict(width=w,height=h),has_touch=True,is_mobile=True);c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    c.add_init_script(("window.RadioAndroid={postMessage(){}};" if native else "")+"if(!localStorage.getItem('world-radio-map.v1'))localStorage.setItem('world-radio-map.v1',"+json.dumps(json.dumps(dict(favs=FAV,recent=[],vol=80,issues={})))+")")
    g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");return g
  ROOM="document.getElementById('list').clientHeight/innerHeight"
  WIDE="document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('footer>*,.topbar *,#dock *')].every(e=>e.getBoundingClientRect().right<=innerWidth+.5)"
  for w,h,need in((390,800,.6),(360,640,.55),(412,915,.6),(740,360,.5)):
    for native in(True,False):
      g=page(w,h,native);ok(f'{w}x{h} starts on the map',g.is_visible('#map') and not g.is_visible('#list'))
      g.click('#dock [data-pane=fav]');v=g.evaluate(ROOM);ok(f'{w}x{h} {"app" if native else "web"}: favourites get {v:.0%} of the screen',v>=need);ok('nothing sticks out',g.evaluate(WIDE))
      g.click('#more');ok('nor with the player open',g.evaluate(WIDE) and g.is_visible('#rand') and g.is_visible('#sleep'));ok('no script errors '+str(g.errs),not g.errs)
  g=page(390,800,True)
  g.reload();g.wait_for_timeout(300);g.click('#dock [data-pane=fav]');g.reload();g.wait_for_timeout(600);ok('it reopens where you left it',g.is_visible('#list') and 'Radio number 5' in g.inner_text('#list'))
  g.click('#dock [data-pane=globe]');g.wait_for_timeout(400)
  xy=g.evaluate("(()=>{const c=document.getElementById('map').getBoundingClientRect();return[c.left,c.top,c.width,c.height]})()")
  hit=False
  for y in range(int(xy[1])+90,int(xy[1]+xy[3])-60,14):
    for x in range(20,370,14):
      if not hit:
        g.touchscreen.tap(x,y);hit=g.evaluate("document.body.classList.contains('near')")
  g.wait_for_timeout(200);ok('several stations under one tap open a sheet over the map',hit and g.is_visible('#list') and g.is_visible('#map') and 'at this spot' in g.inner_text('#headt'))
  g.click('#clear');ok('Close closes it',not g.is_visible('#list'))
  g.click('#dock [data-pane=map]');g.fill('#q','munich');g.wait_for_timeout(700);g.locator('#list .city .st').click();g.wait_for_timeout(300);ok('"Go to" a city shows the map',g.is_visible('#map') and not g.is_visible('#list'))
  g.click('#now');ok('a press on the name opens the player',g.is_visible('#outbtn'));g.click('#now');ok('and closes it',not g.is_visible('#outbtn'))
  g=b.new_context(bypass_csp=True,viewport=dict(width=1200,height=800)).new_page();g.route(re.compile('^http'),route);g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_timeout(500);ok('a computer still shows the map and the list together',g.is_visible('#map') and g.is_visible('#list') and not g.is_visible('#dock') and not g.is_visible('#more'))
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
