"""Use fictitious admin data only, no external traffic."""
from pathlib import Path
import http.server,threading,functools
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for w,h in [(320,568),(390,844),(428,730),(428,926),(768,1024)]:
  p=br.new_page(viewport={'width':w,'height':h},locale='fr-FR',timezone_id='Europe/Paris',device_scale_factor=1,has_touch=True,is_mobile=True)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).netloc==urlparse(base).netloc else r.abort())
  p.goto(base+'/espace.html?profil=admin&mode=admin',wait_until='domcontentloaded')
  p.locator('#adView .ad-menu-cards').wait_for()
  assert p.locator('#adView .ad-menu-tile').count()==6
  m=p.evaluate('''() => ({height:innerHeight,width:innerWidth,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,bottom:document.querySelector('#adView .ad-menu-cards').getBoundingClientRect().bottom,logo:document.querySelector('.app-head img').getBoundingClientRect().width})''')
  print('METRICS',w,h,m,flush=True)
  assert m['bottom']<=h+1 and m['scrollWidth']<=w+1,m
  if w==428 and h==926:p.screenshot(path='/tmp/sc-admin-home-cases.png')
  p.locator('#adView').get_by_text('Membres et équipes',exact=True).click()
  assert p.locator('#adView .ad-menu-tile').count()==5
  p.locator('#adView').get_by_text('Membres',exact=True).click();p.locator('#adBack').click()
  assert p.locator('#adTitle').inner_text()=='Membres et équipes'
  p.locator('#adBack').click()
  p.locator('#adView').get_by_text('Effectifs',exact=True).click();assert p.locator('#adView .ad-menu-tile').count()==2
  p.locator('#adBack').click()
  p.locator('#adView').get_by_text('Planning Studio',exact=True).click();f=p.frame_locator('#studioView iframe');f.locator('body.sc-planning-authorized').wait_for()
  f.get_by_role('button',name='Mes brouillons').click();f.locator('[data-draft-month]').first.wait_for()
  assert f.locator('[data-draft-month]').count()==3
  p.goto(base+'/espace.html?profil=admin&mode=admin',wait_until='domcontentloaded')
  p.locator('#adView').get_by_text('Matériel',exact=True).click();p.locator('[data-manager-page=check]').wait_for();p.locator('[data-manager-page=check]').click();p.locator('.sp-requests-compact').wait_for()
  assert p.locator('.sp-requests-grid [data-request-id]').count()<=4
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  assert not errors,errors;p.close()
  print('PASS',w,h,flush=True)
 br.close()
server.shutdown()
