"""Regression: no account/network mutation; exercise the real planning screen locally."""
from pathlib import Path
import tempfile, http.server, threading, functools
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from openpyxl import Workbook
ROOT=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 w=Workbook();sh=w.active;sh.title='RECAP PLANNING';sh['B5']='2027-01-03';sh['B6']='Lina'
 c=w.create_sheet('CONTACT');c['A2']='BABY KIDS';c['A3']='MONITEURS';c['A4']='Lina';c['B4']='Test';fixture=Path(tmp)/'planning-fictif.xlsx';w.save(fixture)
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
 for width,height in [(320,568),(390,844),(428,730),(1024,926)]:
  p=browser.new_page(viewport={'width':width,'height':height},locale='fr-FR',timezone_id='Europe/Paris',service_workers='block')
  p.route('**/*',lambda r:r.continue_() if urlparse(r.request.url).netloc==urlparse(base).netloc else r.abort())
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(base+'/planning-atelier.html',wait_until='domcontentloaded')
  p.locator('#manual').wait_for();assert p.locator('#importButton').is_visible();assert p.locator('#month').is_visible();assert p.locator('#composer').is_hidden()
  p.locator('#manual').click();assert p.locator('#composer').is_visible();assert p.locator('#save').is_visible();assert p.locator('#publish').is_visible();assert p.get_by_role('button',name='Retirer le planning publié').is_visible()
  p.reload(wait_until='domcontentloaded');p.locator('#importButton').click();p.locator('#file').set_input_files(str(fixture));p.locator('#readFile').click()
  p.locator('#applyImport').wait_for(timeout=10000);p.locator('#applyImport').click();assert p.locator('#composer').is_visible();assert p.locator('#month').input_value()=='2027-01';assert p.locator('#feedback').is_visible()
  assert not errors,errors
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  print('PASS',width,height,flush=True);p.close()
 browser.close()
server.shutdown()
