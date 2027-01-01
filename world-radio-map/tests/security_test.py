# Hostile stations, backups and saved data, with the page's own content policy switched on: python3 tests/security_test.py
import functools,http.server,json,os,re,sys,tempfile,threading,time
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(s,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
X='"><img src=x onerror="window.pwn=1"><script>window.pwn=1</script>'
mk=lambda id,name,u,n,h='':dict(stationuuid=id,name=name,url=u,url_resolved=u,homepage=h,state=X,tags=X+',jazz',codec=X,countrycode='DK',bitrate=X,clickcount=n,geo_lat=55+n/9,geo_long=12)
ST=[mk('plain',X,'https://s.test/x',9,'javascript:window.pwn=1'),mk('a'+X,'bad id','https://s.test/x',8),mk('__proto__','proto','https://s.test/p',7),mk('constructor','constructor','https://s.test/c',7),
  *[mk(f'lan{i}',f'inside {i}',u,6) for i,u in enumerate(['http://192.168.1.1/reboot','http://10.0.0.1/','http://127.0.0.1:8080/','http://2130706433/','http://0x7f.1/','http://169.254.169.254/latest','http://[::1]/','http://[fe80::1]/','http://printer/','http://nas.local/','http://user:pw@s.test/','https://172.20.0.1/','file:///etc/passwd'])],
  mk('fine','Fine station','https://s.test/z',5,'https://radio.example.test/some/page')]
asked=[]
def route(r):
  u=r.request.url
  if u.startswith(f'http://localhost:{srv.server_port}/'):return r.continue_()
  if 'radio-browser' in u:return r.fulfill(json=ST if 'search' in u else {},headers={'access-control-allow-origin':'*'})
  asked.append(u);r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
  def page(saved=None):
    c=b.new_context(viewport=dict(width=1200,height=800));c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.csp=[];g.on('pageerror',lambda e:g.errs.append(str(e)));g.on('console',lambda m:g.csp.append(m.text) if 'Content Security' in m.text else None)
    if saved is not None:c.add_init_script("localStorage.setItem('world-radio-map.v1',"+json.dumps(saved if isinstance(saved,str) else json.dumps(saved))+")")
    g.goto(f'http://localhost:{srv.server_port}/')
    for _ in range(60):                                          # no wait_for_function: it uses eval, which the policy forbids
      if 'on the map' in g.inner_text('#stat'):break
      g.wait_for_timeout(100)
    g.wait_for_timeout(300);return g
  g=page();t=g.inner_text('#list');ok('only the two ordinary stations are let in: '+g.inner_text('#stat'),g.inner_text('#stat').startswith('2 stations') and 'Fine station' in t and 'inside' not in t and 'proto' not in t)
  for i in range(2):
    g.evaluate("i=>document.querySelectorAll('#list .st')[i].click()",i);g.wait_for_timeout(600);ok('the player gets on with it: '+g.inner_text('#nsub')[:30],g.inner_text('#nsub').startswith('No answer'))
    if i==0:ok('no link to a script',not g.is_visible('#site'))
  ok('the website is named before it is opened: '+g.inner_text('#site'),'radio.example.test' in g.inner_text('#site'))
  g.click('#v3d');g.click('#outbtn');g.click('#out [data-close]');g.click('#sharebtn');g.click('#share [data-close]');g.click('[data-tab=prob]');g.wait_for_timeout(400)
  ok('station names never run as code',g.evaluate('window.pwn===undefined'));ok('the policy lets the app itself work '+str(g.csp),not [x for x in g.csp if 'gstatic' not in x]);ok('no script errors '+str(g.errs),not g.errs)
  g.evaluate("()=>{const i=document.createElement('img');i.setAttribute('onerror','window.pwn=1');i.src='data:,x';document.body.append(i);const s=document.createElement('script');s.textContent='window.pwn=2';document.body.append(s);const t=document.createElement('script');t.src='https://evil.test/a.js';document.body.append(t)}");g.wait_for_timeout(400)
  ok('even injected code does not run',g.evaluate('window.pwn===undefined') and len(g.csp)>=3 and not any('evil.test' in u for u in asked))
  ok('nothing inside the home network was asked',not [u for u in asked if re.search(r'//(\[|192\.168|10\.|127\.|169\.254|172\.20|printer|nas|2130|0x)',u)])
  fav=lambda i,u='https://s.test/1',**k:dict(dict(id=f'f{i}',n=X,u=u,u2='',h='javascript:1',c='DK',s='',t='',k='',b=1,p=1,hls=0,la=1,lo=1),**k)
  def load(d,raw=None):
    f=tempfile.mktemp('.json');open(f,'w').write(raw if raw is not None else json.dumps(d));g.set_input_files('#file',f);g.wait_for_timeout(1500);os.remove(f);return g.inner_text('#toast')
  g=page();m=load(dict(app='world-radio-map',favourites=[fav(i) for i in range(9000)]+[None,5],problems={'__proto__':dict(s=fav('__proto__'),k=dict(silent=dict(at=1))),'x':5,'q':dict(s=fav(1),k=dict(silent=dict(at='<b>',n=-4,by=X)))}))
  ok('a huge backup is cut to size: '+m,'2,000' in m or '2000' in m);g.click('[data-tab=fav]');ok(g.inner_text('#headt'),g.inner_text('#headt').startswith('2,000'));ok('and is safe',g.evaluate('window.pwn===undefined&&({}).k===undefined') and not g.errs)
  ok('inner addresses in a backup are dropped',load(dict(app='world-radio-map',favourites=[fav(1,'http://192.168.0.1/')])).startswith('Backup loaded: 0'));ok('too large',load(None,' '*5_100_000).startswith('That file is too large'));ok('not a backup',load(None,'null').startswith('That file is not'))
  for s in({'favs':5,'recent':None,'issues':None,'vol':'x','pane':X},'[1,2','null',dict(favs=[fav(1,'http://127.0.0.1/'),fav(2)],recent=[{}],issues=dict(a=dict(s=None)),vol=1e9,view=3)):
    g=page(s);ok('starts despite damaged saved data: '+str(s)[:40],g.inner_text('#stat').startswith('2 stations') and not g.errs)
  c=b.new_context();c.route(re.compile('^https'),lambda r:r.fulfill(json=[dict(tag_name='world-radio-map-v9.9.9',assets=[dict(name='a.apk',browser_download_url='https://github.com/kathuman/a.apk')])],headers={'access-control-allow-origin':'*'}) if 'api.github' in r.request.url else r.abort());g=c.new_page();csp=[];g.on('console',lambda m:csp.append(m.text) if 'Content Security' in m.text else None);g.goto(f'http://localhost:{srv.server_port}/about.html');g.wait_for_timeout(500);ok('the About page finds the newest app under its policy '+str(csp),'9.9.9' in g.inner_text('#apk') and not csp)
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
