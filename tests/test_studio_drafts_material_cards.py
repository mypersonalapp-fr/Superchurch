"""Private demo only: no real network or data. Check three month groups and compact Afie requests."""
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
  p.goto(base+'/espace.html?profil=charlene',wait_until='domcontentloaded');p.locator('#studioTile').click();f=p.frame_locator('#studioView iframe');f.locator('body.sc-planning-authorized').wait_for()
  f.get_by_role('button',name='Mes brouillons').click();f.locator('[data-draft-month]').first.wait_for()
  assert f.locator('[data-draft-month]').count()==3
  months=f.locator('[data-draft-month]').evaluate_all('(xs)=>xs.map(x=>x.dataset.draftMonth)');assert months==sorted(months,reverse=True)
  assert f.locator('body').evaluate('(e)=>document.documentElement.scrollHeight<=innerHeight+1')
  if w==428 and h==730:p.wait_for_timeout(600);p.screenshot(path='/tmp/studio-draft-months.png')
  f.locator('[data-draft-month]').nth(1).click();assert f.locator('[data-draft-id]').count()==2
  if w==428 and h==730:p.wait_for_timeout(300);p.screenshot(path='/tmp/studio-draft-detail.png')
  # Cancel deletion first; then confirm only the chosen draft.
  p.once('dialog',lambda d:d.dismiss());f.get_by_role('button',name='Supprimer',exact=True).first.click();assert f.locator('[data-draft-id]').count()==2
  p.once('dialog',lambda d:d.accept());f.get_by_role('button',name='Supprimer',exact=True).first.click();f.get_by_text('Brouillon supprimé.',exact=False).wait_for();assert f.locator('[data-draft-id]').count()==1
  f.get_by_role('button',name='Tous les mois').click();assert f.locator('[data-draft-month]').count()==3
  assert '1 brouillon' in f.locator('[data-draft-month]').nth(1).inner_text()
  f.locator('[data-draft-month]').nth(1).click();f.get_by_role('button',name='Reprendre',exact=True).click();f.locator('#composer').wait_for()
  assert f.locator('#month').input_value()==months[1]
  assert not errors,errors;p.close()
  p=br.new_page(viewport={'width':w,'height':h},locale='fr-FR',timezone_id='Europe/Paris',device_scale_factor=1,has_touch=True,is_mobile=True)
  p.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).netloc==urlparse(base).netloc else r.abort())
  p.goto(base+'/espace.html?profil=afie',wait_until='domcontentloaded');p.locator('#suppliesTile').click();p.locator('[data-manager-page=check]').wait_for()
  assert p.locator('[data-manager-page]').count()==8
  p.locator('[data-manager-page=check]').click();p.locator('.sp-requests-compact').wait_for();assert p.locator('.sp-requests-grid [data-request-id]').count()<=4
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  if w==428 and h==730:p.wait_for_timeout(300);p.screenshot(path='/tmp/afie-demandes-cases.png')
  if p.locator('[data-request-id]').count():
   p.locator('[data-request-id]').first.click();p.locator('.sp-portfolio-top').wait_for()
   p.locator('.sp-portfolio-back').click();p.locator('.sp-requests-compact').wait_for()
  print('PASS',w,h,months,flush=True);p.close()
 br.close()
server.shutdown()
