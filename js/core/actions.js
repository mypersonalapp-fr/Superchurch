// Superchurch — core/actions.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

function download(name, data, type) { let u = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }

function action(a) { let [op, ...rest] = a.split(':'), v = rest.join(':'); switch (op) {
    case 'page': return go(v);
    case 'planning': return go('Planning');
    case 'back': return go(['Bilans des services', 'Statistiques', 'Suivi des absences', 'Verset'].includes(page) ? 'Profil' : ['Échanger', 'Échanges', 'Modifier', 'Affectation', 'Réunions'].includes(page) ? 'Planning' : ['Règlement intérieur', 'Comptes rendus', 'Toute l’équipe'].includes(page) ? 'Mon espace' : 'Accueil');
    case 'scope':
        scope = v;
        break;
    case 'month': {
        let d = new Date(year, month + Number(v), 1);
        year = d.getFullYear();
        month = d.getMonth();
        day = 1;
        break;
    }
    case 'day':
        day = +v;
        break;
    case 'tab':
        tab = v;
        break;
    case 'cancel':
        db.abs = db.abs.filter(x => x.id !== v || x.bad || x.person !== me.name);
        break;
    case 'lesson':
        lesson = +v;
        break;
    case 'bookback':
        lesson = null;
        break;
    case 'swap':
        swapId = v;
        return go('Échanger');
    case 'edit':
        swapId = v;
        return go('Modifier');
    case 'addchild':
        draft.push('');
        break;
    case 'removechild':
        draft.splice(+v, 1);
        break;
    case 'report': {
        let s = db.services.find(x => x.id === v && x.person === me.name);
        if (!s)
            return error('Service indisponible.');
        if (reportStatus === 'Compliqué' && (!note.trim() || words(note) > 150))
            return error('Commentaire obligatoire, 150 mots maximum.');
        if (db.reports.some(r => r.date === s.date && r.group === s.group))
            return error('Un carnet existe déjà pour ce groupe et ce dimanche.');
        db.reports.push({ date: s.date, group: s.group, author: me.name, names: draft.map(n => n.trim()).filter(Boolean), status: reportStatus, note: reportStatus === 'Compliqué' ? note : '' });
        notify(bosses(s.group), 'Nouveau bilan reçu · ' + s.group, 'Bilans des services');
        draft = [''];
        note = '';
        reportStatus = 'RAS';
        save();
        go('Accueil');
        msg = 'Bilan enregistré dans la démonstration.';
        break;
    }
    case 'accept':
    case 'reject':
    case 'approve': {
        let x = db.swaps.find(x => x.id === v);
        if (!x)
            return;
        if (op === 'accept' && x.state === 'Proposé' && x.to === me.name)
            x.state = 'Accepté';
        else if (op === 'reject' && ((x.to === me.name && x.state === 'Proposé') || (manager() && inScope(x.group) && x.state === 'Accepté')))
            x.state = 'Refusé';
        else if (op === 'approve' && manager() && inScope(x.group) && x.state === 'Accepté') {
            let s = db.services.find(s => s.id === x.s1), t = db.services.find(s => s.id === x.s2);
            if (!s || !t || s.person !== x.from || t.person !== x.to || !eligible(s).some(e => e.id === t.id)) {
                msg = 'Échange devenu impossible. Planning inchangé.';
                break;
            }
            [s.person, t.person] = [t.person, s.person];
            x.state = 'Confirmé';
        }
        else
            return;
        notify([x.from, x.to, ...bosses(x.group)], 'Échange : ' + x.state, 'Échanges');
        break;
    }
    case 'csv':
        if (manager() && canExport())
            download('superchurch-statistiques.csv', 'Date;Groupe;Effectif;Bilan\n' + rows().map(r => [r.date, r.group, r.names.length, r.status].join(';')).join('\n'), 'text/csv;charset=utf-8');
        return;
    case 'print':
        if (manager() && canExport())
            window.print();
        return;
    case 'png':
        if (manager() && canExport()) {
            let r = rows(), c = document.createElement('canvas');
            c.width = 900;
            c.height = 100 + r.length * 60;
            let ctx = c.getContext('2d');
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.fillStyle = '#25264b';
            ctx.font = 'bold 25px sans-serif';
            ctx.fillText('Superchurch – Effectifs', 25, 40);
            let max = Math.max(1, ...r.map(x => x.names.length));
            r.forEach((x, i) => { let y = 80 + i * 60; ctx.font = '17px sans-serif'; ctx.fillStyle = '#25264b'; ctx.fillText(x.date + ' · ' + x.group + ' : ' + x.names.length, 25, y); ctx.fillStyle = '#a5c975'; ctx.fillRect(25, y + 8, 800 * x.names.length / max, 18); });
            let l = document.createElement('a');
            l.href = c.toDataURL();
            l.download = 'superchurch-effectifs.png';
            l.click();
        }
        return;
} save(); render(); }
