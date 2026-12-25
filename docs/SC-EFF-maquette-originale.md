# SC-EFF — Retour à la maquette d'origine
Présentation uniquement : même base et mêmes appels autorisés.
- Accueil Effectif : groupe/créneau réels, sélecteur uniquement lorsqu'autorisé et services disponibles, état vide sans service fictif.
- Administration : six cases indépendantes (registre, allergies, bilans, statistiques, historique, export).
- Registre : cartes courtes ; actions détaillées uniquement après ouverture d'une fiche.
- Bilans : écran distinct ; filtres et exports ne sont plus empilés sur l'accueil. Les statistiques ouvrent avec synthèse et filtres repliés.
- Saisie : compteurs pastel avec icônes, contrôle segmenté, actions sur deux cases, bouton dédié de reprise du brouillon. Formulaire enfant : choix fille/garçon puis Enregistrer, choix d'allergie explicites et annulation. Appel : sections distinctes et Présent/Absent côte à côte ; bilan : cases RAS/Compliqué.
- Tests Chromium sur 320/375/390/428/768/1440 px avec API fictive, aucun débordement constaté. Régression des rôles et retry réseau vérifiée. Le fichier XLSX fictif s'ouvre avec openpyxl.
- Aucune migration ni donnée Supabase modifiée ; la DA globale et les règles backend sont conservées.
