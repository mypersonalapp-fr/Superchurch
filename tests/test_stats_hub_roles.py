"""Private demo: verify the same role-gated statistics folders in all profiles; no real data or network."""
from pathlib import Path
import http.server,threading,functools
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
common={'ov','enf','eff','eq','al','ga','ex'}
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for w,h in [(320,568),(390,844),(428,926),(768,1024)]:
  for role,mode,expected in [('admin','member',common|{'mat'}),('afie','member',common|{'mat'}),('abigail','member',common),('andrea','member',set()),('sarah','member',set())]:
   p=br.new_page(viewport={'width':w,'height':h},locale='fr-FR',timezone_id='Europe/Paris',device_scale_factor=1,has_touch=True,is_mobile=True)
   errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).netloc==urlparse(base).netloc else r.abort())
   p.goto(base+'/espace.html?profil='+role+'&mode='+mode,wait_until='domcontentloaded')
   if mode=='admin':
    p.locator('#adView .ad-menu-cards').wait_for();p.locator('#adView').get_by_text('Statistiques',exact=True).click()
   else:
    p.locator('#monoHome').wait_for()
    if not expected:
     assert p.locator('#statsTile').is_hidden()
     if role=='andrea':
      p.locator('#suppliesTile').click();p.locator('[data-manager-page=stats]').wait_for();p.locator('[data-manager-page=stats]').click()
      p.get_by_text('Rapports de dépenses',exact=False).first.wait_for()
     print('PASS',role,mode,w,h,flush=True);p.close();continue
    p.locator('#statsTile').click()
   p.locator('.st-hub-tiles').wait_for();p.wait_for_timeout(300)
   actual=set(p.locator('[data-stats-page]').evaluate_all('(xs)=>xs.map(x=>x.dataset.statsPage)'))
   assert actual==expected,(role,mode,actual,expected)
   assert p.locator('.sp-stats-box').count()==0
   assert p.locator('.st-hub-tile').evaluate_all("(xs)=>xs.every(x=>getComputedStyle(x).textAlign==='center'&&getComputedStyle(x).justifyContent==='center'&&getComputedStyle(x).alignItems==='center'&&[...x.querySelectorAll('strong,small')].every(e=>getComputedStyle(e).textAlign==='center'))")

   metrics=p.evaluate('''() => ({bottom:document.querySelector('.st-hub-tiles').getBoundingClientRect().bottom,width:document.documentElement.scrollWidth,scroll:document.documentElement.scrollHeight})''')
   assert metrics['bottom']<=h+1 and metrics['width']<=w+1,(role,w,h,metrics)
   if w==428 and h==926:p.wait_for_timeout(1200);p.screenshot(path='/tmp/sc-stats-'+role+'-'+mode+'.png')
   p.locator('[data-stats-page=enf]').click();p.get_by_text('Enfants',exact=True).first.wait_for();p.locator('.st-tblw').first.wait_for();assert p.locator('.st-tbl tbody td').first.evaluate('(e)=>getComputedStyle(e).backgroundColor')!='rgba(0, 0, 0, 0)'
   p.locator('.st-back').click();p.locator('[data-stats-page=eff]').click();p.locator('.st-ef-kpi').first.wait_for();assert p.locator('.st-ef-kpi').count()==6;p.locator('.st-back').click();p.locator('[data-stats-page=ga]').click();p.locator('.st-head').get_by_text('Allergies',exact=True).wait_for();p.locator('.st-tile').filter(has_text='Lait').click();p.get_by_text('Lina Démo',exact=True).wait_for();p.locator('.st-back').click();p.locator('.st-back').click()
   if 'mat' in expected:
    p.locator('[data-stats-page=mat]').click();p.locator('.st-head').get_by_text('Statistiques du matériel',exact=True).wait_for()
    p.get_by_text('Rapports de dépenses',exact=False).first.wait_for();p.locator('.st-back').first.click();p.locator('.st-hub-tiles').wait_for()
   p.locator('#view-stats > button.mono-back').click()
   p.locator('#counterTile').click();p.locator('#cntRoot .eff-dashboard-grid').first.wait_for()
   stats=p.locator('#cntRoot .eff-tile').filter(has=p.get_by_text('Statistiques',exact=True))
   if role in ('admin','abigail'):
    assert stats.count()==1
    assert p.locator('#cntRoot .eff-tile').filter(has_text='Export Excel').count()==1
    stats.click();p.locator('.eff-compact-kpi').first.wait_for();assert p.locator('.eff-compact-kpi').count()==6
   else:assert stats.count()==0
   assert not errors,errors;p.close()
   print('PASS',role,mode,w,h,metrics,flush=True)
 p=br.new_page(viewport={'width':428,'height':926});p.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).netloc==urlparse(base).netloc else r.abort());p.goto(base+'/espace.html?profil=admin&mode=admin');p.locator('#adView .ad-counters').wait_for();assert p.locator('#adView .ad-tiles .ad-tile').count()>=10;assert not p.locator('#adView .ad-menu-cards').count();print('PASS original Administration intact',flush=True);p.close()
 br.close()
server.shutdown()
