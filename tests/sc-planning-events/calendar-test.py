from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--single-process']);ctx=b.new_context(viewport={'width':390,'height':844});page=ctx.new_page()
 def route(r):
  u=r.request.url
  if u=='https://sc.local/':return r.fulfill(content_type='text/html',body='''<meta charset="utf-8"><div id="planningMonth"></div><button id="planningPrev"></button><button id="planningNext"></button><div id="calGrid"></div><div id="myServices"></div><div><div id="fullPlanning"></div></div><script type=module>import {loadMemberPlanning} from '/js/core/member-planning.js';const req=async(path,method,data)=>{if(path.includes('member_calendar_events'))return data.p_month==='2027-01-01'?[{date:'2027-01-08',kind:'meeting',title:'Réunion des responsables fictive',time:'19:30',slot:'',audience:'leaders'}]:[];if(path.includes('planning_month'))return data.p_month==='2027-01-01'?[{service_date:'2027-01-01',slot:'morning',section:'SK1',group_code:'SK1',role:'Moniteur',first_name:'Léa',teacher:false,counter:true}]:[];return []};loadMemberPlanning(req,'x',{});</script>''')
  if '/service-swaps.js' in u:return r.fulfill(content_type='application/javascript',body='export const initServiceSwap=()=>({setOwn(){}});')
  if u.startswith('https://sc.local/'):
   f=root/u.split('https://sc.local/',1)[1].split('?',1)[0]
   if f.is_file():return r.fulfill(path=f,content_type='application/javascript')
  return r.abort()
 ctx.route('**/*',route);page.clock.install(time=__import__('datetime').datetime(2027,1,1,12));page.goto('https://sc.local/');page.locator('[data-day="2027-01-01"]').wait_for();page.locator('[data-day="2027-01-01"]').click();assert 'Léa' in page.locator('#dayDetail').inner_text();page.locator('[data-day="2027-01-08"]').click();assert '19:30' in page.locator('#dayDetail').inner_text() and 'Réunion des responsables fictive' in page.locator('#dayDetail').inner_text();assert 'Service du matin' not in page.locator('#dayDetail').inner_text();print('Calendrier : 1er janvier avec mono, 8 janvier réunion seule, pas de faux service');b.close()
