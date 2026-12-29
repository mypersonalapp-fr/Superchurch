from playwright.sync_api import sync_playwright
import base64, json
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch(args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':428,'height':730},is_mobile=True,has_touch=True)
 errs=[]; page.on('pageerror',lambda e:errs.append(str(e))); page.on('dialog',lambda d:d.accept())
 page.goto('http://127.0.0.1:8766/tests/material-ui-fixture.html')
 def click(s): page.get_by_role('button',name=s,exact=True).click()
 def tab(s): page.locator('[data-mat-tab='+s+']').click()
 def role(s): page.select_option('#profile',s);page.locator('.mc-book').wait_for()
 def tile(): page.locator('.mc-tile').first.click()
 def check(s): page.get_by_text(s,exact=False).first.wait_for()
 page.locator('.mc-book').wait_for()
 assert page.locator('.mc-tabs button').count()==3
 tab('demander');page.get_by_label('Quantité Papier').fill('2');page.get_by_label('Quantité Gommettes').fill('3')
 click('Suivant · Date et envoi');click('Envoyer ma demande');check('Demande envoyée.');tile();check('Avis Andrea attendu')
 role('manager');assert page.locator('.mc-tabs button').count()==8;tile();click('Valider');check('Validation enregistrée.')
 role('controller');tile();click('Valider');check('Validation enregistrée.')
 role('admin');tab('commandes');tile();assert page.get_by_role('button',name='Valider',exact=True).count()==0
 role('mono');tab('mes');tile();page.get_by_label('Prix unitaire Papier').fill('2,50');page.get_by_label('Prix unitaire Gommettes').fill('3,00')
 check('Total : 14,00');click('Suivant · Photo');click('Valider mes achats');check('joins la photo')
 page.locator('input[type=file]').set_input_files({'name':'test.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(Path(__file__).with_name('receipt.txt').read_text())})
 check('Photo prête à envoyer.');click('Voir ma photo');page.locator('[role=dialog] img').wait_for();click('Fermer');click('Valider mes achats');check('Achats transmis à Andrea.')
 role('manager');tab('factures');tile();click('📷 Photo jointe · Ouvrir');page.locator('[role=dialog] img').wait_for();click('Fermer');click('Original papier reçu');check('Original confirmé')
 tab('remboursements');tile();click('Remboursé · Clôturer');check('Dossier archivé');tab('stats');check('14,00');tab('archives');click('Équipe');tile();check('Photo conservée')
 role('mono');tab('archives');tile();check('Remboursé et archivé')
 for w,h in [(428,730),(390,730),(320,568)]:
  page.set_viewport_size({'width':w,'height':h})
  for r in ['mono','manager','controller','admin']:
   role(r)
   for t in (['demander','mes','archives'] if r=='mono' else ['validations','commandes','factures','remboursements','archives','stats','mes','demander']):
    tab(t); dims=page.evaluate('''() => ({w:document.documentElement.scrollWidth,v:innerWidth,book:document.querySelector('.mc-book').getBoundingClientRect().right,tab:document.querySelector('.mc-tabs').getBoundingClientRect().right,paper:document.querySelector('.mc-paper').getBoundingClientRect().right,h:document.documentElement.scrollHeight,vh:innerHeight})''')
    assert dims['w']<=dims['v']+1,(w,h,r,t,dims)
    print(w,h,r,t,dims['h'],dims['vh'])
 assert not errs,errs
 print('PASS: request/2 validations/price and mandatory photo/receipt preview/original/reimbursement/archives/statistics; responsive 81 tabs.')
 b.close()
