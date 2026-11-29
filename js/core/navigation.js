// Superchurch — core/navigation.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

function content() { switch (page) {
    case 'Accueil': return home();
    case 'Messagerie': return messagerie();
    case 'Planning': return planning();
    case 'Absences': return absences();
    case 'Enseignement': return teaching();
    case 'Effectif du dimanche': return attendance();
    case 'Échanger': return exchange();
    case 'Échanges': return exchanges();
    case 'Mon espace': return '<h1>Mon espace 📁</h1>' + link('📜', 'Règlement intérieur', 'Document officiel') + link('📝', 'Comptes rendus', 'Archives des réunions') + link('👥', 'Toute l’équipe', 'Prénoms, noms, téléphones, e-mails et groupes');
    case 'Toute l’équipe': return annuaire();
    case 'Règlement intérieur':
    case 'Comptes rendus': return `<h1>${page}</h1>` + (db.docs.filter(d => d.type === page).map(d => card(`<h3>${esc(d.title)}</h3><p style="white-space:pre-wrap">${esc(d.body)}</p>`)).join('') || card('Document officiel à déposer.')) + (isAdmin() ? card(form('document', `<label>Titre</label><input name="title" required><label>Texte</label><textarea name="body" required></textarea>`)) : '');
    case 'Profil': return `<h1>Mon profil</h1>` + card(`<div style="font-size:52px;text-align:center">👤</div><h2>${esc(me.name)}</h2><p>${esc(me.role)} · ${esc(me.group)}</p><label>Changer de compte fictif (démo uniquement)</label><select id="account">${members.map(m => `<option ${me.name === m.name ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>`) + (manager() ? link('📋', 'Bilans des services', 'Carnets transmis') + link('📊', 'Statistiques', 'Aperçu et exports selon droits') + link('🗓️', 'Suivi des absences', 'Déclarations et absences injustifiées') : '') + (isAdmin() ? link('⭐', 'Verset', 'Modifier le verset du mois') : '');
    case 'Bilans des services': return manager() ? balances() : card('Accès réservé.');
    case 'Statistiques': return manager() ? stats() : card('Accès réservé.');
    case 'Notifications': return '<h1>Notifications 🔔</h1>' + (notifs().slice().reverse().map(n => card(`<p>${esc(n.text)}</p>${btn('Consulter', 'page:' + n.page, 'back')}`)).join('') || card('Aucune notification.'));
    case 'Réunions': return '<h1>Réunions 🤝</h1>' + db.meetings.map(m => card(`<h2>${esc(m.title)}</h2><p>${fmt(m.date)} · ${esc(m.time)} · ${esc(m.place)}</p>`)).join('') + (isAdmin() ? card(form('meeting', '<label>Titre</label><input name="title" required><label>Date</label><input name="date" type="date" required><label>Heure</label><input name="time" type="time" required><label>Lieu</label><input name="place" required>')) : '');
    case 'Publication': return isAdmin() ? '<h1>Nouvel enseignement</h1>' + card(form('publish', '<label>Date</label><input name="date" type="date" required><label>Titre</label><input name="title" required><label>Passage biblique</label><input name="verse" required><label>Message</label><textarea name="body" required></textarea>')) : card('Accès réservé.');
    case 'Verset': return isAdmin() ? '<h1>Verset du mois</h1>' + card(form('verse', `<label>Verset</label><textarea name="text" required>${esc(db.verse.text)}</textarea><label>Référence</label><input name="ref" required value="${esc(db.verse.ref)}">`)) : card('Accès réservé.');
    case 'Affectation': return manager() ? '<h1>Attribuer un service</h1>' + card(form('assign', `<label>Date</label><input type="date" name="date" required><label>Groupe</label><select name="group">${opts(isAdmin() ? groupes.map(g => g.code) : [me.group])}</select><label>Membre</label><select name="person">${opts(members.filter(m => m.role !== 'Administrateur').map(m => m.name))}</select>`)) : card('Accès réservé.');
    case 'Suivi des absences': return manager() ? '<h1>Suivi des absences</h1>' + db.abs.filter(a => isAdmin() || members.find(m => m.name === a.person)?.group === me.group).map(a => card(`<h3>${esc(a.person)}</h3><p>${fmt(a.from)} – ${fmt(a.to)}</p>${status(a.bad ? 'bad' : 'warn', a.type)}`)).join('') + card(form('unexcused', `<h2>Absence sans prévenir</h2><label>Personne</label><select name="person">${opts(members.filter(m => m.role !== 'Administrateur' && (isAdmin() || m.group === me.group)).map(m => m.name))}</select><label>Date</label><input type="date" name="date" required>`)) : card('Accès réservé.');
    case 'Modifier': {
        let s = db.services.find(x => x.id === swapId);
        return manager() && s && inScope(s.group) ? '<h1>Modifier le service</h1>' + card(form('edit', `<p>${fmt(s.date)} · ${esc(s.group)} · Initialement ${esc(s.person)}</p><label>Personne ayant assuré le service</label><select name="actual">${opts(members.filter(m => m.group === s.group || m.role === 'Aide').map(m => m.name))}</select>`)) : card('Accès réservé.');
    }
    default: return card('Page indisponible.');
} }

const nav = [['🏠', 'Accueil'], ['📅', 'Planning'], ['📖', 'Enseignement'], ['🌴', 'Absences'], ['📁', 'Mon espace']];

function render() { let unread = notifs().filter(n => !n.read).length; $('#app').classList.toggle('is-home', page === 'Accueil'); $('#app').innerHTML = `<header><button class="top" data-page="Profil" aria-label="Profil">👤</button><img src="assets/logo.svg" alt="Superchurch"><button class="top" data-page="Notifications" aria-label="Notifications">🔔${unread ? `<span class="bubble">${unread}</span>` : ''}</button></header><div class="demo">VERSION DE TEST • DONNÉES FICTIVES UNIQUEMENT</div><main>${nav.some(n => n[1] === page) ? '' : btn('‹ Retour', 'back', 'back')}${msg ? card(esc(msg), 'green') : ''}${content()}</main><nav class="nav">${nav.map(([i, n]) => `<button data-page="${n}" class="${n === page ? 'active' : ''}"><span>${i}</span>${n}</button>`).join('')}</nav>`; }

// Annuaire : les vrais contacts seront fournis par la base privée.
function annuaire() {
    const equipe = members.filter(m => m.role !== 'Administrateur');
    const sections = [...groupes];
    const nonClasses = equipe.filter(m => !groupes.some(g => g.code === m.group));
    if (nonClasses.length) sections.push({code:'À classer',age:'Affectation à confirmer',couleur:'#f5e5d6'});
    return '<h1>Toute l’équipe</h1><p class="sub">Choisis un groupe pour consulter ses contacts.</p><p class="sub"><span class="aide-dot" aria-hidden="true"></span> Moniteur aide · <span aria-hidden="true">👩‍⚖️</span> Responsable</p><div class="directory">' +
        sections.map(g => {
            const liste = (g.code === 'À classer' ? nonClasses : equipe.filter(m => m.group === g.code))
                .slice().sort((a,b) => a.name.localeCompare(b.name,'fr',{sensitivity:'base'}) || String(a.lastName || '').localeCompare(String(b.lastName || ''),'fr',{sensitivity:'base'}));
            return `<details class="directory-group" style="--group-color:${g.couleur}">
                <summary><span><strong>${esc(g.code)}</strong><small>${esc(g.age)}</small></span><span class="directory-count">${liste.length}</span></summary>
                <div class="directory-people">${liste.length ? liste.map(m => {
                    const numero = String(m.phone || '').trim();
                    const lien = numero.replace(/[ .()\-]/g,'');
                    const valide = /^\+?\d{7,15}$/.test(lien);
                    const email = String(m.email || '').trim();
                    const emailValide = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email);
                    return `<div class="directory-person"><strong class="${m.role === 'Responsable' ? 'directory-responsable' : 'directory-member'}">${esc([m.name, m.lastName].filter(Boolean).join(" "))}${m.role === 'Responsable' ? ' <span role="img" aria-label="Responsable" title="Responsable">👩‍⚖️</span>' : ''}${m.role === 'Aide' ? ' <span class="aide-dot" role="img" aria-label="Moniteur aide" title="Moniteur aide"></span>' : ''}</strong>
                    ${valide ? `<a class="directory-number" href="tel:${esc(lien)}">${esc(numero)}</a>
                    <div class="directory-actions"><a href="tel:${esc(lien)}">☎ Appeler</a><a href="sms:${esc(lien)}">💬 SMS</a></div>` : '<small>Numéro à renseigner</small>'}
                    ${emailValide ? `<a class="directory-number" style="overflow-wrap:anywhere" href="mailto:${esc(encodeURIComponent(email))}">✉️ ${esc(email)}</a>` : '<p class="sub">✉️ Adresse mail à renseigner</p>'}</div>`;
                }).join('') : '<p class="sub">Aucun membre affecté dans la démonstration.</p>'}</div></details>`;
        }).join('') + '</div>';
}
