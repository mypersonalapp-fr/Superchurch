# Démonstration du véritable espace moniteur

Branche isolée de démonstration. Ne jamais fusionner cette branche dans main ou dans le test officiel.

Les fichiers de navigation, de planning, d'absences, de programme, d'annuaire, de matériel et les styles de la référence `bcf89d2282be272ab40ce4e3549a9a33b2313a45` sont conservés. Le profil Sarah Exemple est fictif, monitrice SK1 sans responsabilité ; sept rubriques ordinaires sont visibles. Les gestionnaires d'effectif et l'administration sont inaccessibles. Le fond animé et le logo validé restent présents.

L'adaptateur `js/core/env.js` remplace la connexion par des réponses locales : base et clé fictives, aucune transmission réseau, aucun compte ni donnée réels, blocage CSP des connexions et formulaires externes, notifications désactivées. Toute action inconnue est refusée. Les demandes fictives sont conservées en mémoire pendant la navigation puis effacées au rechargement. Les deux mois affichés (mois actuel et suivant) contiennent un planning fictif publié, services du matin et de l'après-midi, équipes et verset.

Recette navigateur : six largeurs (320,375,390,428,768,1024), ouverture de toutes les rubriques, navigation dans les mois et les dimanches, légende et changement de créneau, création d'une demande de vacances et réouverture de l'historique, profil paramètres, 22 éléments du fond chargés, logo 200 × 128 px, aucune erreur JavaScript et aucune requête Supabase réellement émise. Aucun changement de production ni de base test officielle.
