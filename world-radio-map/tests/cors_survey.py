# How many live stations let a web page read their sound (needed for the sound wave)? Run by hand: python3 tests/cors_survey.py
import json,urllib.request,concurrent.futures as cf
UA={'User-Agent':'WorldRadioMap-survey/1.0','Origin':'https://kathuman.github.io'}
q='https://%s/json/stations/search?has_geo_info=true&hidebroken=true&order=clickcount&reverse=true&limit=1000'
for host in('de1.api.radio-browser.info','fi1.api.radio-browser.info','all.api.radio-browser.info'):
  try:L=json.load(urllib.request.urlopen(urllib.request.Request(q%host,headers=UA),timeout=30));break
  except Exception as e:print(host,e)
def one(s):
  try:
    with urllib.request.urlopen(urllib.request.Request(s['url_resolved'] or s['url'],headers=UA),timeout=10) as r:return r.headers.get('Access-Control-Allow-Origin') in('*',UA['Origin'])
  except Exception:return None
with cf.ThreadPoolExecutor(10) as p:R=list(p.map(one,L[::5]))
a=[r for r in R if r is not None];print(f'answered {len(a)} of {len(R)}, readable {sum(a)} = {100*sum(a)/max(1,len(a)):.0f}%')
