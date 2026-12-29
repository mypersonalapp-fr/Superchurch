# SC-SWAP-001 — Recette du parcours d'échange
## Périmètre
Version candidate TEST basée sur c90013b4566e8f1b019d301b9d438f7ebeb078d9.
L'onglet « Mes échanges » est commun aux profils moniteurs. La demande ne peut partir que d'un service publié du compte connecté et non passé. Les candidats appartiennent au groupe du service, ont un rôle compatible, un service d'une autre date, un compte actif lié et aucune absence/conflit sur le créneau reçu. Les responsabilités de service (enseignement/effectif) restent sur le créneau et sont montrées avant validation. Les données réelles ne sont pas utilisées par la recette.
## Autorisations
- Mono sollicité accepte/refuse ; responsable du groupe valide/refuse ; Afie valide/refuse en dernier ; Gladys uniquement pendant les vacances d'Afie.
- Les responsables peuvent eux aussi demander un échange, selon les mêmes disponibilités. L'administration n'obtient aucun nouveau pouvoir de validation via son seul drapeau admin.
- Annulation par demandeur avant décision finale, notifications internes ciblées. Toute modification du service publié rend la demande obsolète. Les deux affectations sont modifiées dans une transaction seulement après la décision finale.
- Aucun accès direct aux tables privées. Les RPC vérifient l'identité authentifiée et les rôles existants. La migration n'écrit aucune donnée réelle à l'installation.
## Tests réalisés 29 décembre
- PostgreSQL local PGlite 0.3.14, 42 assertions PASS : visibilité, restrictions, candidats, refus, annulation, demande concurrente, délégation, invalidation, sauvegarde des responsabilités du créneau, protection rollback.
- Chromium, 320×568 et 428×730, vrai code member-planning.js et service-swaps.js, HTML calendrier repris de espace.html, serveur de données fictif : départ sélectionné, actions selon profil, demande, acceptation, double validation, historique, calendrier actualisé. Toutes les vues du nouveau module sans débordement horizontal/vertical dans la recette ; calendrier historique peut défiler selon les équipes, pas de modification de sa mise en page.
- Recette intégrale multi-appareils réels et comptes réels non réalisée ; aucune notification réelle. Le projet TEST ne comportait aucun service publié en base au moment de ce contrôle (0). Les services de la simulation historique sc_test_api n'ont pas d'identifiant planning_services et ne sont donc pas modifiables par les RPC.
- Aucune mise en production autorisée ou effectuée. La branche candidate conserve les données TEST et les modules non concernés.

