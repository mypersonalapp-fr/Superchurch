// Superchurch — core/etat.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, fmt = s => new Date(s + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), today = new Date(), group = 'SK1';

// Référentiel officiel des groupes, dans l'ordre souhaité.
const groupes = [
    { code:'BBZ', age:'3–5 ans', couleur:'#ffe8a0' },
    { code:'SK1', age:'6–7 ans', couleur:'#dcebf9' },
    { code:'SK2', age:'8–9 ans', couleur:'#e0efca' },
    { code:'CK', age:'10–11 ans', couleur:'#fce1cb' },
    { code:'TTF', age:'12–13 ans', couleur:'#f9ddeb' },
    { code:'TTG', age:'12–13 ans', couleur:'#e8dff8' }
];
let db;

const seed = () => ({ abs: [{ id: 'a1', person: 'Sarah', type: 'Vacances', from: '2026-11-15', to: '2026-11-15', bad: false }, { id: 'a2', person: 'Sarah', type: 'Absence sans prévenir', from: '2026-11-29', to: '2026-11-29', bad: true }], services: [{ id: 's0', date: '2026-11-29', group, person: 'Sarah', actual: 'Eva' }, { id: 's1', date: '2026-12-06', group, person: 'Sarah' }, { id: 's2', date: '2026-12-13', group, person: 'Eva' }, { id: 's3', date: '2026-12-20', group, person: 'Sarah' }, { id: 's4', date: '2026-12-27', group, person: 'Eva' }, { id: 's5', date: '2026-12-06', group: 'BBZ', person: 'Esther' }, { id: 's6', date: '2026-12-06', group, person: 'David' }, { id: 's7', date: '2026-12-13', group: 'BBZ', person: 'Thomas' }], swaps: [], reports: [], notifs: [{ to: 'Sarah', text: 'Le planning de décembre est disponible.', page: 'Planning', read: false }], lessons: [{ date: '2026-12-06', title: 'Je prends soin de la maison de Dieu', verse: 'Exode 3:5', body: 'Exemple de présentation : le contenu officiel sera déposé par Superchurch.' }], verse: { text: 'Que tout ce que vous faites se fasse avec amour.', ref: '1 Corinthiens 16:14' }, meetings: [{ date: '2026-12-12', time: '14:00', title: 'Réunion de toute la Superchurch', place: 'À préciser' }], docs: [] });

try {
    db = JSON.parse(localStorage.getItem('superchurch-demo-v1')) || seed();
}
catch {
    db = seed();
}

// Migration locale : conserve les données des versions précédentes.
if (!Array.isArray(db.messages)) db.messages = [];
// Migration des affectations fictives précédentes. Les anciennes catégories
// ambiguës restent à reclasser manuellement, sans inventer d'affectation.
const ancienGroupe = {'3–5 ans':'BBZ','6–8 ans':'SK1','9–11 ans':'À classer','12–15 ans':'À classer'};
for (const collection of [db.services, db.reports, db.swaps]) {
    for (const item of collection || []) {
        if (ancienGroupe[item.group]) item.group = ancienGroupe[item.group];
    }
}

const save = () => { try {
    localStorage.setItem('superchurch-demo-v1', JSON.stringify(db));
}
catch { } };

const members = [{ name: 'Sarah', role: 'Monitrice', group }, { name: 'Eva', role: 'Monitrice', group }, { name: 'Esther', role: 'Responsable', group: 'BBZ' }, { name: 'Julie', role: 'Responsable', group }, { name: 'David', role: 'Aide', group: 'Mobile' }, { name: 'Thomas', role: 'Aide', group: 'Mobile' }, { name: 'Admin', role: 'Administrateur', group: 'Tous' }];

let me = members[0], page = 'Accueil', year = 2026, month = 11, day = 6, tab = 'new', scope = 'personal', lesson = null, swapId = '', draft = [''], reportStatus = 'RAS', note = '', statMonth = '2026-12', statGroup = 'Tous', msg = '';

const isAdmin = () => me.role === 'Administrateur', manager = () => isAdmin() || me.role === 'Responsable', inScope = g => isAdmin() || g === me.group, canExport = () => isAdmin() || me.name === 'Julie', myAbs = () => db.abs.filter(a => a.person === me.name), key = () => iso(year, month, day), notifs = () => db.notifs.filter(n => n.to === me.name), notify = (to, text, page) => { for (const t of new Set(to))
    db.notifs.push({ to: t, text, page, read: false }); }, bosses = g => members.filter(m => m.role === 'Responsable' && m.group === g || m.role === 'Administrateur').map(m => m.name), card = (body, cl = '') => `<div class="card ${cl}">${body}</div>`, btn = (text, action, cl = 'btn') => `<button class="${cl}" data-action="${esc(action)}">${esc(text)}</button>`, link = (icon, title, sub, target = title, cl = '') => `<button class="list ${cl}" data-page="${esc(target)}"><span class="ico">${icon}</span><span class="fill"><strong>${esc(title)}</strong><span class="sub">${esc(sub)}</span></span><b>›</b></button>`, status = (s, t) => `<span class="status ${s}">${esc(t)}</span>`, opts = (arr) => arr.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join(''), form = (id, html) => `<form id="${id}">${html}<button class="btn" type="submit">Valider</button><p class="error" id="err"></p></form>`, error = t => { if ($('#err'))
    $('#err').textContent = t; }, go = p => { page = p; msg = ''; if (p === 'Enseignement')
    lesson = null; if (p === 'Notifications') {
    notifs().forEach(n => n.read = true);
    save();
} render(); window.scrollTo(0, 0); };
