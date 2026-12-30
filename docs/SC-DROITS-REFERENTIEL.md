# Superchurch — référentiel des droits, 29 décembre 2026

**Périmètre :** autorisations côté serveur uniquement. Claude conserve les choix et les fichiers de présentation. Aucun compte de test supplémentaire, aucune création de données réelles lors de la recette locale. Les droits dépendent de l'identité authentifiée et du service publié, pas d'un bouton ou d'un mode visuel.

## Arbre des responsabilités

- Admin / Ashley (même identité authentifiée ; espaces visuels distincts) : administration générale.
- Afie : direction opérationnelle de tout le département, sous l'administration générale.
  - Gladys : adjointe ; en permanence messages à tous, remplacements finaux uniquement durant les vacances déclarées par Afie.
  - Charlène : Planning Studio, verset du mois et responsable de son groupe.
  - Abigaïl : effectifs complets, données confidentielles, historiques, exports.
  - Andrea : matériel et factures, indépendamment de ses services de monitrice.
  - Responsables de groupe (dont Fortunat, sans privilège distinct) : leur groupe uniquement ; effectifs agrégés en lecture seule.
    - Moniteur standard : son espace individuel, équipe, services publiés et demande personnelle.

## Matrice

| Action | Admin/Ashley | Afie | Gladys | Charlène | Abigaïl | Andrea | Responsable | Mono |
|---|---|---|---|---|---|---|---|---|
| Planning, import, retrait, verset | Oui | Oui | Non | Oui | Non | Non | Non | Non |
| Annuaire / gestion des affectations | Gestion | Gestion | Lecture | Lecture | Lecture | Lecture | Lecture | Lecture |
| Messages à tous | Oui | Oui | Oui | Non | Non | Non | Non | Non |
| Messages au groupe | Oui | Oui | Oui | Son groupe | Non | Non | Son groupe | Non |
| Absences reçues | Tous | Toutes | Son groupe | Son groupe | Non | Non | Son groupe | Les siennes |
| Effectifs de son groupe, consultation agrégée | Global | Global | Son groupe | Son groupe | Global | Si service | Son groupe | Si service |
| Relance du responsable du groupe | Direction | Direction | Son groupe | Son groupe | Gestion effectif | Non | Son groupe | Non |
| Effectifs complets, fiches, allergies, historiques, exports | Oui | Oui | Non | Non | Oui | Non | Non | Non |
| Saisie d'un effectif attribué | Oui | Oui | Si désignée | Si désignée | Oui | Si désignée | Si désigné | Si désigné |
| Régularisation d'un effectif manquant | Oui | Oui | Non | Non | Oui, habilitation effectif | Non | Non | Non hors service |
| Correction d'un bilan transmis (motif et historique obligatoires) | Oui | Oui, validé le 29 décembre | Non | Non | Non, validé le 30 décembre | Non | Non | Non |
| Réinitialisation des effectifs | Oui | Non | Non | Non | Non | Non | Non | Non |
| Demande échange personnelle | Oui | Oui | Oui | Oui | Oui | Oui | Oui | Oui |
| Validation responsable d'un échange | Non au titre admin | Non (direction finale) | Son groupe hors délégation finale | Son groupe | Non | Non | Son groupe | Non |
| Validation finale d'un échange | Non au seul titre admin | Oui hors vacances | Uniquement vacances d'Afie | Non | Non | Non | Non | Non |
| Déclarer/terminer vacances d'Afie | Non | Oui | Non | Non | Non | Non | Non | Non |
| Demande matériel personnelle | Oui | Oui | Oui | Oui | Oui | Oui | Oui | Oui |
| Dossiers matériel de toute l'équipe / statistiques matériel | Consultation | Consultation + contrôle | Non | Non | Non | Gestion | Non | Non |
| Première validation matériel | Non | Non | Non | Non | Non | Oui | Non | Non |
| Seconde validation matériel | Non | Oui | Non | Non | Non | Non | Non | Non |
| Facture, remboursement, clôture | Consultation | Consultation | Non | Non | Non | Oui | Non | Non |
| Photo de facture | Toutes autorisées | Toutes autorisées | La sienne | La sienne | La sienne | Toutes autorisées | La sienne | La sienne |

Les droits de responsable s'ajoutent à ceux du moniteur lorsque cette personne est désignée pour le service concerné. Le groupe de l'effectif est nécessairement celui du planning ; les groupes mélangés ne donnent pas accès aux fiches confidentielles des autres groupes. Une consultation de données individuelles n'est pas nécessaire pour compter le groupe. Les chefs de groupe peuvent publier dans leur groupe ; les comptes rendus généraux sont réservés à la direction (pas de diffusion générale par un responsable de groupe).

## Circuits

