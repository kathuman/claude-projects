# The page in Spanish and Danish: nothing left in English, nothing cut off, and the radio plays on while the language changes: python3 tests/language_test.py [folder for pictures]
import functools,http.server,json,os,re,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PIC=sys.argv[1] if len(sys.argv)>1 else ''
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
P=[('DK',55.68,12.57,'jazz'),('DE',52.52,13.4,'news'),('ES',40.4,-3.7,'pop'),('CL',-33.45,-70.65,'noticias'),('GB',51.5,-.12,'rock'),('DK',-40,-120,'classical')]
def st(i):c,la,lo,t=P[i%6];return dict(stationuuid=f's{i}',name=f'Radio {i}',url=f'https://s.test/{i}',url_resolved=f'https://s.test/{i}',homepage='https://www.radio.example/',countrycode=c,tags=t,bitrate=128,clickcount=999-i,geo_lat=la+(i//6)*.4,geo_long=lo+(i//6)*.4)
ST=[st(i) for i in range(60)]
short=lambda s:dict(id=s['stationuuid'],n=s['name'],u=s['url'],u2='',h='',c=s['countrycode'],s='',t=s['tags'],k='',b=128,p=1,hls=0,la=s['geo_lat'],lo=s['geo_long'])
ISS={f's{i}':dict(s=short(ST[i]),k={k:dict(at=1,n=1,by='you')}) for i,k in((1,'silent'),(2,'blocked'),(3,'site'),(4,'content'))}
def route(r):
  u=r.request.url
  if '/app.js' in u:return r.fulfill(content_type='text/javascript',body=open(HERE+'/app.js').read().rstrip()[:-1]+';window.inside=x=>eval(x)}')      # a door to the page's own variables
  if u.startswith('http://localhost'):return r.continue_()
  if 'https://fonts.g' in u:return r.continue_()                 # the real lettering: widths matter here
  if 'radio-browser' in u:return r.fulfill(json=ST if 'search' in u else {},headers={'access-control-allow-origin':'*'})
  if 'api.github.com' in u:return r.fulfill(json=[dict(tag_name='world-radio-map-v9.9.9',body='uninstall',published_at='2027-02-01',assets=[dict(name='a.apk',browser_download_url='https://github.com/kathuman/claude-projects/a.apk')])],headers={'access-control-allow-origin':'*'})
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
# what a reader still sees in English: shown texts that the list has a translation for
ENGLISH="""(()=>{const X=RadioText,l=document.documentElement.lang,out=new Set,k={es:1,da:2}[l],vis=e=>e.checkVisibility();
const same=x=>{const t=X.TEXTS.find(t=>t[0]===x);return t&&t[k]!==x&&!X.TEXTS.some(o=>o[k]===x)};
const w=document.createTreeWalker(document.body,4);let n;while(n=w.nextNode())if(!n.parentElement.closest('h1,script')&&same(n.data.trim()))out.add(n.data.trim());
for(const e of document.querySelectorAll('[aria-label],[title],[placeholder]'))for(const a of['aria-label','title','placeholder'])if(same((e.getAttribute(a)||'').trim()))out.add(a+': '+e.getAttribute(a));
return[...out,...[...X.missing].map(x=>'not in the list: '+x)]})()"""
CUT="""[...document.querySelectorAll('button,a,select,label,#tabs,#wmsg,.topbar *,#dock *')].filter(e=>e.checkVisibility()&&e.clientWidth&&!e.closest('#list')&&!(innerWidth<1000&&e.closest('#fchips'))&&getComputedStyle(e).display!=='inline'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3||e.getBoundingClientRect().right>innerWidth+.5)).map(e=>(e.id||e.tagName)+' '+e.textContent.trim().slice(0,30))"""
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
  def page(locale,w,h,native,lang=None,q=''):
    touch=w<1000;c=b.new_context(bypass_csp=True,locale=locale,viewport=dict(width=w,height=h),has_touch=touch,is_mobile=touch);c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    keep=dict(favs=[short(s) for s in ST[5:12]],recent=[short(ST[0])],vol=80,issues=ISS,folders=[dict(n='Jazz',s=['s5','s6']),dict(n='Om morgenen',s=[])])
    if lang:keep['lang']=lang
    c.add_init_script(("window.sent=[];window.RadioAndroid={postMessage(m){sent.push(JSON.parse(m))}};" if native else "")+"if(!localStorage.getItem('world-radio-map.v1'))localStorage.setItem('world-radio-map.v1',"+json.dumps(json.dumps(keep))+")")
    g.goto(f'http://localhost:{srv.server_port}/{q}');g.wait_for_function("window.inside&&inside('loading')===false");g.evaluate('document.fonts.ready.then(()=>0)');return g
  pic=lambda g,n:PIC and g.screenshot(path=f'{PIC}/{n}.png')
  for loc,l,w1,w2 in(('es-CL','es','Favoritas','Dinamarca'),('da-DK','da','Favoritter','Danmark')):
    for w,h,native in((390,800,True),(360,640,False),(360,640,True),(1440,850,False),(1024,700,False)):
      g=page(loc,w,h,native);n=f'{l} {w}x{h} {"app" if native else "web"}';cut=set();eng=set();phone=w<1000
      def look(what):
        g.wait_for_timeout(120);c=g.evaluate(CUT);e=g.evaluate(ENGLISH);cut.update(f'{what}: {x}' for x in c);eng.update(e);pic(g,f'{l}-{w}-{"app" if native else "web"}-{what}')
      ok(f'{n}: starts in the language of the reader',g.evaluate('document.documentElement.lang')==l and w1 in g.evaluate('document.body.textContent'));look('map')
      if phone:g.click('#more');look('player');g.click('#flag');look('report');g.click('#report button:last-child');g.click('#more')
      tab=lambda t:g.click(f'#dock [data-pane={t}]' if phone else f'#tabs [data-tab={t}]')
      for t in('fav','recent','prob','map'):tab(t);look(t)
      tab('fav');g.click('#fopen') if g.is_visible('#fopen') else g.click('#fnew');look('newfolder');g.click('#fdlg .solid');look('noname');g.fill('#fname','Jazz');g.click('#fdlg .solid');look('twin');g.click('#fdlg [data-close]')
      g.click('#fchips button:nth-child(3)');look('empty');g.click('#fopen');look('editfolder');g.click('#fdlg [data-close]');g.click('#fchips button:nth-child(1)');g.click('#list .file >> nth=0');look('choose');g.click('#fpl button:nth-child(3)');look('moved')
      g.click('#fchips button:nth-child(3)');g.click('#fopen');g.click('#fdel');look('deleted');tab('map')
      ok(f'{n}: countries',w2 in g.inner_text('#list') or w2 in g.evaluate("document.getElementById('country').textContent"))
      g.fill('#q','zzzz');g.wait_for_timeout(700);look('nothing');g.fill('#q','');g.wait_for_timeout(100)
      g.click('#sharebtn');look('share');g.click('#share [data-close]')
      if phone:g.click('#more')
      g.click('#outbtn');g.wait_for_timeout(200);look('speakers');g.click('#out [data-close]')
      if native:g.click('#update');g.wait_for_timeout(300);look('updates');ok(f'{n}: updates','9.9.9' in g.inner_text('#umsg'));g.click('#updates [data-close]');ok(f'{n}: the app is told the language',['lang',l] in g.evaluate('sent'))
      if phone:g.click('#dock [data-pane=globe]')
      g.click('#v3d');look('globe')
      for s in("say('wait',['Tuning in…'])","say('live',['{0}, not encrypted',['On air from {0}',()=>spot(cur)]])","toast(['Removed {0}','Radio 7'],()=>{})","CAST||={load(){},stop(){}};cast('on','Køkken');outState();cast('playing')","castHelp('This phone cannot cast: Google Play services is missing or out of date.')"):g.evaluate('x=>{inside(x)}',s);look('state')
      ok(f'{n}: nothing left in English {sorted(eng)}',not eng);ok(f'{n}: nothing cut off {sorted(cut)}',not cut);ok(f'{n}: no script errors {g.errs}',not g.errs);g.context.close()
  # changing it while something plays
  g=page('en-GB',390,800,True);ok('an English phone stays in English',g.inner_text('#dock [data-pane=fav]').startswith('Favourites'))
  g.evaluate('x=>{inside(x)}',"cur=all.get('s0');say('live',['On air from {0}',()=>spot(cur)]);window.was=turn")
  g.select_option('#langsel','da');g.wait_for_timeout(150);ok('the choice changes everything at once',g.inner_text('#nsub')=='I luften fra Danmark' and 'Favoritter' in g.inner_text('#dock') and g.get_attribute('#play','aria-label')=='Stop')
  ok('and the radio plays on',g.evaluate('x=>inside(x)',"state==='live'&&turn===was"));ok('the notification follows',g.evaluate("sent.filter(m=>m[0]==='state').pop()[3]")=='Danmark')
  ok('About leads to the Danish page',g.get_attribute('#about','href')=='about.da.html');ok('the message to friends too','Jeg hører radio' in g.input_value('#smsg') and 'about.da.html' in g.input_value('#smsg'))
  g.reload();g.wait_for_function("window.inside&&inside('loading')===false");ok('it is remembered',g.inner_text('#dock [data-pane=map]')=='Stationer')
  g.evaluate('x=>{inside(x)}',"$('smsg').value='Mine';$('smsg').oninput()");g.select_option('#langsel','es');ok('a message someone wrote is left alone',g.input_value('#smsg')=='Mine')
  g.click('#dock [data-pane=map]')
  for q,want in(('copenhague','Ir a Copenhague'),('Londres','Ir a Londres'),('santiago','Ir a Santiago'),('oslo','Ir a Oslo'),('munich','Ir a Múnich')):g.fill('#q',q);g.wait_for_timeout(650);t=g.locator('#list .city').inner_text() if g.locator('#list .city').count() else '';ok(f'"{q}" finds the city: {t!r}',t.startswith(want))
  for q in('dinamarca','denmark','noticias','clásica','classical'):g.fill('#q',q);g.wait_for_timeout(650);ok(f'"{q}" finds stations',g.locator('#list li[data-id]').count()>5)
  g=page('en-GB',1200,800,False,q='?lang=es');ok('a link can carry the language',g.evaluate('inside("lang+saved.lang")')=='eses')
  for l in('','.es','.da'):
    for w in(360,1200):
      g=b.new_context(viewport=dict(width=w,height=800)).new_page();g.route(re.compile('^https'),route);g.goto(f'http://localhost:{srv.server_port}/about{l}.html');g.wait_for_timeout(200)
      ok(f'about{l}.html at {w} px',g.evaluate("document.documentElement.scrollWidth<=innerWidth&&document.querySelectorAll('.toc a').length===document.querySelectorAll('.toc a[href^=\"#\"]').length&&[...document.querySelectorAll('.toc a')].every(a=>document.querySelector(a.getAttribute('href')))") and '9.9.9' in g.inner_text('#apk'));pic(g,f'about{l}-{w}')
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
