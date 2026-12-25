# SC-EFF-003 · Réinitialisation administrative
- Administration → Réinitialisation Effectif : appels/bilans seulement ou module complet.
- Admin actif exclusivement, prévisualisation serveur, motif sans données personnelles, case à cocher, phrase de confirmation, empreinte de prévisualisation, idempotence.
- La première option préserve registre, dates de première visite, allergies et historique individuel. Les deux options effacent les bilans, présences/absences, historique des corrections, reçus et notifications de bilan. La seconde efface aussi les fiches et historiques enfant.
- Les plannings, membres, absences moniteurs et autres notifications ne sont jamais visés.
- Snapshot transactionnel dans private.effectif_reset_archive, RLS sans accès client ; référence retournée à l'administrateur. Données de sauvegarde purgées à l'expiration (7 jours + fréquence quotidienne du job) ; audit non nominatif enfant conservé. Pas d'export automatique.
- Après une réinitialisation, la génération invalide les anciens brouillons et les anciens reçus; l'ancienne API v2 refuse alors les transmissions.
- En cas d'erreur, ne pas déclencher une nouvelle réinitialisation : conserver la référence de sauvegarde. Restauration technique : arrêter les écritures Effectif, sauvegarder l'état courant, restaurer uniquement les lignes concernées en environnement isolé à partir du snapshot avec dépendances et contraintes, comparer les données et valider avant de restaurer en production. Ne jamais restaurer les notifications ou les reçus d'une ancienne génération en production. La restauration n'est pas automatique.
- Le script rollback ne concerne que l'installation de la fonctionnalité, et refuse d'être exécuté après une réinitialisation. Il ne détruit ni fiches ni bilans.
- La migration ne déclenche aucune réinitialisation.
