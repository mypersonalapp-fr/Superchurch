"""Full real espace.html entry point. Every non-local network request is intercepted.
No real account, no server writes or emails: synthetic responses alone exercise the UI.
Run PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium python tests/sc-material-browser.py.
"""
from datetime import datetime,timedelta,timezone
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from urllib.parse import urlparse
import functools,threading,json,os,re
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('SC_MATERIAL_QA_OUT',ROOT.parent/'sc-material-browser-evidence'));OUT.mkdir(parents=True,exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}';test_host='vetbicbysoguqasxuoff.supabase.co'
now=datetime.now(timezone.utc);today=now.date().isoformat();future=(now+timedelta(days=7)).date().isoformat()
def iso(hours=0):return (now+timedelta(hours=hours)).isoformat()
def item(i,name,qty,price=None):return {'item_id':i,'name':name,'emoji':'📦','qty':qty,'unit_price':price}
a=item('a','Feutres',2);b=item('b','Papier',1)
catalog=[{'id':'a','name':'Feutres','emoji':'🖍️','category':'Papier et dessin','sort':0},{'id':'b','name':'Papier','emoji':'📄','category':'Papier et dessin','sort':1}]
for i,cat in enumerate(['Bricolage','Peinture','Bureau','Fêtes et goûter','Entretien']):catalog.append({'id':f'c{i}','name':cat+' démo','emoji':'📦','category':cat,'sort':i+2})
def order(id,who,group,status,items,**extra):
 r=dict(id=id,member_id=who,who=who,group=group,status=status,items=items,needed_on=future,created_at=iso(-3),decision_due_at=iso(21),approval_verified=status=='approved',auto=False,note=None,amount=None,spent_on=None,invoice_due=future,invoice_received=False,grace_until=future,reopened=False,events=[{'at':iso(-3),'text':'Demande fictive'}],reason=None)
 r.update(extra);return r
def fixtures():
 return [order('p1','Sarah Démo','SK1','pending',[dict(a),dict(b)]),order('p2','Paul Démo','BBZ','pending',[dict(a)]),
 order('afie1','Noah Démo','SK2/CK','to_control',[dict(b)]),order('approved1','Emma Démo','BBZ','approved',[dict(a),dict(b)]),
 order('inv1','Léa Démo','SK1','bought',[item('a','Feutres',2,5.5),item('b','Papier',1,7.5)],amount=18.5,spent_on=today),
 order('rb1','Inès Démo','TTF/TTG','bought',[item('a','Feutres',2,6.25)],amount=12.5,spent_on=today,invoice_received=True),
 order('paid','Samuel Démo','SK1','reimbursed',[item('b','Papier',1,4.9)],amount=4.9,spent_on=today,invoice_received=True),
 order('refused','David Démo','BBZ','refused',[dict(a)],reason='Délai dépassé'),
 order('cancelled','Nina Démo','SK1','cancelled',[dict(b)],reason='Demande annulée')]
