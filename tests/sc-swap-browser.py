from playwright.sync_api import sync_playwright
import sys, pathlib, mimetypes
from urllib.parse import urlparse
w,h=int(sys.argv[1]),int(sys.argv[2])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').environ.get('SC_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--disable-dev-shm-usage','--single-process','--ignore-certificate-errors']);page=b.new_page(viewport={'width':w,'height':h});page.on('dialog',lambda d:d.accept());errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def route_file(route):
  path=pathlib.Path('.')/urlparse(route.request.url).path.lstrip('/')
  if path.is_file():route.fulfill(status=200,body=path.read_bytes(),content_type=mimetypes.guess_type(str(path))[0] or 'application/octet-stream')
  else:route.fulfill(status=404,body='not found')
 page.route('http://127.0.0.1:8760/**',route_file)
 def load(who):
  page.goto(f'http://127.0.0.1:8760/tests/sc-swap-harness.html?who={who}',wait_until='domcontentloaded');page.locator('body[data-ready=true]').wait_for(timeout=20000)
 def click(text):page.get_by_role('button',name=text,exact=True).click(timeout=5000)
 def layout(name):
  dim=page.evaluate('({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,viewport:innerHeight})');print(w,name,dim,flush=True);assert dim['width']<=w,(name,dim);assert not errors,errors
 def january():
  if 'janvier' not in page.locator('#planningMonth').inner_text().lower():click('Mois suivant')
  page.locator('[data-day="2027-01-10"]').wait_for()
 def open_list():click('⇄ Mes échanges');page.locator('.sc-swap-panel h2').wait_for()
 def detail():page.locator('.sc-swap-key').first.click(timeout=5000)
 load(1);page.evaluate('resetFixture()');assert page.get_by_role('button',name='⇄ Mes échanges',exact=True).is_visible();assert not page.get_by_role('button',name='⇄ Échanger mon service',exact=True).is_visible();january();page.locator('[data-day="2027-01-10"]').click();click('⇄ Échanger mon service');page.get_by_role('button',name='Envoyer la demande').wait_for();layout('formulaire');click('Envoyer la demande');page.locator('.sc-swap-key').first.wait_for();detail();layout('demande envoyée');assert not page.get_by_role('button',name='Accepter',exact=True).is_visible();assert page.get_by_role('button',name='Annuler ma demande',exact=True).is_visible();click('‹ Accueil');assert not page.locator('.sc-swap-panel').is_visible();
 load(6);open_list();page.get_by_text('Aucune demande en cours.').wait_for();layout('mono non concerné');
 load(3);open_list();detail();assert not page.get_by_role('button',name='Valider',exact=True).is_visible();
 load(2);open_list();detail();click('Accepter');page.locator('.sc-swap-key').first.wait_for();layout('accepté');
 load(3);open_list();detail();assert page.get_by_role('button',name='Valider',exact=True).is_visible();layout('responsable');click('Valider');page.locator('.sc-swap-key').first.wait_for();
 load(4);open_list();detail();layout('Afie');click('Valider');page.locator('.sc-swap-key').first.wait_for();detail();assert page.get_by_text('Échange validé',exact=True).is_visible();layout('validé');
 load(1);january();page.locator('[data-day="2027-01-10"]').click();assert not page.get_by_role('button',name='⇄ Échanger mon service',exact=True).is_visible();page.locator('[data-day="2027-01-17"]').click();assert page.get_by_role('button',name='⇄ Échanger mon service',exact=True).is_visible();layout('planning actualisé');print('PASS',w,flush=True);b.close()

