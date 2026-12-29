"""Actual TEST entrypoint, simulated API only. Stats general hub not reduced to finance on effectif errors."""
from pathlib import Path
src=Path(__file__).with_name('sc-material-browser.py').read_text()
exec(src[:src.index('sizes=[')])
class StatsFixture(Fixture):
 def __init__(self,role,fail=False):
  super().__init__('mono' if role=='abigail' else role)
  self.stats_role=role;self.fail=fail
  if role=='abigail':self.person.update(first_name='Abigaïl',can_view_stats=True,can_export=True)
 def route(self,route):
  req=route.request;u=urlparse(req.url)
  if u.hostname==test_host:
   headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS,DELETE'}
   def out(data,status=200):route.fulfill(status=status,headers=headers,content_type='application/json',body=json.dumps(data,ensure_ascii=False))
   if req.method=='OPTIONS':out({});return
   if u.path.endswith('/effectif_can_manage'):
    out(self.stats_role in ('admin','controller','abigail'));return
   if u.path.endswith('/effectif_stats_overview') or u.path.endswith('/effectif_admin_overview'):
    if self.stats_role not in ('admin','controller','abigail'):out({'message':'forbidden'},403);return
    out({'attendance':2,'unique_children':2,'girls':1,'boys':1,'new_children':0,'absences':0,'unknown_identity':0,'unknown_slot':0,'trend':[]});return
   if u.path.endswith('/effectif_stats_allergies'):
    if self.stats_role not in ('admin','controller','abigail'):out({'message':'forbidden'},403);return
    out([{'child_name':'Lina fictive','section':'SK1','allergens':['Lait']}]);return
   if u.path.endswith('/sunday_reports'):
    if self.fail:out({'message':'indisponible'},503);return
    out([]);return
  return super().route(route)
common={'ov','enf','eff','eq','al','ga','ex'}
count=0
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for w,h in [(320,568),(428,926),(768,1024)]:
  for role,mode,expected,fail in [('admin','member',common|{'mat'},False),('controller','member',common|{'mat'},False),('abigail','member',common,False),('manager','member',set(),False),('mono','member',set(),False),('admin','member',common|{'mat'},True)]:
   fix=StatsFixture(role,fail);ctx=br.new_context(viewport={'width':w,'height':h},is_mobile=w<600,has_touch=True,device_scale_factor=1,timezone_id='Europe/Paris',locale='fr-FR',service_workers='block',accept_downloads=True)
   ctx.route('**/*',fix.route);p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.set_default_timeout(10000)
   p.add_init_script("sessionStorage.setItem('superchurch.auth.tab.v1.test',JSON.stringify({refresh_token:'synthetic-only'}));sessionStorage.setItem('sc.mode.test','"+mode+"');")
   p.goto(base+'/espace.html',wait_until='domcontentloaded')
   if mode=='admin':p.locator('#adView .ad-menu-cards').wait_for();p.locator('#adView').get_by_text('Statistiques',exact=True).click()
   else:
    p.locator('#monoHome').wait_for()
    if not expected:
     assert p.locator('#statsTile').is_hidden();ctx.close();count+=1;print('PASS',role,w,h,flush=True);continue
    p.locator('#statsTile').click()
   p.locator('.st-hub-tiles').wait_for();p.wait_for_timeout(250)
   assert set(p.locator('[data-stats-page]').evaluate_all('(xs)=>xs.map(x=>x.dataset.statsPage)'))==expected
   assert p.locator('.sp-stats-box').count()==0
   assert p.locator('.st-hub-tile').evaluate_all("(xs)=>xs.every(x=>getComputedStyle(x).textAlign==='center'&&getComputedStyle(x).justifyContent==='center'&&getComputedStyle(x).alignItems==='center'&&[...x.querySelectorAll('strong,small')].every(e=>getComputedStyle(e).textAlign==='center'))")
   if fail:p.get_by_text('Les données d’effectifs sont temporairement indisponibles.').wait_for()
   else:
    p.locator('[data-stats-page=eff]').click();p.locator('.st-ef-kpi').first.wait_for();assert p.locator('.st-ef-kpi').count()==6;p.locator('.st-back').click();p.locator('[data-stats-page=ga]').click();p.locator('.st-head').get_by_text('Allergies',exact=True).wait_for();p.locator('.st-tile').filter(has_text='Lait').click();p.get_by_text('Lina fictive',exact=True).wait_for();p.locator('.st-back').click();p.locator('.st-back').click()
   if 'mat' in expected:
    p.locator('[data-stats-page=mat]').click();p.get_by_text('Rapports de dépenses',exact=False).first.wait_for();p.locator('.st-back').first.click();p.locator('.st-hub-tiles').wait_for()
   if role=='admin' and not fail:
    p.locator('#view-stats > button.mono-back').click();p.locator('#counterTile').click();p.locator('#cntRoot .eff-dashboard-grid').first.wait_for()
    st=p.locator('#cntRoot .eff-tile').filter(has=p.get_by_text('Statistiques',exact=True));assert st.count()==1
    assert p.locator('#cntRoot .eff-tile').filter(has_text='Export Excel').count()==1
    st.click();p.get_by_text('Présences cumulées',exact=True).wait_for()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errors,errors
   ctx.close();count+=1;print('PASS',role,mode,w,h,'failure' if fail else '',flush=True)
 br.close()
print('TOTAL',count)
server.shutdown()
