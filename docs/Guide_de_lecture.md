# Guide de lecture — Superchurch

## Ordre conseillé pour apprendre
1. `index.html` : structure de la page et ordre de chargement des scripts.
2. `css/style.css` : couleurs, tailles, cartes, calendrier et adaptation mobile.
3. `js/pages/accueil.js` : construction de la page d'accueil.
4. `js/pages/absences.js` : formulaire et historique des absences.
5. `js/pages/planning.js` : calendrier et affectations affichées.
6. `js/pages/enseignements.js` : cahier biblique.
7. `js/pages/effectifs.js` : carnet et bilans.
8. `js/pages/statistiques.js` : calculs et graphiques.
9. `js/pages/remplacements.js` : règles et propositions d'échanges.
10. `js/core/etat.js` : données fictives, compte courant, fonctions communes.
11. `js/core/navigation.js` : choix de la page, profil, documents, notifications, menu.
12. `js/core/actions.js` : réactions aux boutons, échanges et exports.
13. `js/core/evenements.js` : écoute des clics, saisies et formulaires.

HTML = structure ; CSS = apparence ; JavaScript = comportement.
Les scripts classiques partagent volontairement leur état pour faciliter la transition depuis V0.1. Leur ordre dans index.html est important. Ne pas déplacer ou renommer sans modifier les liens. Les droits actuels sont uniquement des simulations et ne sécurisent pas les données.


## V0.3 — Messagerie Superchurch
`js/pages/messagerie.js` gère les publications officielles, les filtres par mois et thématique et les liens utiles. Seuls les comptes fictifs responsables publient. Les notifications et le stockage sont locaux ; les permissions devront être imposées côté serveur avant usage réel.
