// Superchurch — pages/effectifs.js
// Prototype local : aucune donnée personnelle réelle.
"use strict";

function attendance() { let service = db.services.find(s => s.date === key() && s.person === me.name && !s.actual) || db.services.find(s => s.person === me.name && !s.actual); if (!service)
    return '<h1>Effectif du dimanche</h1>' + card('Aucun service attribué.'); return `<h1>Effectif du dimanche 📝</h1><p class="sub">${fmt(service.date)} · Groupe ${esc(service.group)}</p><div class="paper"><h2>Mon carnet de présence</h2><p>Utiliser uniquement des prénoms fictifs dans cette démo.</p>${draft.map((n, i) => `<div class="entry"><span>${i + 1}.</span><input aria-label="Enfant ${i + 1}" data-child="${i}" value="${esc(n)}" placeholder="Prénom de l’enfant"><button data-action="removechild:${i}" aria-label="Retirer">×</button></div>`).join('')}${btn('＋ Ajouter un enfant', 'addchild', 'back')}<div class="card green row between"><strong>Effectif total</strong><h2 id="total">${draft.filter(n => n.trim()).length}</h2></div></div>` + card(`<h2>Comment s’est passé le service ?</h2><select id="reportStatus"><option ${reportStatus === 'RAS' ? 'selected' : ''}>RAS</option><option ${reportStatus === 'Compliqué' ? 'selected' : ''}>Compliqué</option></select>${reportStatus === 'Compliqué' ? `<label>Détaille les difficultés (150 mots max.)</label><textarea id="note">${esc(note)}</textarea><p class="sub" id="counter">${words(note)} / 150 mots</p>` : ''}`) + `<p class="sub">🔒 Bilan réservé à la responsable concernée et à l’administrateur.</p>${btn('Valider mon bilan', 'report:' + service.id)}<p class="error" id="err"></p>`; }

const words = s => s.trim() ? s.trim().split(/\s+/).length : 0;

const reports = () => db.reports.filter(r => inScope(r.group));

function balances() { return '<h1>Bilans des services</h1>' + (reports().length ? reports().slice().sort((a, b) => b.date.localeCompare(a.date)).map(r => card(`<span class="tag">${fmt(r.date)}</span><h2>${esc(r.group)} · ${r.names.length} enfants</h2><p>Transmis par ${esc(r.author)}</p>${status(r.status === 'RAS' ? 'ok' : 'warn', r.status)}<p>${esc(r.note)}</p><details><summary>Liste des enfants (fictifs)</summary>${r.names.map(n => `<p>${esc(n)}</p>`).join('')}</details>`)).join('') : card('Aucun bilan reçu.')); }
