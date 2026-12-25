# SC-EFF-004 : création et saisie administratives
- Administration → Effectif : même module remonté dans l’espace admin, sans duplication des états de saisie.
- Registre → Ajouter un enfant au registre : saisie indépendante d’un service, âge/groupe/sexe contrôlés, statut allergie distinct, date de première visite facultative si connue. Aucune présence, aucun bilan ni notification créée par cette action.
- Identifiant unique, reçu idempotent, verrou de génération, homonymie confirmée explicitement, audit de création. Le registre n’invente ni visite ni information médicale.
- Admin actif : accès à tout service réellement publié pour le groupe, créneau et date, même si aucun effectif ne lui est attribué. Aucun service fictif, délai actuel conservé. Un bilan déjà transmis par un autre moniteur passe par la correction administrative avec motif, pas par l’écrasement du bilan.
- Un moniteur conserve ses affectations ; le droit de sélection d’Afie ou Abigaïl ne donne pas de droit de saisie supplémentaire.
- Une fiche préparée avant un service peut être explicitement signalée comme première visite dans l’appel si aucune présence antérieure n’existe ; le serveur contrôle et conserve la première date sans compter deux nouveaux au même jour.
- Recette SQL transactionnelle avec utilisateurs et données fictifs ; contrôle du profil inactif, du sélecteur, du moniteur, de l’admin, de l’addition et double tentative, du périmètre, de la première visite, de l’allergie, du service exceptionnel. Aucun push réel (vérification préalable et rollback). Chromium : 320, 375, 390, 428, 768, 1440 sur API simulée.
- Retour arrière : restaurer les fichiers précédents et exécuter le SQL de rollback. Ne supprime aucune fiche ni bilan enregistré.
