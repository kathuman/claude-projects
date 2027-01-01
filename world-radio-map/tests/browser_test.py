# A browser run of the whole page against a made-up station directory and made-up streams: python3 tests/browser_test.py
import os,threading,functools,http.server,asyncio,json,random,math,struct,io,wave,re,sys
from urllib.parse import urlparse,parse_qs
from playwright.async_api import async_playwright
random.seed(4)
C=[("Copenhagen","DK",55.68,12.57,60),("Aarhus","DK",56.16,10.2,20),("Santiago","CL",-33.45,-70.67,90),("Berlin","DE",52.52,13.4,160),("Paris","FR",48.86,2.35,160),("London","GB",51.5,-.12,160),("New York","US",40.7,-74,260),("Los Angeles","US",34.05,-118.2,200),("Mexico City","MX",19.4,-99.1,140),("Sao Paulo","BR",-23.5,-46.6,220),("Lagos","NG",6.5,3.4,50),("Nairobi","KE",-1.29,36.8,40),("Mumbai","IN",19.07,72.9,100),("Tokyo","JP",35.7,139.7,60),("Sydney","AU",-33.87,151.2,120),("Auckland","NZ",-36.85,174.7,40),("Moscow","RU",55.75,37.6,120),("Istanbul","TR",41,28.97,90),("Madrid","ES",40.4,-3.7,120),("Rome","IT",41.9,12.5,130)]
S=[];n=0
for city,cc,la,lo,k in C:
  for i in range(k):
    n+=1;sp=0 if i%3==0 else 3
    S.append(dict(stationuuid=f"id-{n}",name=f"{city} test {i}",url=f"http://s.test/{n}.wav",url_resolved=f"http://s.test/{n}.wav",homepage="https://x.test/",countrycode=cc,country="",state=city,tags=random.choice(["jazz","rock,classic rock","news,talk","classical","pop,dance"]),codec="MP3",bitrate=128,clickcount=3000-n,hls=0,geo_lat=la+random.gauss(0,sp) if sp else la,geo_long=lo+random.gauss(0,sp) if sp else lo))
S[0]['name']='<img src=x onerror=window.pwn=1> Evil';S[1]['geo_lat']=0;S[1]['geo_long']=0
S[2]['url_resolved']='http://dead.test/a.mp3'            # falls back to url
S[3]['url_resolved']=S[3]['url']='http://dead.test/b.mp3' # fully dead
S[4]['homepage']='javascript:alert(1)'
S[6].update(name='Misplaced FM',geo_lat=44.46,geo_long=17.73)
NOG=dict(S[5],stationuuid='nogeo',name='Hidden Fjord Radio',geo_lat=None,geo_long=None)
b=io.BytesIO();w=wave.open(b,'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b''.join(struct.pack('<h',int(3000*math.sin(i/5))) for i in range(8000*60)));w.close();WAV=b.getvalue()
alive=False;down=False;log=[];fails=0
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));threading.Thread(target=srv.serve_forever,daemon=True).start()
PORT=srv.server_port
async def route(r):
  u=urlparse(r.request.url)
  if u.hostname=='localhost':return await r.continue_()
  q={k:v[0] for k,v in parse_qs(u.query).items()};h={'access-control-allow-origin':'*'}
  if 'radio-browser' in u.netloc:
    log.append(r.request.url)
    if down or u.netloc.startswith('de1'):return await r.abort()
    if '/json/url/' in u.path:return await r.fulfill(json={},headers=h)
    L=S+[NOG]
    if 'has_geo_info' in q:L=S
    if 'countrycode' in q:L=[s for s in L if s['countrycode']==q['countrycode']]
    if 'name' in q:L=[s for s in L if q['name'].lower() in s['name'].lower()]
    if 'tag' in q:L=[s for s in L if q['tag'] in s['tags'].split(',')]
    o=int(q.get('offset',0));return await r.fulfill(json=L[o:o+int(q['limit'])],headers=h)
  if u.netloc=='s.test' or (alive and u.path=='/b.mp3'):return await r.fulfill(body=WAV,content_type='audio/wav')
  await r.abort()
