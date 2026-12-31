// Contrôle automatique Superchurch : empêche que l'appli se déforme à chaque modification.
// Principe du "cliquet" : les défauts existants sont comptés une fois (tools/controle-base.json) ;
// toute modification qui en AJOUTE un fait échouer le contrôle. Pour les réduire, lancer avec --maj.
import fs from 'node:fs';import path from 'node:path';import {execSync} from 'node:child_process';
const racine=process.cwd();
const liste=(dossier,ext)=>fs.existsSync(dossier)?fs.readdirSync(dossier,{recursive:true}).filter(f=>f.endsWith(ext)).map(f=>path.join(dossier,f)):[];
const css=liste('css','.css'),js=[...liste('js','.js')],html=fs.readdirSync('.').filter(f=>f.endsWith('.html'));
const lire=f=>fs.readFileSync(f,'utf8');
const AUTORISEES=new Set(['10','11','12','13','14','15','16','17','18','19','20','22']); // tailles déjà en usage (info)
const mesures={
  styles_dans_pages_html:html.reduce((n,f)=>n+(lire(f).match(/<style[\s>]/g)||[]).length,0),
  important_dans_css:css.reduce((n,f)=>n+(lire(f).match(/!important/g)||[]).length,0),
  tailles_police_en_px_fractions:css.reduce((n,f)=>n+(lire(f).match(/font-size:\s*\d+\.\d+px/g)||[]).length,0),
  largeurs_fixes_trop_grandes:css.reduce((n,f)=>n+(lire(f).match(/(?<![-\w])width:\s*(?:[4-9]\d\d|\d{4,})px/g)||[]).length,0),
};
const erreurs=[];
for(const f of js){try{execSync('node --check '+JSON.stringify(f),{stdio:'pipe'})}catch(e){erreurs.push('Erreur de code dans '+f)}}
for(const f of ['css/charte.css','CHARTE.md'])if(!fs.existsSync(f))erreurs.push('Fichier manquant : '+f);
const baseFichier='tools/controle-base.json';
if(process.argv.includes('--maj')||!fs.existsSync(baseFichier)){fs.writeFileSync(baseFichier,JSON.stringify(mesures,null,1)+'\n');console.log('Base mise à jour',mesures);}
else{const base=JSON.parse(lire(baseFichier));for(const [k,v] of Object.entries(mesures))if(v>(base[k]??0))erreurs.push(`« ${k} » a augmenté : ${base[k]} → ${v}. Corriger à la source au lieu d'ajouter.`);
 for(const [k,v] of Object.entries(mesures))if(v<(base[k]??0))console.log(`Bravo : « ${k} » a baissé (${base[k]} → ${v}). Lancer « node tools/controle-charte.mjs --maj » pour garder ce progrès.`);}
console.log('Mesures :',mesures);
if(erreurs.length){console.error('\nCONTRÔLE ÉCHOUÉ :\n- '+erreurs.join('\n- '));process.exit(1)}
console.log('Contrôle réussi.');
