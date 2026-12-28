# SC-MAT-001 · Tableau de bord matériel — candidat de recette

**Périmètre : TEST uniquement.** Base Git `test-excel-activities` commit `5f2b983f09f20fab951f143b85a1c7712d819743`. Référence graphique approuvée : démonstration isolée `sc-mono-demo-20261228`, `98235e4c74510cf8b8990df9d7bfa1d42205ae07`, tableau n°2. Dépôt réel : aucun remplacement de `js/core/env.js`, aucune injection de fixtures, aucun changement de CSP ou de données, aucun déploiement officiel. Les fichiers CSS et JS existants sont adaptés seulement pour le matériel ; les autres modules sont inchangés, hormis les versions des imports nécessaires.

## Écran et parcours

- Andrea, Afie et admin : même logo 180 × 104, retour unique au-dessus des huit cases, tableau compact sans rail latéral, fond officiel, statistiques 16 px/11 px, consultation des dossiers et PDF/Excel.
- Andrea : avis initial dans les 24 h, modification des articles avant avis, factures, refus de remboursement pour facture manquante, clôture après confirmation du remboursement effectif. Le serveur exige la facture reçue.
- Afie : décision finale seulement après avis favorable d'Andrea et avant sa propre échéance de 24 h. Consultation des autres états, pas de traitement des factures ni de remboursement.
- Admin : consultation globale et statistiques ; aucune action de décision, modification des demandes d'équipe, facture, remboursement ou annulation d'équipe. Comme dans le tableau validé, l'espace personnel Demander/Mes achats concerne uniquement ses propres demandes en tant que membre actif, sans pouvoir de décision.
- Moniteur : ses propres demandes et ses propres achats uniquement ; prix unitaires à saisir avant validation, calcul du total en centimes côté interface et recalcul côté serveur. Annulation avant achat, archivage sans suppression. Facture rappelée après achat. Les anciens achats dépourvus de prix unitaires restent inconnus, jamais inventés.
- La demande est annulable avant achat ; les refus, annulations et remboursements sont archivés. Les achats refusés de remboursement restent consultables mais n'augmentent pas les montants dus du rapport. Les anciennes commandes auto-validées, ou dépourvues des deux décisions, ne peuvent pas être achetées : annuler et créer une nouvelle demande pour passer le circuit normal.

## Audit structurel en lecture seule de Supabase test `vetbicbysoguqasxuoff`

Le 28/12/2026, inspection de `pg_proc`, `pg_constraint`, `information_schema`, `pg_policies`, ACL, `cron.job` (uniquement la définition des jobs matériel), extensions ; aucune consultation des demandes, membres, enfants, factures ou notifications réelles.

Constats :
1. `private.supply_decide` acceptait le rôle admin et permettait la validation Afie depuis `pending`, sans avis Andrea.
2. `private.supply_sweep` auto-approuvait après 48 h depuis la création ; des RPC de lecture provoquaient des écritures et notifications. `pg_cron` installé mais aucun job matériel.
3. `supply_invoice_received`, `supply_reimburse`, `supply_reopen`, `supply_edit` acceptaient admin ; des contrôles `NOT IN` avec rôle NULL risquaient de ne pas bloquer. Le remboursement pouvait intervenir sans facture le dimanche ou après réouverture.
4. `supply_request_items` ne stockait aucun prix unitaire ; `supply_buy` acceptait un total arbitraire. Les RPC d'annulation et de refus de remboursement n'existaient pas.
5. Quatre tables matériel avec RLS activée. Aucun accès direct aux demandes, articles de demandes, événements ; catalogue lisible uniquement par les membres actifs. Les RPC publics étaient invokers, fonctions privées definer avec search_path vide et EXECUTE sans anon. La permission membres.supply_role est lisible, non modifiable directement via authenticated. L'affectation réelle des rôles à des comptes particuliers n'a pas été consultée.
6. Les anciens statuts ne permettaient pas les archives d'annulation/refus de remboursement. Les statistiques étaient agrégées par groupe : cette confidentialité est préservée.

## Migration proposée, jamais appliquée

`docs/sql/sc_material_001_dashboard.sql` : extension additive des données et remplacement des fonctions privées, quatre nouveaux wrappers publics. Auth/role contrôlés côté serveur, lignes verrouillées FOR UPDATE, refus explicite des rôles non autorisés (même NULL), échéance mesurée après le verrou, sauvegarde des historiques et raisons, pas de modification des données historiques à l'installation. La lecture de la file, des dossiers et statistiques n'entraîne plus de notification ni écriture. L'ancien RPC achat-total refuse pour éviter un contournement. Aucun nouveau droit direct aux tables. Aucun rôle attribué par la migration.

