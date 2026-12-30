from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--single-process']);ctx=b.new_context(viewport={'width':390,'height':844});page=ctx.new_page();req=[]
 def route(r):
  u=r.request.url
  if u=='https://sc.local/':return r.fulfill(content_type='text/html',body='<div id="root"></div><script type="module">import {renderStatsTab} from "/js/core/stats-tab.js";renderStatsTab(document.querySelector("#root"),{API:"https://sc.local",KEY:"x",getToken:()=>"x",only:"com",canExport:true,canCommunicationReport:true,initialMonth:"2027-01"})</script>')
  if '/rest/v1/rpc/planning_programme' in u:
   req.append(r.request.post_data_json);return r.fulfill(json={'has_planning':True,'days':[{'date':'2027-01-03','message':'Leçon fictive','activity':'Activité fictive'}],'verse':'Verset fictif'})
  if '/rest/v1/' in u:return r.fulfill(json=[])
  if u.startswith('https://sc.local/'):
   f=root/u.split('https://sc.local/',1)[1].split('?',1)[0]
   if f.is_file():return r.fulfill(path=f,content_type='application/javascript')
  return r.abort()
 ctx.route('**/*',route);page.goto('https://sc.local/');page.get_by_role('button',name='PDF',exact=False).wait_for();assert 'janvier 2027' in page.locator('#root').inner_text().lower()
 with page.expect_popup() as pop: page.get_by_role('button',name='PDF',exact=False).click()
 w=pop.value;w.get_by_role('button',name='Imprimer / PDF').wait_for();assert 'Leçon fictive' in w.locator('body').inner_text();assert req[-1]['p_month']=='2027-01-01';w.evaluate('window.print=()=>window.printed=true');w.get_by_role('button',name='Imprimer / PDF').click();assert w.evaluate('window.printed');w.get_by_role('button',name='Retour',exact=False).click();assert w.is_closed() or w.url=='https://sc.local/';assert not page.is_closed();print('PDF janvier, contenu, impression manuelle, retour à la page d’origine : OK');b.close()
