// Superchurch — pages/enseignements.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

function teaching() { if (lesson !== null) {
    let l = db.lessons[lesson];
    return btn('‹ Retour au cahier', 'bookback', 'back') + card(`<span class="tag">${fmt(l.date)}</span><h1>${esc(l.title)}</h1><strong>${esc(l.verse)}</strong>`, 'yellow') + `<div class="paper"><h2>Le message du dimanche</h2><p style="white-space:pre-wrap">${esc(l.body)}</p></div>`;
} let last = ''; return `<h1>Mon cahier d’enseignements 📚</h1><div class="paper"><div style="font-size:52px;text-align:center">📖</div><h2 style="text-align:center">Cahier de la Superchurch</h2>${db.lessons.map((l, i) => ({ l, i })).sort((a, b) => b.l.date.localeCompare(a.l.date)).map(({ l, i }) => { let k = l.date.slice(0, 7), h = k !== last ? `<h3>${new Date(k + '-01T12:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</h3>` : ''; last = k; return h + `<button class="list" data-action="lesson:${i}"><span class="ico">📖</span><span><span class="tag">${fmt(l.date)}</span><strong>${esc(l.title)}</strong><span class="sub">${esc(l.verse)}</span></span></button>`; }).join('')}</div>` + (isAdmin() ? btn('Publier un enseignement', 'page:Publication') : ''); }
