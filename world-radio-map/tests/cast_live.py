# Does Google's real casting script load under the page's content policy? Needs the internet: python3 tests/cast_live.py
import functools,http.server,os,sys,threading
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
  def log_message(s,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=HERE));srv.daemon_threads=True;threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:                                     # real Chrome: Chromium cannot cast
  b=p.chromium.launch(executable_path=os.environ.get('CHROME') or '/usr/bin/google-chrome',args=['--headless=new']);g=b.new_page();csp=[];got=[]
  g.on('console',lambda m:csp.append(m.text[:300]) if 'Content Security' in m.text else None);g.on('response',lambda r:got.append((r.status,r.url)) if 'gstatic.com/' in r.url and 'fonts' not in r.url else None)
  g.goto(f'http://localhost:{srv.server_port}/');g.wait_for_timeout(1500);g.click('#outbtn');g.wait_for_timeout(9000)
  print('loaded:',got);print('panel:',g.inner_text('#casthelp'),'| ready:',g.is_enabled('#castgo'),'| framework:',g.evaluate('!!(window.cast&&cast.framework)'))
  csp=[c for c in csp if 'chrome-extension' not in c];print('refused by the policy:',csp);sys.stdout.flush()
  os._exit(1 if csp or not [1 for s,u in got if s==200 and 'cast_sender' in u] else 0)
