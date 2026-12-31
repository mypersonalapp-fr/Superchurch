"""Robot Superchurch : ouvre l'accueil avec chaque profil (données factices) et mesure la présentation.
Échoue si : écran qui dépasse, mot coupé, vide trop grand entre le calendrier et les cases, cases de tailles différentes.
Usage : python3 tools/robot-profils.py   (captures dans tools/captures/)"""
import json,os,subprocess,sys,time,socket
from playwright.sync_api import sync_playwright
PROFILS=[('Admin',dict(first_name='Afie',last_name='Lusa',gender='F',group_code='Superchurch',role='Responsable',is_admin=True,can_plan=True,can_view_stats=True,can_export=True)),
 ('Responsable',dict(first_name='Fortunat',last_name='Test',gender='M',group_code='SK2/CK',role='Responsable',is_admin=False,can_plan=False,can_view_stats=False,can_export=False)),
 ('Monitrice',dict(first_name='Abigail',last_name='Test',gender='F',group_code='SK2/CK',role='Moniteur',is_admin=False,can_plan=False,can_view_stats=False,can_export=False)),
 ('Aide',dict(first_name='Aide',last_name='Test',gender='F',group_code='SK1',role='Aide',is_admin=False,can_plan=False,can_view_stats=False,can_export=False))]
TAILLES=[(390,844),(360,740)]
def port():
    s=socket.socket();s.bind(('',0));p=s.getsockname()[1];s.close();return p
def main():
    os.makedirs('tools/captures',exist_ok=True)
    p=port();srv=subprocess.Popen([sys.executable,'-m','http.server',str(p)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
    erreurs=[]
    try:
        with sync_playwright() as pw:
            exe='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
            nav=pw.chromium.launch(executable_path=exe,args=['--no-sandbox']) if exe else pw.chromium.launch(args=['--no-sandbox'])
            for nom,m in PROFILS:
                for w,h in TAILLES:
                    ctx=nav.new_context(viewport={'width':w,'height':h});page=ctx.new_page()
                    member=dict(id='00000000-0000-0000-0000-000000000001',active=True,notify_absences=False,phone='0600000000',email='t@t.fr',**m)
                    def route(r):
                        u=r.request.url;J=lambda o:r.fulfill(status=200,content_type='application/json',body=json.dumps(o))
                        if '/auth/v1/token' in u:return J({'access_token':'x','refresh_token':'y'})
                        if '/auth/v1/user' in u:return J({'id':'u1','email':'t@t.fr','email_confirmed_at':'2026-01-01'})
                        if '/rest/v1/members?select=id,first_name' in u:return J([member])
                        if '/rest/v1/member_personal' in u:return J([{'birth_date':'1990-01-01'}])
                        if 'supabase.co' in u:return J({} if '/rpc/' in u and 'month' not in u else [])
                        r.continue_()
                    page.route('**/*supabase.co/**',route)
                    page.add_init_script("sessionStorage.setItem('superchurch.auth.tab.v1',JSON.stringify({refresh_token:'y'}))")
                    page.goto(f'http://localhost:{p}/espace.html');page.wait_for_timeout(2500)
                    if m['is_admin']:
                        page.screenshot(path=f'tools/captures/{nom}-choix-{w}.png')
                        if page.query_selector('#chooseMember') and page.is_visible('#chooseMember'):page.click('#chooseMember');page.wait_for_timeout(1500)
                    page.screenshot(path=f'tools/captures/{nom}-{w}.png')
                    r=page.evaluate("""()=>{const q=s=>document.querySelector(s),out={};
                      out.depasse=document.documentElement.scrollWidth>window.innerWidth+1;
                      const cal=q('#homeCal'),tiles=[...document.querySelectorAll('#monoHome .mono-tile')].filter(t=>t.offsetParent&&!t.hidden);
                      out.nb=tiles.length;
                      if(cal&&tiles.length){out.vide=Math.round(tiles[0].getBoundingClientRect().top-cal.getBoundingClientRect().bottom)}
                      out.tailles=[...new Set(tiles.map(t=>Math.round(t.getBoundingClientRect().width)+'x'+Math.round(t.getBoundingClientRect().height)))];
                      out.coupes=tiles.filter(t=>{const s=t.querySelector('strong');return s&&s.scrollWidth>s.clientWidth+1}).map(t=>t.textContent.trim().slice(0,20));
                      out.horsEcran=tiles.filter(t=>{const b=t.getBoundingClientRect();return b.left<-1||b.right>window.innerWidth+1}).length;
                      return out}""")
                    pre=f'{nom} {w}px'
                    if r['nb']==0:erreurs.append(f'{pre} : aucune case affichée (accueil non chargé)')
                    if r['depasse']:erreurs.append(f'{pre} : l\'écran dépasse sur le côté')
                    if r['horsEcran']:erreurs.append(f'{pre} : {r["horsEcran"]} case(s) hors de l\'écran')
                    if r['coupes']:erreurs.append(f'{pre} : mot coupé dans {r["coupes"]}')
                    if len(r['tailles'])>1:erreurs.append(f'{pre} : cases de tailles différentes {r["tailles"]}')
                    if r.get('vide',0)>24:erreurs.append(f'{pre} : vide de {r["vide"]} px entre le calendrier et les cases (maximum 24)')
                    print(pre,r)
                    ctx.close()
            nav.close()
    finally:srv.terminate()
    if erreurs:print('\nCONTRÔLE ÉCHOUÉ :\n- '+'\n- '.join(erreurs));sys.exit(1)
    print('Robot : tous les profils sont bien présentés.')
main()