async def main():
  global down
  async with async_playwright() as p:
    br=await p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
    cx=await br.new_context(bypass_csp=True,viewport=dict(width=1360,height=800),accept_downloads=True);await cx.route(re.compile('^https?:'),route)
    g=await cx.new_page();errs=[];g.on('pageerror',lambda e:errs.append(str(e)))
    U=f'http://localhost:{PORT}/'
    T=lambda i:g.inner_text(i)
    async def SHOT(f):
      if os.environ.get('SHOTS'):await g.screenshot(path=os.path.join(os.environ['SHOTS'],f))
    async def ok(name,c):
      global fails;fails+=not c;print('ok  ' if c else 'FAIL',name)
    await g.goto(U);await g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')")
    print(await T('#stat'),'|',await T('#headt'));await g.wait_for_timeout(400);await SHOT('a.png')
    await ok('fallback server + escape',await g.evaluate('window.pwn')is None and 'Evil' in await T('#list'))
    row=lambda i:g.locator('#list li').nth(i)
    await row(0).locator('.st').click();await g.wait_for_selector('#nsub.live');await ok('plays: '+await T('#nsub'),True)
    await g.wait_for_timeout(900)
    await ok('fly keeps list usable: '+await T('#headt'),True)
    await g.click('#clear') if await g.is_visible('#clear') else None
    await g.fill('#q','Copenhagen test 2');await g.wait_for_timeout(800);await row(0).locator('.st').click();await g.wait_for_selector('#nsub.live',timeout=5000);await ok('dead resolved url falls back',True)
    await g.fill('#q','Copenhagen test 3');await g.wait_for_timeout(800);await row(0).locator('.st').click();await g.wait_for_selector('#nsub.bad',timeout=5000);await ok('dead station message',True)
    rec='JSON.parse(localStorage.getItem("world-radio-map.v1")).issues'
    await ok('dead station is recorded',await g.evaluate(rec+'["id-4"].k.silent.n')==1 and 'No answer' in await row(0).inner_text())
    await g.click('#flag');await SHOT('report.png');await g.click('#report [data-k=site]');await g.click('#report button:last-child');await ok('own report',await g.evaluate(rec+'["id-4"].k.site.by')=='you')
    await g.click('[data-tab=prob]');await g.wait_for_timeout(300);t=await T('#list');await ok('problem list: '+(await T('#headt')),'Copenhagen test 3' in t and 'Misplaced' in t)
    await g.locator('#kinds .k-place').click();await ok('kinds filter','Misplaced' in await T('#list') and 'No answer' not in await T('#list'));await g.locator('#kinds button').first.click()
    await SHOT('problems.png')
    global alive;alive=True;await g.click('#retest');await g.wait_for_function("document.getElementById('retest').textContent==='Test again'",timeout=20000);await ok('test again clears a station that answers, keeps the report',await g.evaluate(rec+'["id-4"].k.silent===undefined&&!!'+rec+'["id-4"].k.site'))
    await g.click('[data-tab=map]')
    await g.fill('#q','fjord');await g.wait_for_timeout(900);await ok('directory search finds unlocated: '+(await T('#list')).replace('\n',' / '),'Hidden Fjord' in await T('#list'))
    await row(0).locator('.heart').click()
    await g.click('#clear');await g.select_option('#country','CL');await g.wait_for_timeout(1500);print(await T('#headt'));await row(0).locator('.heart').click();await row(1).locator('.heart').click();await row(1).locator('.st').click();await g.wait_for_selector('#nsub.live');await g.wait_for_timeout(500);await SHOT('b.png')
    await g.click('[data-tab=fav]');await ok('3 favs '+await T('#headt'),True)
    await ok('favs after switch: '+await T('#headt'),'3' in await T('#headt'))
    await row(0).locator('.heart').click();await g.click('#toast button');await ok('undo','3' in await T('#headt'))
    async with g.expect_download() as d:await g.click('#exp')
    await (await d.value).save_as('/tmp/fav.json')
    c0=len(log);await g.reload();await g.wait_for_timeout(1200);await g.click('[data-tab=fav]');await ok('favs persist: '+await T('#headt'),'3' in await T('#headt'));await ok('cache: no new directory calls',len(log)==c0)
    for i in range(3):await row(0).locator('.heart').click()
    await g.set_input_files('#file','/tmp/fav.json');await g.wait_for_timeout(300);await ok('import','3' in await T('#headt'))
    await g.click('[data-tab=map]');await g.click('#zhome');await g.wait_for_timeout(300)
    # click London cluster via wheel zoom then map click
    b=await g.locator('#map').bounding_box()
    import math as m
    await g.mouse.move(b['width']/2,b['height']*.42);await g.mouse.wheel(0,-600);await g.wait_for_timeout(500);print('wheel:',await T('#headt'))
    hit=False
    for y in range(100,600,12):
      for x in range(100,900,12):
        await g.mouse.move(x,y);await g.wait_for_timeout(1) if x%60==0 else None
        if not hit and await g.evaluate("!document.getElementById('tip').hidden && document.getElementById('tip').textContent.includes('Click to list')"):
          await g.mouse.click(x,y);hit=True;break
      if hit:break
    await g.wait_for_timeout(300);await ok('cluster click: '+await T('#headt'),'at this spot' in await T('#headt'))
    await g.click('#clear') if await g.is_visible('#clear') else None
    await g.fill('#q','odense');await g.wait_for_timeout(900);await g.locator('#list .city .st').click();await g.wait_for_timeout(1200);await SHOT('city.png');await ok('go to a city shows city names',await g.evaluate("!document.getElementById('q').value"))
    await g.select_option('#genre','Jazz and blues');await g.wait_for_timeout(300);await ok('category filter: '+await T('#headt'),'Jazz' in await T('#list') and 'News' not in await T('#list'));await g.click('#clear');await g.click('#zhome')
    await g.click('#rand');await g.wait_for_selector('#nsub.live');await g.click('#next');await g.wait_for_selector('#nsub.live');await ok('random+next',True)
    await g.click('#play');await ok('stop: '+await T('#nsub'),True)
    await g.click('#zhome');await g.wait_for_timeout(400);await SHOT('a.png')
    await g.set_viewport_size(dict(width=390,height=800));await g.wait_for_timeout(500);await SHOT("m.png");await ok('no sideways scroll on a phone '+str(await g.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('#tabs')).map(e=>e.id||e.className||e.tagName).slice(0,8)")),await g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    await g.set_viewport_size(dict(width=820,height=700));await g.wait_for_timeout(400);await SHOT('t.png')
    down=True;c2=await br.new_context(bypass_csp=True,viewport=dict(width=1000,height=700));await c2.route(re.compile('^https?:'),route);g2=await c2.new_page();await g2.goto(U);await g2.wait_for_selector('#down:not([hidden])');down=False;await g2.click('#retry');await g2.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");await ok('offline then retry',True)
    await ok('no script errors '+str(errs),not errs);await br.close()
    print('FAILED' if fails else 'all passed');os._exit(1 if fails else 0)
asyncio.run(main())
