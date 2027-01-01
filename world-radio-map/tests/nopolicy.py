"""The test tool evaluates strings, which the page's content policy forbids, and only Chromium lets the tool past it. So the tests that
run in other browsers get the page without the policy, and check() then tries the real one there, by looking only."""
import re
def page(here):
  return re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',open(here+'/index.html',encoding='utf8').read()).encode()
def serve(h,here):
  """True when it has answered. The address /?policy gives the page as it is."""
  if h.path.split('?')[0] not in('/','/index.html') or 'policy' in h.path:return False
  b=page(here);h.send_response(200);h.send_header('Content-Type','text/html; charset=utf-8');h.send_header('Content-Length',str(len(b)));h.end_headers();h.wfile.write(b);return True
def check(context,url,ok):
  g=context.new_page();said=[];g.on('console',lambda m:said.append(m.text[:200]) if 'Content' in m.text and 'olicy' in m.text else None);g.on('pageerror',lambda e:said.append(str(e)[:200]))
  g.goto(url+'/?policy');s=g.locator('#stat')
  for _ in range(80):
    if 'on the map' in s.inner_text():break
    g.wait_for_timeout(100)
  g.wait_for_timeout(500);ok('the real content policy works in this browser: '+s.inner_text()+' '+str(said),'on the map' in s.inner_text() and not said);g.close()
