"""Robot Superchurch : ouvre CHAQUE écran avec chaque profil (données factices) et mesure la présentation.
Échoue si : écran qui dépasse sur le côté, élément hors de l'écran, mot coupé, police trop grosse (> 24 px),
cases de l'accueil de tailles différentes, vide de plus de 24 px entre le calendrier et les cases.
Usage : python3 tools/robot-profils.py   (captures dans tools/captures/)"""
import json,os,subprocess,sys,time,socket,re
from playwright.sync_api import sync_playwright
G=dict(is_admin=False,can_plan=False,can_view_stats=False,can_export=False)
PROFILS=[('Admin',dict(first_name='Afie',last_name='Lusa',gender='F',group_code='Superchurch',role='Responsable',**{**G,'is_admin':True,'can_plan':True,'can_view_stats':True,'can_export':True})),
 ('Responsable',dict(first_name='Fortunat',last_name='Test',gender='M',group_code='SK2/CK',role='Responsable',**G)),
 ('Monitrice',dict(first_name='Abigail',last_name='Test',gender='F',group_code='SK2/CK',role='Moniteur',**G)),
 ('Aide',dict(first_name='Aide',last_name='Test',gender='F',group_code='SK1',role='Aide',**G))]
# Téléphones courants en portrait, du plus petit au plus grand (largeur x hauteur en px).
PORTRAIT=[(320,568),(360,640),(375,667),(390,844),(412,915),(430,932)]
# Téléphones couchés (paysage) et tablettes (portrait et paysage).
PAYSAGE=[(568,320),(667,375),(844,390),(932,430)]
TABLETTES=[(768,1024),(820,1180),(1024,768),(1180,820)]
_seul=os.environ.get('ROBOT_SEULEMENT','')
TAILLES=(PORTRAIT if 'portrait' in _seul or not _seul else [])+(PAYSAGE if 'paysage' in _seul or not _seul else [])+(TABLETTES if 'tablette' in _seul or not _seul else [])
INTERIEURS=(320,390,430,667,844,768,1024)  # écrans à l'intérieur des rubriques : petit, moyen, grand, paysage, tablette
MESURE="""()=>{const out={},W=window.innerWidth;
 out.depasse=document.documentElement.scrollWidth>W+1;
 const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.visibility!=='hidden'&&c.display!=='none'&&e.offsetParent!==null};
 const feuilles=[...document.querySelectorAll('body *')].filter(e=>vis(e)&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()));
 out.horsEcran=feuilles.filter(e=>{if(e.closest('[aria-hidden=true],.sr-only,select,option'))return false;const r=e.getBoundingClientRect();return r.left<-2||r.right>W+2}).map(e=>e.textContent.trim().slice(0,25)).slice(0,5);
 out.coupes=feuilles.filter(e=>{const c=getComputedStyle(e);return(c.overflow!=='visible'||c.overflowX!=='visible'||c.textOverflow==='ellipsis')&&e.scrollWidth>e.clientWidth+2&&e.clientWidth>0&&!e.matches('input,textarea,select,option,pre,code')&&c.overflowX!=='auto'&&c.overflowX!=='scroll'}).map(e=>e.textContent.trim().slice(0,25)).slice(0,5);
 out.grosses=[...new Set(feuilles.filter(e=>parseFloat(getComputedStyle(e).fontSize)>24&&e.textContent.trim().length>2&&!e.closest('h1,.app-head,.mono-hero,#greeting,.sc-logo')).map(e=>e.textContent.trim().slice(0,20)))].slice(0,5);
 return out}"""
ACCUEIL="""()=>{const cal=document.querySelector('#homeCal'),tiles=[...document.querySelectorAll('#monoHome .mono-tile')].filter(t=>t.offsetParent&&!t.hidden);
 const o={nb:tiles.length};if(cal&&tiles.length)o.vide=Math.round(tiles[0].getBoundingClientRect().top-cal.getBoundingClientRect().bottom);
 o.tailles=[...new Set(tiles.map(t=>Math.round(t.getBoundingClientRect().width)+'x'+Math.round(t.getBoundingClientRect().height)))];return o}"""

def port():
    s=socket.socket();s.bind(('',0));p=s.getsockname()[1];s.close();return p
def stub(page,member):
    def route(r):
        u=r.request.url;J=lambda o:r.fulfill(status=200,content_type='application/json',body=json.dumps(o))
        if '/auth/v1/token' in u:return J({'access_token':'x','refresh_token':'y'})
        if '/auth/v1/user' in u:return J({'id':'u1','email':'t@t.fr','email_confirmed_at':'2026-01-01'})
        if '/rest/v1/members?select=id,first_name' in u:return J([member])
        if '/rest/v1/member_personal' in u:return J([{'birth_date':'1990-01-01'}])
        return J({} if '/rpc/' in u else [])
    page.route('**/*supabase.co/**',route)
    page.add_init_script("sessionStorage.setItem('superchurch.auth.tab.v1',JSON.stringify({refresh_token:'y'}))")
