# Folders of favourites, on a phone and on a computer: python3 tests/folders_test.py [folder for pictures]
import functools,http.server,json,os,re,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PIC=sys.argv[1] if len(sys.argv)>1 else ''
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
ST=[dict(stationuuid=f's{i}',name=f'Radio {i}',url=f'https://s.test/{i}',url_resolved=f'https://s.test/{i}',countrycode='DE',tags='jazz',bitrate=128,clickcount=999-i,geo_lat=48+i%7,geo_long=8+i%6) for i in range(40)]
FAV=[dict(id=s['stationuuid'],n=s['name'],u=s['url'],u2='',h='',c='DE',s='',t='jazz',k='',b=128,p=1,hls=0,la=s['geo_lat'],lo=s['geo_long']) for s in ST[5:25]]
def route(r):
  u=r.request.url
  if u.startswith('http://localhost') or 'https://fonts.g' in u:return r.continue_()
  if 'radio-browser' in u:return r.fulfill(json=ST if 'search' in u else {},headers={'access-control-allow-origin':'*'})
  r.abort()
bad=0
def ok(m,c):
  global bad;bad+=not c;print('ok  ' if c else 'FAIL',m)
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or None,args=['--no-sandbox'])
  def page(w,h,keep):
    touch=w<1000;c=b.new_context(bypass_csp=True,viewport=dict(width=w,height=h),has_touch=touch,is_mobile=touch);c.route(re.compile('^http'),route);g=c.new_page();g.errs=[];g.on('pageerror',lambda e:g.errs.append(str(e)))
    c.add_init_script("if(!localStorage.getItem('world-radio-map.v1'))localStorage.setItem('world-radio-map.v1',"+json.dumps(json.dumps(keep))+")")
    g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_function("document.getElementById('stat').textContent.includes('on the map')");return g
  for w,h in((390,800),(360,640),(1300,850)):
    g=page(w,h,dict(favs=FAV));phone=w<1000;n=f'{w}x{h}: '
    fav=lambda:g.click('#dock [data-pane=fav]' if phone else '#tabs [data-tab=fav]')
    names=lambda:g.evaluate("[...document.querySelectorAll('#list .st>b')].map(e=>e.textContent)");chips=lambda:g.evaluate("[...document.querySelectorAll('#fchips button')].map(e=>e.textContent)")
    kept=lambda:g.evaluate("JSON.parse(localStorage.getItem('world-radio-map.v1')).folders.map(f=>f.n+':'+f.s).join(' ')");pic=lambda x:PIC and g.screenshot(path=f'{PIC}/folders-{w}-{x}.png')
    row=lambda s:g.locator(f'#list li[data-id={s}]');toast=lambda:g.inner_text('#toast')
    if phone:ok(n+'the title is whole',g.evaluate("(()=>{const a=document.querySelector('h1').getBoundingClientRect(),b=document.querySelector('.topnav').getBoundingClientRect();return a.right<=b.left&&document.querySelector('.brand').scrollWidth<=document.querySelector('.brand').clientWidth})()"))
    fav();ok(n+'before the first folder there is one button and the full list',chips()==[] and g.is_visible('#fnew') and len(names())==20);pic('none')
    g.click('#fnew');g.keyboard.type('Morning news');g.locator('#fall label').nth(0).click();g.locator('#fall label').nth(2).click();pic('new');g.click('#fdlg .solid')
    ok(n+'a new folder with two stations opens '+str(names()),names()==['Radio 5','Radio 7'] and chips()==['All 20','Morning news 2','No folder 18'])
    g.click('#fchips button:nth-child(1)');row('s8').locator('.file').click();g.click('#fpnew');g.keyboard.type('Jazz');g.keyboard.press('Enter');g.wait_for_timeout(50)
    ok(n+'a folder can be made while moving a station',kept()=='Morning news:s5,s7 Jazz:s8' and 'Moved to Jazz' in toast() and len(names())==20);ok(n+'the full list says where each is',row('s8').locator('.infolder').inner_text()=='Jazz' and row('s9').locator('.infolder').count()==0);pic('all')
    row('s5').locator('.file').click();pic('choose');g.click('#fpl button:nth-child(3)');ok(n+'moving takes it out of the old folder',kept()=='Morning news:s7 Jazz:s8,s5')
    row('s8').locator('.file').click();g.click('#fpl button:nth-child(1)');ok(n+'and can take it out of all',kept()=='Morning news:s7 Jazz:s5')
    g.click('#fchips button:nth-child(3)');g.click('#fopen');ok(n+'the window knows the folder',g.input_value('#fname')=='Jazz' and g.locator('#fall :checked').count()==1)
    g.fill('#fname',' morning NEWS ');g.click('#fdlg .solid');ok(n+'two folders cannot share a name','already a folder' in g.inner_text('#ferr') and g.is_visible('#fdlg'));g.fill('#fname','  ');g.click('#fdlg .solid');ok(n+'nor can one have none','a name' in g.inner_text('#ferr'));pic('wrong')
    g.fill('#fname','Late <b>jazz</b>');g.locator('#fall label').nth(5).click();g.click('#fdlg .solid');ok(n+'renamed, as plain text, with one more',names()==['Radio 5','Radio 10'] and 'Late <b>jazz</b> 2' in chips() and g.locator('#fchips b').count()==0);pic('folder')
    row('s5').locator('.st').click();at=lambda:g.inner_text('#nname');g.wait_for_timeout(60);a=at();g.click('#next');c=at();g.click('#next');ok(n+f'next stays in the folder: {a}, {c}, {at()}',[a,c,at()]==['Radio 5','Radio 10','Radio 5'])
    row('s10').locator('.heart').click();ok(n+'the heart still removes',names()==['Radio 5']);g.click('#toast button');ok(n+'Undo puts it back in its folder','s10' in kept().split('Late')[1] and len(names())==2)
    g.click('#fopen');g.click('#fdel');ok(n+'deleting a folder keeps its stations',chips()==['All 20','Morning news 1','No folder 19'] and 'still favourites' in toast());g.click('#toast button');ok(n+'and can be undone','Late' in kept() and len(chips())==4)
    g.reload();g.wait_for_timeout(500);fav();ok(n+'folders are remembered',len(chips())==4)
    # the heart in the player offers a folder
    g.click('#dock [data-pane=map]' if phone else '#tabs [data-tab=map]');row('s0').locator('.heart').click();ok(n+'a new favourite is offered a folder',g.inner_text('#toast button').lower()=='choose folder');g.click('#toast button');g.click('#fpl button:nth-child(2)');ok(n+'which it takes','s0' in kept().split('Late')[0])
    ok(n+'no folder buttons outside Favourites',g.locator('#list .file').count()==0 and not g.is_visible('#folders'))
    # backup, and into a fresh app that already has a folder of that name
    fav()
    with g.expect_download() as d:g.click('#exp')
    f=d.value.path();o=kept();t=page(w,h,dict(favs=FAV[:3],folders=[dict(n='morning news',s=['s6'])]));t.set_input_files('#file',dict(name='b.json',mimeType='application/json',buffer=open(f,'rb').read()));t.wait_for_timeout(200)
    k=t.evaluate("JSON.parse(localStorage.getItem('world-radio-map.v1')).folders.map(f=>f.n+':'+f.s).join(' ')");ok(n+'a backup carries the folders: '+k,k=='morning news:s6,s7,s0 Late <b>jazz</b>:s5,s10' or k=='morning news:s6,s0,s7 Late <b>jazz</b>:s5,s10')
    # many folders with long names
    many=page(w,h,dict(favs=FAV,folders=[dict(n=f'A rather long folder name number {i}',s=[f's{i}']) for i in range(5,25)]));many.click('#dock [data-pane=fav]' if phone else '#tabs [data-tab=fav]');room=many.evaluate("document.getElementById('list').clientHeight/innerHeight");ok(n+f'twenty folders leave the list {room:.0%} of the screen',room>(.5 if phone else .38) and many.evaluate('document.documentElement.scrollWidth<=innerWidth'));PIC and many.screenshot(path=f'{PIC}/folders-{w}-many.png')
    many.locator('#fchips button').nth(15).click();many.click('#fopen');ok(n+'the window fits',many.evaluate("(()=>{const r=document.getElementById('fdlg').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.right<=innerWidth})()"))
    g.click('#sharebtn');g.click('#smsg');was=g.get_attribute('#play','aria-label');v=g.input_value('#smsg');g.keyboard.press('Space');ok(n+'a space in the message is a space, not Play',len(g.input_value('#smsg'))==len(v)+1 and g.get_attribute('#play','aria-label')==was)
    ok(n+f'no script errors {g.errs+many.errs+t.errs}',not g.errs+many.errs+t.errs)
  print('FAILED' if bad else 'all passed');sys.stdout.flush();os._exit(1 if bad else 0)