1. **Échanges** : demande du moniteur → acceptation par le moniteur sollicité → responsable du groupe → Afie ou Gladys pendant vacances. L'échange de volontariat ne modifie les affectations qu'après les validations. Le module d'urgence (absence constatée en service) est distinct : responsabilité de signaler/consulter dans le groupe, remplacement final direct réservé à la direction (administrateur / Afie hors vacances / Gladys en vacances), sans passer outre une absence déclarée ni attribuer une mission d'enseignement ou effectif à un aide.
2. **Matériel** : demande personnelle → Andrea 24 h → Afie 24 h → achat et justificatif privé → Andrea récupère la facture originale → remboursement et clôture. Expiration sans réponse = refus. Admin et Ashley consultent, ne valident pas ni ne remboursent en tant qu'admin. Photos privées supprimées 30 jours après clôture, métadonnées et archives conservées.
3. **Effectifs** : le mono désigné saisit l'appel et le bilan ; responsable de groupe consulte le total du groupe et relance les personnes chargées. Si toujours manquant 24 h après cette relance, Afie/admin sont alertés. Les fiches confidentielles restent limitées aux trois profils. Une première information médicale peut être recueillie à l'accueil d'un enfant par le mono de service, mais une fiche existante ne peut pas être écrasée par une personne sans droit confidentiel.

## Contrat API pour Claude (aucun changement de présentation)
- `public.sc_my_permissions()` : renvoie des booléens calculés côté serveur pour masquer/afficher les actions, jamais en remplacement des contrôles serveur des RPC métier.
- `public.sc_head_holidays()`, `public.sc_head_holiday_set(p_start date,p_end date)`, `public.sc_head_holiday_cancel(p_id uuid)` : Afie seule. Un départ en vacances peut être prévu ; un retour anticipé retire la délégation immédiatement.
- `public.planning_editor_month(p_month date)` et `planning_import_directory()` : seuls les trois profils planning.
- `sc_group_effectif_list(p_month date)`, `sc_group_effectif_remind(p_date,p_slot,p_section)` : consultation agrégée et relance du groupe. Les 3 profils effectif complet utilisent les RPC existants du registre, historique et exports.
- `effectif_duties()` indique les services actuellement attribués, périodes de saisie et statuts ; le droit de saisir est dynamique.
- `sc_swap_list()`, `sc_swap_request()`, `sc_swap_action()` : états du circuit et autorisations. `supply_role()`, `supply_my()`, `supply_queue()`, `supply_folders()`, `supply_receipt()` : droit et dossier du matériel. Tous les contrôles métier existent côté serveur.

## Recette et état
- Migration complète `docs/sql/sc_rights_04.sql` ; 308 assertions sur 11 profils actifs fictifs et deux accès non actifs, restrictions de groupe, mandats vacances, confidentialité, droits et actions interdites. PGlite 0.3.14. Reproduction : installer cette version de PGlite dans un espace isolé, puis lancer `node tests/sc-rights-04/test_rights.mjs`.
- Sous-ensemble commun `docs/sql/sc_rights_04_test.sql` installé dans la base TEST, car son schéma ne contient pas l'ancien module urgence ni les trois anciennes tables/vue effectif. ACL des RPC contrôlées ; lecture du nouvel endpoint pour Ashley sur TEST réussie. Pas de compte TEST supplémentaire.
- La migration complète de ce chantier est proposée, PAS appliquée en production. La présentation est indépendante et non modifiée.
- Vérification réelle: seuls Ashley et Abigaïl ont un compte lié parmi les profils nommés sur la base officielle lors de l'audit. Les autres fiches sont présentes mais leurs comptes devront être associés avant la mise en service collective.
- Clarification du 29 décembre : correction d'un bilan transmis autorisée à Afie et à l'admin, motif obligatoire et historique conservé. Migration `docs/sql/sc_afie_correct_transmitted_effectifs_official.sql` installée en TEST et production ; garde serveur et ACL vérifiées. Recette de rôle en transaction annulée sur TEST : admin et Afie autorisés à accéder au traitement, autres profils refusés ; aucun compte ni bilan ajouté. Afie n'a pas encore activé son compte nominatif. La correction d’un bilan transmis par Abigaïl a été refusée le 30 décembre ; elle reste réservée à Afie et à l’admin.
- Les droits officiels d'Afie incluent les notifications d'absence et les RPC de vacances, installées en production le 29 décembre. La réinitialisation générale reste réservée à l'admin. La gestion des affectations reste à implémenter côté serveur pour Afie.

