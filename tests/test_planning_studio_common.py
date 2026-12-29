from pathlib import Path
import tempfile, http.server, threading, functools,json
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from openpyxl import Workbook
ROOT=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start();base='http://127.0.0.1:'+str(server.server_port)
fake=[dict(id='f1',first_name='Lina',last_name='Test',group_code='BBZ',role='Moniteur'),dict(id='f2',first_name='Paul',last_name='Test',group_code='SK1',role='Moniteur')]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 w=Workbook();sh=w.active;sh.title='RECAP PLANNING';sh['B5']='2027-01-03';sh['B6']='Lina'
 c=w.create_sheet('CONTACT');c['A2']='BABY KIDS';c['A3']='MONITEURS';c['A4']='Lina';c['B4']='Test';fixture=Path(tmp)/'planning-fictif.xlsx';w.save(fixture)
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
 for width,height in [(320,568),(375,667),(390,844),(428,730),(428,926),(1024,926)]:
  p=browser.new_page(viewport={'width':width,'height':height},locale='fr-FR',timezone_id='Europe/Paris',service_workers='block')
  p.add_init_script("sessionStorage.setItem('superchurch.auth.tab.v1', JSON.stringify({refresh_token:'fake'}));sessionStorage.setItem('superchurch.auth.tab.v1.prod', JSON.stringify({refresh_token:'fake'}));")
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  calls=[];p.on('dialog',lambda d:d.accept())
  def route(r):
   req=r.request;u=urlparse(req.url)
   if u.netloc==urlparse(base).netloc: return r.continue_()
   if 'supabase.co' not in u.netloc:return r.abort()
   path=u.path;calls.append((req.method,path));body=req.post_data_json if req.method=='POST' else {}
   if path.endswith('/token'):data={'access_token':'f','refresh_token':'f','user':{'id':'f'}}
   elif path.endswith('planning_import_directory'):data=fake
   elif path.endswith('monthly_verses'):data=[{'text':'Verset fictif'}]
   elif path.endswith('planning_studio_snapshot'):
    day=body['p_month'][:7]+'-06';data={'assignments':[dict(service_date=day,slot='morning',section='BABIES',group_code='BBZ',member_id='f1',first_name='Lina',teacher=True,counter=True),dict(service_date=day,slot='afternoon',section='SK1',group_code='SK1',member_id='f2',first_name='Paul',teacher=False,counter=False)],'programme_days':[dict(date=day,message='Test',activity='Dessiner')],'verse':'Verset fictif'}
   elif path.endswith('planning_imports'):data=[]
   elif path.endswith('absences'):data=[]
   elif path.endswith('set_monthly_verse'):data=None
   else: data=[]
   return r.fulfill(status=200,content_type='application/json',body=json.dumps(data))
  p.route('**/*',route);p.goto(base+'/planning-atelier.html',wait_until='domcontentloaded')
  p.locator('body.sc-planning-authorized').wait_for(timeout=10000)
  menu=p.locator('.sc-studio-grid');assert menu.locator('button').count()==7
  assert p.evaluate('document.documentElement.scrollHeight<=innerHeight+1'),p.evaluate('({h:innerHeight,total:document.documentElement.scrollHeight})')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  p.get_by_role('button',name='Planning publié').click();p.locator('.sc-group-card').wait_for();assert p.get_by_text('Lina',exact=False).count()>0
  p.get_by_role('button',name='Après-midi').click();assert p.get_by_text('Paul',exact=True).is_visible()
  p.get_by_role('button',name='Modifier dans le Studio').click();p.locator('#composer').wait_for();assert p.locator('#save').is_visible()
  p.get_by_role('button',name='Retour au menu planning').click()
  p.get_by_role('button',name='Verset du mois').click();assert p.locator('#verseText').is_visible();p.get_by_role('button',name='Retour au menu planning').click()
  p.get_by_role('button',name='Messages et activités').click();assert p.locator('#programmeBox textarea').count()>0;p.get_by_role('button',name='Retour au menu planning').click()
  p.get_by_role('button',name='Importer Excel').click();p.locator('#file').set_input_files(str(fixture));p.locator('#readFile').click();p.locator('#applyImport').wait_for();p.locator('#applyImport').click();p.locator('#composer').wait_for();assert p.locator('#month').input_value()=='2027-01'
  assert not errors,errors;assert not any('publish_planning' in path or 'withdraw_planning_month' in path for _,path in calls),calls
  print('PASS',width,height,flush=True);p.close()
 browser.close()
server.shutdown()
