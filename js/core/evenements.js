// Superchurch — core/evenements.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

$('#app').addEventListener('click', e => { let b = e.target.closest('button'); if (!b)
    return; if (b.dataset.page)
    go(b.dataset.page);
else if (b.dataset.action)
    action(b.dataset.action); });

$('#app').addEventListener('input', e => { let t = e.target; if (t.dataset.child !== undefined) {
    draft[+t.dataset.child] = t.value;
    $('#total').textContent = draft.filter(n => n.trim()).length;
} if (t.id === 'note') {
    note = t.value;
    $('#counter').textContent = words(note) + ' / 150 mots';
} });

$('#app').addEventListener('change', e => { let t = e.target; if (t.id === 'filtreMois') { filtreMois = t.value; render(); return; } if (t.id === 'filtreTheme') { filtreTheme = t.value; render(); return; } if (t.id === 'account') {
    me = members.find(m => m.name === t.value);
    draft = [''];
    note = '';
    reportStatus = 'RAS';
    statGroup = 'Tous';
    go('Accueil');
} if (t.id === 'reportStatus') {
    reportStatus = t.value;
    render();
} if (t.id === 'statMonth') {
    statMonth = t.value;
    render();
} if (t.id === 'statGroup') {
    statGroup = t.value;
    render();
} });

$('#app').addEventListener('submit', e => { e.preventDefault(); let f = e.target, d = Object.fromEntries(new FormData(f)), id = () => crypto.randomUUID?.() || String(Date.now()); switch (f.id) {
    case 'messageOfficiel':
        if (me.role !== 'Responsable') return error('Publication réservée aux responsables.');
        if (!themesMessages.includes(d.theme) || !d.title.trim() || !d.body.trim()) return error('Complète les informations.');
        if (d.url && !/^https?:\/\//i.test(d.url)) return error('Utilise un lien HTTP ou HTTPS.');
        db.messages.push({id:id(), theme:d.theme, title:d.title.trim(), body:d.body.trim(), url:d.url.trim(), author:me.name, date:iso(today.getFullYear(),today.getMonth(),today.getDate())});
        notify(members.filter(m=>m.name!==me.name).map(m=>m.name), 'Nouvelle information Superchurch : '+d.title, 'Messagerie');
        filtreMois = ''; filtreTheme = ''; msg = 'Publication enregistrée dans la démonstration.';
        break;
    case 'absence':
        if (d.to < d.from)
            return error('Vérifie les dates.');
        db.abs.push({ ...d, id: id(), person: me.name, bad: false });
        notify(bosses(me.group), 'Indisponibilité signalée par ' + me.name, 'Suivi des absences');
        tab = 'history';
        break;
    case 'exchange': {
        let s = db.services.find(s => s.id === swapId), t = s && eligible(s).find(t => t.id === d.target);
        if (!s || !t || s.person !== me.name)
            return error('Échange indisponible.');
        db.swaps.push({ id: id(), s1: s.id, s2: t.id, from: s.person, to: t.person, group: s.group, date1: s.date, date2: t.date, state: 'Proposé' });
        notify([t.person, ...bosses(s.group)], 'Nouvelle proposition d’échange', 'Échanges');
        page = 'Échanges';
        break;
    }
    case 'publish':
        if (!isAdmin())
            return;
        db.lessons.push(d);
        notify(members.map(m => m.name), 'Nouvel enseignement disponible', 'Enseignement');
        page = 'Enseignement';
        break;
    case 'verse':
        if (!isAdmin())
            return;
        db.verse = d;
        notify(members.map(m => m.name), 'Nouveau verset du mois', 'Accueil');
        page = 'Accueil';
        break;
    case 'meeting':
        if (!isAdmin())
            return;
        db.meetings.push(d);
        notify(members.map(m => m.name), 'Nouvelle réunion', 'Réunions');
        break;
    case 'document':
        if (!isAdmin())
            return;
        db.docs.push({ ...d, type: page });
        break;
    case 'assign': {
        if (!manager() || !inScope(d.group))
            return;
        let m = members.find(m => m.name === d.person);
        if (!m || (m.role !== 'Aide' && m.group !== d.group) || db.services.some(s => s.date === d.date && s.person === d.person) || db.abs.some(a => a.person === d.person && a.from <= d.date && a.to >= d.date))
            return error('Affectation incompatible avec le groupe ou la disponibilité.');
        db.services.push({ ...d, id: id() });
        notify([d.person], 'Nouveau service attribué', 'Planning');
        page = 'Planning';
        break;
    }
    case 'unexcused':
        if (!manager())
            return;
        db.abs.push({ id: id(), person: d.person, type: 'Absence sans prévenir', from: d.date, to: d.date, bad: true });
        notify([d.person, ...bosses(members.find(m => m.name === d.person).group)], 'Absence enregistrée', 'Absences');
        break;
    case 'edit': {
        let s = db.services.find(x => x.id === swapId);
        if (!manager() || !s || !inScope(s.group))
            return;
        s.actual = d.actual;
        notify([s.person, d.actual, ...bosses(s.group)], 'Service actualisé', 'Planning');
        page = 'Planning';
        break;
    }
} save(); render(); });

render();