class Fixture:
 def __init__(self,role):
  self.role=role;self.name={'manager':'Andrea','controller':'Afie','admin':'Admin','mono':'Sarah'}[role]
  self.person={'id':'own','auth_user_id':'demo','first_name':self.name,'last_name':'Démo','gender':'F','group_code':'SK1','role':'Administrateur' if role=='admin' else 'Moniteur','active':True,'is_admin':role=='admin','can_plan':False,'can_view_stats':role in ('admin','controller'),'can_export':role=='admin','notify_absences':False,'phone':None,'email':'fictive@example.invalid','account_status':'Actif'}
  self.orders=fixtures();self.own=[order('own1',self.name,'SK1','approved',[dict(a),dict(b)],member_id='own'),order('own2',self.name,'SK1','pending',[dict(b)],member_id='own')]
  self.actions=[];self.denied=[];self.external=[];self.other=[]
 def route(self,route):
  req=route.request;u=urlparse(req.url)
  if u.netloc==urlparse(base).netloc:route.continue_();return
  # No network access whatsoever outside the local static server.
  if u.hostname!=test_host:
   self.external.append(req.url)
   if 'fonts.googleapis.com' in req.url:route.fulfill(status=200,content_type='text/css',body='')
   else:route.abort()
   return
  headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS,DELETE'}
  def out(data,status=200):route.fulfill(status=status,headers=headers,content_type='application/json',body=json.dumps(data,ensure_ascii=False))
  if req.method=='OPTIONS':out({},200);return
  path=u.path
  try:body=req.post_data_json or {}
  except:body={}
  if path=='/auth/v1/token':out({'access_token':'synthetic-only','refresh_token':'synthetic-only'});return
  if path=='/auth/v1/user':out({'id':'demo','email':'fictive@example.invalid','email_confirmed_at':'2020-01-01'});return
  if path=='/auth/v1/logout':out({});return
  if path=='/rest/v1/members':out([self.person]);return
  if path=='/rest/v1/member_personal':out([{'birth_date':'1990-01-01'}]);return
  if path=='/rest/v1/supply_items':out(catalog);return
  if not path.startswith('/rest/v1/rpc/'):out([]);return
  n=path.split('/')[-1];r=self.role
  def deny():self.denied.append(n);out({'message':'Accès refusé (fixture locale)'},403)
  if n=='supply_role':out(None if r=='mono' else r);return
  if n=='supply_queue':
   if r=='mono':deny();return
   out({'role':r,'requests':[x for x in self.orders+self.own if x['status'] in ('pending','to_control','approved')]});return
  if n=='supply_folders':
   if r=='mono':deny();return
   out({'role':r,'today':today,'requests':[x for x in self.orders+self.own if x['status'] in ('bought','reimbursed','closed','refused','cancelled','refund_refused')]});return
  if n=='supply_stats':
   if r=='mono':deny();return
   agg={}
   for x in self.orders+self.own:
    if x['status'] not in ('bought','reimbursed'):continue
    key=(x['spent_on'][:7],x['group']);z=agg.setdefault(key,{'month':key[0],'group':key[1],'spent':0,'reimbursed':0,'n':0});z['spent']+=x['amount'];z['n']+=1
    if x['status']=='reimbursed':z['reimbursed']+=x['amount']
   out(list(agg.values()));return
  if n=='supply_my':out(self.own);return
  if n=='supply_create':
   self.actions.append((n,body));self.own.append(order('own-new',self.name,'SK1','pending',[dict(b)],member_id='own'));out('own-new');return
  if n=='supply_add_item':out({'id':'new','name':body.get('p_name','Ajout'),'emoji':'📦','category':'Ajouts'});return
  if n.startswith('supply_'):
   x=next((x for x in self.orders+self.own if x['id']==body.get('p_id')),None)
   if x is None:deny();return
   if n=='supply_edit' and r=='manager' and x['status']=='pending':
    self.actions.append((n,body));out({});return
   if n=='supply_decide':
    state=body.get('p_action')
    if r=='manager' and x['status']=='pending' and state in ('manager_ok','manager_refuse'):x['status']='to_control' if state=='manager_ok' else 'refused'
    elif r=='controller' and x['status']=='to_control' and state in ('controller_ok','controller_refuse'):x['status']='approved' if state=='controller_ok' else 'refused';x['approval_verified']=state=='controller_ok'
    else:deny();return
   elif n=='supply_invoice_received' and r=='manager' and x['status']=='bought':x['invoice_received']=True
   elif n=='supply_reimburse' and r=='manager' and x['status']=='bought' and x['invoice_received']:x['status']='reimbursed'
   elif n=='supply_refuse_refund' and r=='manager' and x['status']=='bought' and not x['invoice_received']:x['status']='refund_refused';x['reason']='Facture manquante'
   elif n=='supply_cancel_manager' and r=='manager' and x['status'] in ('pending','to_control','approved'):x['status']='cancelled'
   elif n=='supply_cancel' and x in self.own and x['status'] in ('pending','to_control','approved'):x['status']='cancelled'
   elif n=='supply_buy_priced' and x in self.own and x['status']=='approved':
    p={i['item_id']:i['unit_price'] for i in body['p_prices']}
    assert set(p)=={i['item_id'] for i in x['items']}
    x['amount']=sum(i['qty']*p[i['item_id']] for i in x['items'])
    for i in x['items']:i['unit_price']=p[i['item_id']]
    x['spent_on']=today;x['status']='bought'
   else:deny();return
   self.actions.append((n,body));out({});return
  if n=='my_department_permissions':out({'position':'head' if r=='controller' else None,'group_approval':False,'final_approval_available':False,'publish_targets':[],'statistics':r in ('admin','controller')});return
  if n=='admin_member_list':out([self.person]);return
  if n=='member_published_programme':out({'has_planning':False,'verse':'','days':[]});return
  if n=='current_published_verse':out('');return
  if n in ('effectif_can_manage','effectif_can_select_group','contact_report_allowed'):out(False);return
  if n=='effectif_generation':out(1);return
  if n in ('my_service_today','my_open_gap'):out(None);return
  self.other.append(n);out([])
