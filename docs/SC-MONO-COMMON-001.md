# SC-MONO-COMMON-001 — Espace moniteur commun

Base vérifiée : `047db9cc96a5aee708a33e623beca49d25c7286b`.

Le code commun reste `espace.html` / `js/core/member-home.js` et les modules existants. Aucun écran de calendrier, d'absences, de programme, d'annuaire, de matériel ou de profil n'est réécrit. Le moniteur standard ne reçoit aucune nouvelle permission. Le raccourci paramètres ouvre le profil déjà existant ; l'administrateur conserve le sélecteur d'espaces. Le verset publié utilise un seul cartouche violet et n'est pas remplacé par le texte fixe lorsque le planning est retiré.

Recette navigateur (Chromium, viewport mobile 428 × 926, données fictives, trafic Supabase intercepté localement, aucune notification ni écriture réelle) :
- Moniteur standard : 7 cases (Calendrier, Messages, Activités et messages, Absences, Équipe, Matériel, Comptes rendus en lecture seule). Effectif, statistiques, Planning Studio non visibles sans droit ; raccourci paramètres visible.
- Navigation : ouverture et retour depuis les 7 rubriques et le profil réel. Calendrier officiel : dimanches, mois, Équipes du jour et Légende ; aucun planning si non publié. Programme : état non publié. Annuaire et matériel utilisent les modules existants.
- Moniteur désigné : Effectif apparaît ; statistiques et Studio restent masqués.
- Administrateur : 10 cases, Effectif, Statistiques et Planning Studio présents ; sélecteur d'espaces préservé.
- Aucun doublon du verset dans l'accueil, aucune erreur JavaScript observée.
- Comparaison de largeur réelle mesurée sur les cases du moniteur standard : 126 px. Hauteur de base : 112 px. Variantes temporaires de comparaison : 114, 115, 116, 117, 118 et 136 px. Aucune variante de taille n'est appliquée sans choix.

Limite : les fixtures valident l'interface et ses décisions d'affichage, pas les politiques Supabase réelles. Aucune migration et aucun droit serveur modifiés. Production inchangée.