Le job `sc-material-24h-refusal` est **créé inactif** dans la transaction ; aucune notification à l'installation. Il ne doit être activé qu'après contrôle de la population de test et des demandes en attente, exclusivement sur données fictives pour la QA. Le script distinct `sc_material_001_enable_expiration.sql` vérifie la tâche et l'active après autorisation. Une fois actif, il exécute le refus automatique toutes les minutes ; les RPC bloquent toute décision au-delà de l'échéance exacte même avant le passage du job. L'activation n'a pas été effectuée sur Supabase. Aucun test réel de l'ordonnanceur distant ou de la délivrance des notifications n'est revendiqué.

### Déploiement de recette, après autorisation

1. Vérifier l'environnement TEST et le SHA de base, la présence des anciennes signatures/contraintes et l'absence de job matériel existant. Contrôler les affectations manager/controller dans l'espace d'administration autorisé sans modifier d'autres droits.
2. Créer une sauvegarde chiffrée contrôlée par l'administrateur (schéma/fonctions + tables supply_requests, supply_request_items, supply_events, supply_items), conserver les ACL, sauvegarde notification si nécessaire. Ne pas exporter de données réelles pendant la recette isolée. Vérifier restaurabilité et espace de sauvegarde. Confirmer que le rôle de création du job cron est le propriétaire (ou autorisé à exécuter la fonction privée), sans accorder ce droit aux membres.
3. Appliquer la migration proposée exclusivement en TEST, avec cron désactivé. Exécuter les contrôles structurels et les routes sécurisées avec comptes de recette et données fictives ; ne pas appeler la sweep sur des demandes réelles.
4. Activer le job seulement lorsque les cas de test et les destinataires sont contrôlés ; vérifier un passage du job avec demandes fictives expirées.
5. Publier le candidat dans l'environnement TEST seulement, vérifier le cache CSS/JS, les entrées moniteur/administration et les permissions effectives. Ne pas publier main ni base officielle sans nouvelle autorisation.

### Retour arrière

Rétablir le SHA du frontend de base via une nouvelle correction ou revenir au déploiement TEST précédent ; attention, une ancienne interface peut appeler les RPC désormais retirés/restrictifs. Préférer correction en avant de la migration de sécurité. `sc_material_001_dashboard_rollback.sql` restaure les anciennes définitions exactes relevées en lecture seule et retire uniquement le nouveau job, les wrappers et les colonnes ajoutées. Il s'arrête transactionnellement si des prix nouveaux, raisons ou états d'archives nouveaux existent : ne jamais perdre ces informations. Dans ce cas conserver le schéma renforcé, restaurer un instantané vérifié sur environnement isolé ou préparer une migration de retour préservant les dossiers. Ce rollback rétablit également les anciennes failles de rôle, délai et remboursement : ne pas l'utiliser en production sans plan spécifique.

### Recette locale (sans réseau distant)

- 65 contrôles réussis sur moteur PostgreSQL local PGlite 0.3.15, schéma minimal reprenant les colonnes/signatures de la base TEST ; rôles, décisions, refus des actions abusives, délais, notification fictive dédupliquée, conservation, facture, achat et rollback testés. Le pg_cron local est uniquement une table de métadonnées de fixture ; appel local de la vraie fonction sweep ; aucun accès distant.
- Commande : installer `@electric-sql/pglite@0.3.15` dans un répertoire de test séparé et exécuter `PGLITE_MODULE=file:///chemin/node_modules/@electric-sql/pglite/dist/index.js node tests/sc-material-db.test.mjs`.
- Playwright sur la vraie entrée `espace.html` et les vrais modules de la branche candidate. Le test intercepte **toutes** les requêtes externes avant toute sortie réseau, fournit des réponses fictives de contrat et bloque le service worker. Aucun env.js factice dans l'application, aucune CSP modifiée. 320, 375, 390, 428, 768, 1024 px, Andrea/Afie/admin/mono : 24 configurations distinctes réussies, puis 6 confirmations admin après suppression du pied de page dans ce seul module. Les interruptions du script de test liées au remplacement asynchrone du DOM ont été corrigées et les cas relancés. Contrôles de navigation, huit tuiles, prix, refus des actions en lecture, typographie et logo, aucun débordement horizontal ni erreur JS non interceptée. L'export xlsx fictif est ouvert avec openpyxl.
- Commande : `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/chemin/chromium python tests/sc-material-browser.py`.
- Non-régression : 24 tests existants réussis sur 27, exactement comme sur le commit de base. Les 3 échecs préexistants sont « Native empty calendar is hidden only when test payload exists », « administrator test entry is a native tile in the same grid, not a banner » et « official admin grid has no extra test tile ». Aucun nouveau test existant en échec ; ces anomalies hors matériel ne sont pas corrigées dans ce chantier.
- Limite : ce candidat n'est pas encore fusionné, ni déployé, ni testé via authentification Supabase réelle. Le moteur SQL et le navigateur sont testés sur jeux fictifs distincts. Validation intégrée distante, comptes réels, cron distant et notifications restent à vérifier strictement dans un environnement de recette autorisé.