## Mise à jour du 30 décembre 2026
- Gladys : neuf fonctions officielles corrigées, correspondance vérifiée avec `docs/sql/sc_gladys_official_deputy_rights.sql`. Messages à tous permanents ; remplacement final uniquement pendant les vacances déclarées d'Afie ; annuaire d'import interdit ; modération limitée à ses publications.
- Afie : `docs/sql/sc_afie_group_assignment_rights.sql` appliqué TEST et production. `public.admin_edit_member(target_id,changes)` accepte pour Afie exclusivement `group_code` et `role` des membres actifs ordinaires. Pas de modification d'identité, de compte administrateur ou de direction ; trace `private.member_security_audit`. Recette transactionnelle TEST réussie. L'annuaire planning permet de lire les affectations sans exposer l'administration technique.
- Andrea : `docs/sql/sc_andrea_material_action_notifications.sql` appliqué TEST et production ; recette `tests/sc-rights-04/andrea-material-test-rollback.sql` réussie avant et après migration. Les notifications `kind='info'` ont deux champs supplémentaires `supply_request_id` (dossier) et `supply_action` (`manager_review`, `controller_review`, `buy`, `paper_invoice`, `reimburse` ou null). Le champ action disparaît automatiquement à la transition ; les actions restent protégées par les RPC métier. La présentation de ces notifications et leur navigation restent à connecter par Claude. Archives communes et statistiques après remboursement vérifiées. Photo privée purgée après 30 jours de clôture ; cron actif en production. Les trois profils nominatifs n'ont pas encore de compte authentifié lié ; aucune invitation ou compte test supplémentaire créé.

- Abigaïl : compte nominatif lié ; vérification des droits complets effectifs, sélection de groupe, statistiques, exports médicaux, historiques et régularisation. Sélecteur désormais fondé sur la gestion effective côté serveur (`sc_effectif_selector_authoritative_role.sql`). Après validation explicite du 30 décembre, gestion des fiches (création sans présence, modification, transfert, section, archivage/restauration, gestion et rectification allergie avec historique) en TEST et production (`sc_abigail_child_registry_management.sql`). Afie et admin conservent les mêmes droits de gestion. Aucun droit de correction des bilans déjà transmis pour Abigaïl ; réinitialisation générale admin uniquement. Les moniteurs ne peuvent pas écraser une fiche allergie existante. Recettes transactionnelles `abigail-core-test-rollback.sql` et `abigail-registry-test-rollback.sql` réussies ; aucune fiche réelle modifiée.

- Planning Studio : Charlène, Afie et Ashley admin/mono (identité admin unique) ont l’annuaire d’import, saisie/import Excel, brouillons, disponibilité minimale, publication/retrait et verset. La validation d’import et le stockage d’archives utilisent `private.can_plan()` comme les autres RPC. Gladys et moniteurs sans droit planning exclus. Migrations officielles/TEST `sc_planning_authorized_roles_official.sql` et `sc_planning_authorized_roles_test.sql`, recette transactionnelle `planning-authorized-roles-rollback.sql` réussie (trois profils autorisés, deux refusés). Charlène et Afie doivent encore activer leurs connexions personnelles. Le code de présentation a été rétabli par Claude (`f425e70`), porté sur TEST sans les autres modules (`b35bedf`). L’écran vide du menu Espace test sur le site officiel était dû à `html.studio-open main{visibility:hidden!important}`, corrigé par ciblage du seul espace membre (`f43b45d`). Tests navigateur avec sessions fictives : Ashley mono/admin, Charlène, Afie, TEST séparé mono/admin et menu Espace test du site officiel ; 320/390/428 px, reprise brouillon, composition et ouverture import, zéro erreur de page. Rien n’a été effacé dans la base officielle.

- Restauration demandée du Studio commun en sept touches : charte du 29 décembre réutilisée, sans changer les autres modules. Production `b43f2cbcd9b00ade73d4db3d8454469b8000afd5`, TEST `35fce5934390a8d3037019d8b04e83810fa3caa4` ; les neuf ressources de chaque version vérifiées en ligne. Sept entrées navigateur (Ashley mono/admin, Afie, Charlène, TEST intégré et séparé), 320–428 px, sept touches sans débordement, zéro erreur. Vrai fichier XLSX fictif : import local, police rouge de cellule, message, activité, verset, effectif, revue et sauvegarde ; publication simulée côté navigateur et réelle en transaction annulée sur TEST. `planning_studio_snapshot` restitue le planning complet sélectionné, avec effectif/enseignant/verse/programme et refuse le mono ordinaire ; `planning_studio_publish` publie planning et verset atomiquement. Recette TEST vérifie calendrier du mono, programme publié, attribution effectif, notification, retrait, refus d'accès et absence de publication partielle sur verset invalide. Les données réelles restent inchangées. Import d'un classeur réel de l'utilisatrice sur Safari/iPhone non testé ; si une fiche ne correspond pas à l'annuaire, le système bloque explicitement plutôt que perdre un nom.
