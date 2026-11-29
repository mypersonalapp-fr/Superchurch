// Fil d'informations officiel : lecture pour tous, publication par les responsables.
'use strict';
const themesMessages = ['Organisation', 'Planning et services', 'Enseignements', 'Réunions', 'Ressources utiles', 'Autres informations'];
let filtreMois = '', filtreTheme = '';
function messagerie() {
    const messages = [...db.messages].sort((a,b) => b.date.localeCompare(a.date));
    const mois = [...new Set(messages.map(m => m.date.slice(0,7)))];
    const visibles = messages.filter(m => (!filtreMois || m.date.startsWith(filtreMois)) && (!filtreTheme || m.theme === filtreTheme));
    return '<h1>Messagerie Superchurch 💌</h1><p class="sub">Les informations officielles de notre équipe.</p>' +
        (me.role === 'Responsable' ? card(form('messageOfficiel', `<h2>Nouvelle publication</h2><label>Thématique</label><select name="theme">${opts(themesMessages)}</select><label>Titre</label><input name="title" required maxlength="120"><label>Message</label><textarea name="body" required></textarea><label>Lien utile (facultatif)</label><input name="url" type="url" placeholder="https://…">`), 'purple') : '') +
        card(`<label>Mois</label><select id="filtreMois"><option value="">Tous les mois</option>${mois.map(m=>`<option value="${esc(m)}" ${m===filtreMois?'selected':''}>${esc(new Date(m+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))}</option>`).join('')}</select><label>Thématique</label><select id="filtreTheme"><option value="">Toutes les thématiques</option>${themesMessages.map(t=>`<option ${t===filtreTheme?'selected':''}>${esc(t)}</option>`).join('')}</select>`) +
        ([...new Set(visibles.map(m=>m.date.slice(0,7)))].map(mois => `<h2>${esc(new Date(mois+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))}</h2>` + themesMessages.map(theme => {
            const liste = visibles.filter(m=>m.date.startsWith(mois)&&m.theme===theme);
            return liste.length ? `<h3>${esc(theme)}</h3>` + liste.map(m=>card(`<span class="tag">${esc(fmt(m.date))} · ${esc(m.author)}</span><h2>${esc(m.title)}</h2><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.body)}</p>${m.url && /^https?:\/\//i.test(m.url)?`<a style="overflow-wrap:anywhere" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">Ouvrir le lien utile ↗</a>`:''}`)).join('') : '';
        }).join('')).join('') || card('Aucune publication pour cette sélection.'));
}