sizes=[(320,568),(375,667),(390,844),(428,926),(768,1024),(1024,900)]
passed=0
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for w,h in sizes:
  if os.environ.get('SC_QA_WIDTH') and int(os.environ['SC_QA_WIDTH'])!=w:continue
  for role in ['manager','controller','admin','mono']:
   if os.environ.get('SC_QA_ROLE') and role not in os.environ['SC_QA_ROLE'].split(','):continue
   fix=Fixture(role);ctx=br.new_context(viewport={'width':w,'height':h},is_mobile=w<600,has_touch=True,device_scale_factor=1,timezone_id='Europe/Paris',locale='fr-FR',service_workers='block',accept_downloads=True)
   ctx.route('**/*',fix.route);p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.set_default_timeout(10000)
   p.add_init_script("sessionStorage.setItem('superchurch.auth.tab.v1.test',JSON.stringify({refresh_token:'synthetic-only'}));sessionStorage.setItem('sc.mode.test','"+('admin' if role=='admin' else 'member')+"');")
   p.goto(base+'/espace.html',wait_until='domcontentloaded')
   if role=='admin':p.locator('#adView button.ad-tile').filter(has_text='Matériel').click();root=p.locator('#adView .sp-root')
   else:p.locator('#suppliesTile').click();root=p.locator('#supRoot .sp-root')
   def fit():
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,role,p.evaluate('document.documentElement.scrollWidth'))
    # Atomic DOM snapshot: asynchronous refresh can legitimately replace buttons between separate locator calls.
    clipped=p.evaluate('(selector)=>{const e=document.querySelector(selector);return e?[...e.querySelectorAll("button")].filter(b=>!b.disabled).flatMap(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b);return r.width&&r.height&&s.visibility!=="hidden"&&(r.left< -1||r.right>innerWidth+1)?[{text:b.innerText,x:r.x,width:r.width}]:[]}):[]}', '#adView .sp-root' if role=='admin' else '#supRoot .sp-root')
    assert not clipped,(w,role,clipped)
   def shot(n):
    if w==428:p.screenshot(path=str(OUT/f'{role}-{n}.png'),full_page=True)
   def menu(k):root.locator(f'[data-manager-page="{k}"]').click();fit()
   def back():
    root.locator('.sp-portfolio-back').click();fit()
   def home():
    back();root.locator('.sp-mgr-dashboard [data-manager-page="stats"]').wait_for()
   if role=='mono':
    root.locator('.sp-tabs.two').wait_for();assert root.locator('[data-manager-page]').count()==0
    root.get_by_role('button',name=re.compile('Mes achats')).click();root.get_by_label('Prix unitaire Feutres').fill('5,50');root.get_by_label('Prix unitaire Papier').fill('7.50')
    root.get_by_text('18,50 €',exact=True).wait_for();fit();shot('prix');root.get_by_role('button',name=re.compile('Valider mon achat')).click();root.get_by_text('Achat enregistré : 18,50 €').wait_for();fit()
    assert fix.actions[-1][0]=='supply_buy_priced';assert len(fix.actions[-1][1]['p_prices'])==2
    root.get_by_role('button',name='Annuler ma demande').click();root.get_by_text('Terminés (1)').wait_for();assert fix.actions[-1][0]=='supply_cancel'
   else:
    root.locator('.sp-mgr-dashboard [data-manager-page="stats"]').wait_for();assert root.locator('[data-manager-page]').count()==8
    bb=p.locator('header.app-head>img').bounding_box();assert bb and abs(bb['width']-180)<1.5 and abs(bb['height']-104)<1.5,(role,w,bb)
    assert root.locator('.sp-portfolio-back:visible').count()==1;assert p.locator('header.app-head #spaceBack:visible').count()==0;assert p.locator('#logout:visible,#modeSwitch:visible').count()==0;assert root.locator('.sp-portfolio-back').bounding_box()['height']>=44;fit();shot('tableau')
    menu('check')
    if role=='manager':
     root.get_by_role('button',name=re.compile('Sarah Démo')).click();root.get_by_role('button',name=re.compile('Valider et envoyer à Afie')).wait_for();fit();shot('validation')
     root.get_by_role('button',name=re.compile('Valider et envoyer à Afie')).click();root.get_by_role('button',name=re.compile('Paul Démo')).wait_for();home()
     menu('follow');root.get_by_role('button',name=re.compile('Sarah Démo')).click();assert root.get_by_role('button',name=re.compile('Valider la commande')).count()==0;back();home()
     menu('invoice');root.get_by_role('button',name=re.compile('Léa Démo')).click();root.get_by_text('Prix renseignés par le moniteur').wait_for();assert root.get_by_role('button',name='Remboursement : facture requise').is_disabled();fit();shot('facture')
     root.get_by_role('button',name=re.compile('J’ai reçu la facture')).click();root.get_by_role('button',name=re.compile('Clôturer après remboursement')).wait_for();root.get_by_role('button',name=re.compile('Clôturer après remboursement')).click();root.get_by_text('Remboursé : dossier fermé').wait_for();back();home()
    elif role=='controller':
     root.get_by_role('button',name=re.compile('Noah Démo')).click();root.get_by_role('button',name='✅ Valider la commande').wait_for();assert root.get_by_role('button',name=re.compile('Valider et envoyer à Afie')).count()==0;fit();shot('validation')
     root.get_by_role('button',name='✅ Valider la commande').click();home()
     menu('follow');root.get_by_role('button',name=re.compile('Sarah Démo')).click();assert root.get_by_role('button',name=re.compile('Valider|Refuser|Annuler cette demande')).count()==0;back();home()
     menu('invoice');root.get_by_role('button',name=re.compile('Léa Démo')).click();assert root.get_by_role('button',name=re.compile('facture|remboursement')).count()==0;back();home()
    else:
     root.get_by_role('button',name=re.compile('Sarah Démo')).click();root.get_by_text('Consultation uniquement : Andrea et Afie décident.').wait_for();assert root.get_by_role('button',name=re.compile('Valider|Refuser|Annuler cette demande')).count()==0;fit();shot('lecture');back();home()
     menu('invoice');root.get_by_role('button',name=re.compile('Léa Démo')).click();assert root.get_by_role('button',name=re.compile('facture|remboursement')).count()==0;back();home()
     assert not fix.actions
    # All eight dashboard cards, including personal storefront and archives.
    menu('ask');root.locator('.sp-cats button').first.wait_for();root.locator('.sp-cats button').first.click();root.locator('.sp-cg .sp-tile').first.wait_for();assert root.get_by_role('button',name=re.compile('Boutique|Retour à la boutique')).count()==0;fit();back();root.locator('.sp-cats button').first.wait_for();home()
    menu('buy');root.get_by_label('Prix unitaire Feutres').wait_for();fit();home()
    menu('reimburse');root.get_by_text('Prêts à rembourser').wait_for();root.get_by_role('button',name=re.compile('Inès Démo')).click();assert root.get_by_role('button',name=re.compile('Clôturer après remboursement')).count()==(1 if role=='manager' else 0);fit();back();home()
    menu('archive');root.get_by_text('Dossiers archivés',exact=True).wait_for();root.get_by_role('button',name=re.compile('Nina Démo')).click();root.get_by_text('Demande annulée',exact=True).first.wait_for();fit();back();home()
    menu('stats');root.get_by_text('Dépenses de matériel',exact=True).wait_for();assert root.locator('.sp-andrea-st-kpis .sp-andrea-st-card').count()==4
    assert root.locator('.sp-andrea-st-card b').first.evaluate('(e)=>getComputedStyle(e).fontSize')=='16px'
    assert root.locator('.sp-andrea-st-card strong').first.evaluate('(e)=>getComputedStyle(e).fontSize')=='11px'
    fit();shot('statistiques');root.get_by_role('button',name=re.compile('Rapports de dépenses')).click();root.get_by_text('Choisir un rapport').wait_for();assert root.locator('.sp-portfolio-back:visible').count()==1;fit();shot('rapports')
    if w==428 and role=='manager':
     with p.expect_download() as dl:root.get_by_role('button',name=re.compile('Excel')).click()
     dl.value.save_as(str(OUT/'materiel-demo.xlsx'))
    back();home();back()
    if role=='admin':p.locator('#adView button.ad-tile').filter(has_text='Matériel').wait_for()
    else:p.locator('#monoHome').wait_for()
   assert not errors,(role,w,errors)
   assert not fix.denied,(role,w,fix.denied)
   ctx.close();passed+=1;print('PASS',role,w,h,flush=True)
 br.close()
server.shutdown();print('TOTAL',passed,flush=True)
