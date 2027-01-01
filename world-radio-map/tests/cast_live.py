# Does Google's real casting script load under the page's content policy? Needs the internet and real Chrome, because Chromium cannot
# cast: python3 tests/cast_live.py. The page's files are served under the site's own https address, as Google's script asks for its
# other parts with the same protocol as the page.
import mimetypes,os,sys
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));SITE='https://kathuman.github.io/claude-projects/world-radio-map/'
def own(r):
  f=os.path.join(HERE,r.request.url[len(SITE):].split('?')[0] or 'index.html')
  r.fulfill(path=f,content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream') if os.path.isfile(f) else r.abort()
with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or '/usr/bin/google-chrome',args=['--headless=new']);g=b.new_page();csp=[];got=[]
  g.route(SITE+'**',own)
  g.on('console',lambda m:csp.append(m.text[:300]) if 'Content Security' in m.text else None);g.on('response',lambda r:got.append((r.status,r.url)) if 'gstatic.com/' in r.url and 'fonts' not in r.url else None)
  g.goto(SITE);g.wait_for_timeout(1500);g.click('#outbtn');g.wait_for_timeout(9000)
  print('loaded:',got);print('panel:',g.inner_text('#casthelp'),'| ready:',g.is_enabled('#castgo'),'| framework:',g.evaluate('!!(window.cast&&cast.framework)'))
  csp=[c for c in csp if 'chrome-extension' not in c];print('refused by the policy:',csp);sys.stdout.flush()
  os._exit(1 if csp or not [1 for s,u in got if s==200 and 'cast_framework' in u] else 0)
