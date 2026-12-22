// Pure rendering module: no network or production writes.
export function mountActivities(root, entries, initialMonth) {
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons={atelier:'☕ 🎨',spectacle:'🎭',crepes:'🥞',gouter:'🍪',cinema:'🍿',jeux:'🎲',generic:'🎨'};
 const valid=entries.filter(e=>/^\d{4}-\d{2}-\d{2}$/.test(e.date));
 const months=[...new Set(valid.map(e=>e.date.slice(0,7)))].sort();
 let month=months.includes(initialMonth)?initialMonth:months[0], selected=null;
 const fmt=(d,opts)=>new Date(d+'T12:00:00').toLocaleDateString('fr-FR',opts);
 function render(){
 const rows=valid.filter(e=>e.date.startsWith(month||'!')).sort((a,b)=>a.date.localeCompare(b.date));
 const entry=rows.find(e=>e.date===selected);
 root.innerHTML='<section class="sc-activities"><h2>Messages &amp; Activités</h2><select aria-label="Mois">'+months.map(m=>'<option value="'+m+'" '+(m===month?'selected':'')+'>'+esc(fmt(m+'-01',{month:'long',year:'numeric'}))+'</option>').join('')+'</select>'+(entry?'<button data-back>← Retour</button><h3>'+esc(fmt(entry.date,{weekday:'long',day:'numeric',month:'long'}))+'</h3><article class="sc-message"><h3>Message du matin</h3><p>'+esc(entry.message||'Non renseigné')+'</p></article><article class="sc-activity"><h3>Activité de l’après-midi</h3>'+(entry.image && /^assets\/activities\/[a-z0-9_-]+\.(webp|png|jpg)$/.test(entry.image)?'<img alt="" src="'+esc(entry.image)+'">':'<div class="sc-activity-icon" role="img" aria-label="Illustration de l’activité">'+(icons[entry.illustration]||icons.generic)+'</div>')+'<p>'+esc(entry.activity||'Non renseignée')+'</p></article>':'<div class="sc-date-grid">'+rows.map(e=>'<button data-date="'+e.date+'"><span>'+esc(fmt(e.date,{weekday:'long'}))+'</span><strong>'+e.date.slice(-2)+'</strong><span>'+esc(fmt(e.date,{month:'long'}))+'</span><span style="display:block;width:100%;border-top:1px solid #ffffff;padding-top:6px;font-size:.8em;font-weight:700">☀️ Matin · Message</span><span class="sc-date-message">'+esc(e.message||'Pas de message')+'</span><span style="display:block;width:100%;border-top:1px solid #b9a5ce;padding-top:6px;font-size:.8em;font-weight:700">🌤️ Après-midi · Activité</span><span aria-hidden="true">'+(icons[e.illustration]||icons.generic)+'</span><span class="sc-date-activity">'+esc(e.activity||'Pas d’activité')+'</span></button>').join('')+'</div>')+(!rows.length?'<p>Aucun contenu disponible.</p>':'')+'</section>';
 root.querySelector('select').onchange=e=>{month=e.target.value;selected=null;render()};
 root.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{selected=b.dataset.date;render()});
 const back=root.querySelector('[data-back]');if(back)back.onclick=()=>{selected=null;render()};
 }
 render();
}