def juger(pre,r,erreurs):
    if r['depasse']:erreurs.append(f"{pre} : l'écran dépasse sur le côté")
    if r['horsEcran']:erreurs.append(f"{pre} : élément hors de l'écran {r['horsEcran']}")
    if r['coupes']:erreurs.append(f"{pre} : mot coupé {r['coupes']}")
    if r['grosses']:erreurs.append(f"{pre} : police trop grosse {r['grosses']}")
def ouvrir(page,port_,member,espace,w):
    page.goto(f'http://localhost:{port_}/espace.html');page.wait_for_timeout(1800)
    if member['is_admin']:
        sel='#chooseAdmin' if espace=='admin' else '#chooseMember'
        if page.query_selector(sel) and page.is_visible(sel):page.click(sel);page.wait_for_timeout(1200)
def main():
    os.makedirs('tools/captures',exist_ok=True)
    p=port();srv=subprocess.Popen([sys.executable,'-m','http.server',str(p)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
    erreurs=[];ecrans=0
    try:
        with sync_playwright() as pw:
            exe='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
            nav=pw.chromium.launch(executable_path=exe,args=['--no-sandbox']) if exe else pw.chromium.launch(args=['--no-sandbox'])
            for nom,m in PROFILS:
                member=dict(id='00000000-0000-0000-0000-000000000001',active=True,notify_absences=False,phone='0600000000',email='t@t.fr',**m)
                for w,h in TAILLES:
                    ctx=nav.new_context(viewport={'width':w,'height':h});page=ctx.new_page();stub(page,member)
                    ouvrir(page,p,member,'membre',w);ecrans+=1
                    page.screenshot(path=f'tools/captures/{nom}-accueil-{w}.png')
                    r=page.evaluate(MESURE);a=page.evaluate(ACCUEIL);pre=f'{nom} {w}px accueil'
                    if a['nb']==0:erreurs.append(f'{pre} : aucune case affichée (accueil non chargé)')
                    if len(a['tailles'])>1:erreurs.append(f"{pre} : cases de tailles différentes {a['tailles']}")
                    if a.get('vide',0)>24:erreurs.append(f"{pre} : vide de {a['vide']} px entre le calendrier et les cases (maximum 24)")
                    juger(pre,r,erreurs)
                    ouvertures=page.evaluate("()=>[...new Set([...document.querySelectorAll('[data-open]')].filter(t=>t.offsetParent&&!t.hidden&&!t.disabled).map(t=>t.dataset.open))]")
                    print(pre,a,len(ouvertures),'écrans')
                    if w in INTERIEURS:
                        for o in ouvertures:
                            ouvrir(page,p,member,'membre',w)
                            cible=page.query_selector(f'#monoHome [data-open="{o}"], #memberArea [data-open="{o}"]')
                            if not cible or not cible.is_visible():continue
                            cible.click();page.wait_for_timeout(900);ecrans+=1
                            page.screenshot(path=f'tools/captures/{nom}-{o}-{w}.png')
                            juger(f'{nom} {w}px écran « {o} »',page.evaluate(MESURE),erreurs)
                    if m['is_admin'] and w in INTERIEURS:
                        ouvrir(page,p,member,'admin',w)
                        tuiles=page.evaluate("()=>[...document.querySelectorAll('#adView .ad-tile')].filter(t=>t.offsetParent&&!t.hidden).map((t,i)=>i)")
                        for i in tuiles:
                            ouvrir(page,p,member,'admin',w)
                            ts=[t for t in page.query_selector_all('#adView .ad-tile') if t.is_visible()]
                            if i>=len(ts):continue
                            ts[i].click();page.wait_for_timeout(900);ecrans+=1
                            page.screenshot(path=f'tools/captures/{nom}-admin{i}-{w}.png')
                            juger(f'{nom} {w}px administration case {i+1}',page.evaluate(MESURE),erreurs)
                    ctx.close()
            ctx=nav.new_context(viewport={'width':390,'height':844});page=ctx.new_page();page.route('**/*supabase.co/**',lambda r:r.fulfill(status=200,content_type='application/json',body='[]'))
            page.goto(f'http://localhost:{p}/planning-atelier.html');page.wait_for_timeout(1500);ecrans+=1
            page.screenshot(path='tools/captures/Studio-390.png');juger('Planning Studio 390px',page.evaluate(MESURE),erreurs)
            nav.close()
    finally:srv.terminate()
    print(f'{ecrans} écrans contrôlés.')
    if erreurs:print('\nCONTRÔLE ÉCHOUÉ :\n- '+'\n- '.join(erreurs));sys.exit(1)
    print('Robot : tous les écrans sont bien présentés.')
main()
