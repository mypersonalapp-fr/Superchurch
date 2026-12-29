# SC-MAT-FACT-001 — Carnet, factures et remboursements
Candidat TEST, non publié en production. Base de données officielle préservée.
- Carnet commun, onglets selon rôle ; badges de validations, factures et remboursements.
- Mono : demande individuelle, prix unité, total calculé par Supabase et photo obligatoire ; annulation avant achat.
- Andrea valide (24 h), puis Afie (24 h), expiration refusée et jamais auto-validée. Admin consulte, pas de validation à la place.
- Andrea confirme l'original papier, puis confirme le remboursement réel ; archive chez le mono et les profils autorisés. Statistiques seulement pour dossiers remboursés.
- Photographies JPEG privées, accès authentifié limité à l'auteur et aux rôles de gestion, suppression des données binaires 30 jours après clôture ; sauvegardes techniques selon leur propre rétention. Aucun lien public.
- Deux tâches cron initialement inactives : activation spécifique après contrôles de la base TEST.
- Recette locale : 84 contrôles SQL PGlite ; navigateur Chromium avec réponses API fictives, scénario complet et 81 combinaisons onglets/largeurs, sans débordement horizontal. Les écrans 428×730 et 390×730 ont été vérifiés ; les plus petits écrans peuvent nécessiter un défilement vertical. Aucun appareil physique ni compte TEST supplémentaire.
- Fichiers fixture et JPEG fictif uniquement. Aucun identifiant réel ni accès réseau dans la démo.
- Vérification requise : migration sur TEST, schéma/ACL/cron, déploiement Cloudflare et code servi ; ne pas appliquer à la base officielle sans recette et validation.
