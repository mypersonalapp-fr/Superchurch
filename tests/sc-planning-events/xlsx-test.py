"""Synthetic workbook only: no user data, no network to production."""
from pathlib import Path
from datetime import datetime
import tempfile
import openpyxl
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp:
 w=openpyxl.Workbook();w.active.title='RECAP PLANNING';s=w.active;s['B2']='Verset fictif';s['C5']='Vendredi 1er janvier';s['D5']=datetime(2027,1,3);s['C8']='LEA';s['D8']='LEA';c=w.create_sheet('CONTACT');c['A2']='SUPERKIDS 1';c['A3']='MONOS';c['A4']='LEA';c['B4']='TEST';m=w.create_sheet('RÉUNIONS');m['B2']='2 janvier';m['C2']='19h : Réunion plénière';m['B3']=datetime(2027,1,8);m['C3']='20h30 : Réunion responsables';m['B4']=datetime(2027,1,15);m['C4']='18:30 Réunion SK1';m['B5']=datetime(2027,1,22);m['C5']='Réunion à confirmer';w.create_sheet('MESSAGE');w.create_sheet('ACTIVITES');w.save(Path(tmp)/'nominative.xlsx');s['C8']='TOUS LES MONOS';w.save(Path(tmp)/'collective.xlsx')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--single-process']);page=b.new_page();page.set_content('<input type=file id=f>');page.add_script_tag(path=root/'js/pages/planning-xlsx.js')
  for filename in ['nominative.xlsx','collective.xlsx']:
   page.locator('#f').set_input_files(Path(tmp)/filename);r=page.evaluate('async()=>await readPlanningWorkbook(document.querySelector("#f").files[0])');assert r['dates']==['2027-01-01','2027-01-03'];assert len(r['programmeRows'])==4;assert [x['audience'] for x in r['programmeRows']]==['Plénière','Responsables','Groupe',''];assert [x['time'] for x in r['programmeRows']]==['19:00','20:30','18:30',''];assert len(r['teams']['2027-01-03|0|1'])==1
   if filename.startswith('nominative'):assert len(r['teams']['2027-01-01|0|1'])==1 and not r['collectiveEvents']
   else:assert len(r['collectiveEvents'])==1 and not r['teams']['2027-01-01|0|1']
  b.close()
 print('2 fichiers XLSX : vendredi nominatif et collectif, dimanches, 4 réunions et heure/public exacts')
