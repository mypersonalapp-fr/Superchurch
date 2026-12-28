# Démonstration du véritable espace moniteur

Branche isolée de démonstration. Ne jamais fusionner cette branche dans main ou dans le test officiel.

Les fichiers de navigation, de planning, d'absences, de programme, d'annuaire, de matériel et les styles de la référence `bcf89d2282be272ab40ce4e3549a9a33b2313a45` sont conservés. Le profil Sarah Exemple est fictif, monitrice SK1 sans responsabilité ; sept rubriques ordinaires sont visibles. Les gestionnaires d'effectif et l'administration sont inaccessibles. Le fond animé et le logo validé restent présents.

L'adaptateur `js/core/env.js` remplace la connexion par des réponses locales : base et clé fictives, aucune transmission réseau, aucun compte ni donnée réels, blocage CSP des connexions et formulaires externes, notifications désactivées. Toute action inconnue est refusée. Les demandes fictives sont conservées en mémoire pendant la navigation puis effacées au rechargement. Les deux mois affichés (mois actuel et suivant) contiennent un planning fictif publié, services du matin et de l'après-midi, équipes et verset.

Recette navigateur : six largeurs (320,375,390,428,768,1024), ouverture de toutes les rubriques, navigation dans les mois et les dimanches, légende et changement de créneau, création d'une demande de vacances et réouverture de l'historique, profil paramètres, 22 éléments du fond chargés, logo 200 × 128 px, aucune erreur JavaScript et aucune requête Supabase réellement émise. Aucun changement de production ni de base test officielle.

## Ajustements après validation de la maquette
- Boutique : catalogue des 106 articles génériques vérifiés, six catégories, identifiants fictifs. Aucun tarif, commande ou renseignement de membre réel importé.
- Activités et messages : réutilisation de la véritable vue `mountActivities` (`planning-activities.js`), cartes par dimanche avec message du matin et activité de l'après-midi, détail à l'ouverture, mois sélectionnable et archives. Exemples fictifs uniquement.
- Accueil : hauteur des cases ajustée au viewport, logo et rubriques conservés, aucune barre de défilement inutile. Tests 320×568, 375×667, 390×844, 428×760/820/926, tablette et ordinateur ; tous les éléments d'accueil visibles. Si une taille exceptionnelle ne peut pas contenir les commandes accessibles, le défilement reste disponible.
- Régression navigateur : 106 articles et six catégories, sélection de matériel, programme original et archives, planning et absence enregistrée, accès standard. Zéro erreur JavaScript, zéro accès aux bases réelles.

## Moniteur désigné pour l’effectif
Ajouter `?effectif=1` à espace.html. Le profil fictif Sarah est désigné pour le SK1, dimanche matin simulé ; sans ce paramètre l’espace ordinaire approuvé demeure inchangé. Le composant réel mono-counter.js utilise un registre inventé en mémoire et une transmission locale idempotente, filtrée sur le service autorisé. Aucun appel réseau, fiche médicale historique, groupe sélectionnable ou droit de gestion globale. Le bilan ne peut pas être transmis tant que des enfants restent en attente.

- Appel en deux colonnes sur mobile : filles à gauche, garçons à droite ; commandes Présent/Absent de 44 px minimum et marge intérieure contrôlée.

## Profil Andrea
`?profil=andrea` : espace moniteur identique avec habilitation fictive de gestion du matériel. Exemples inventés : demandes à traiter, avis favorable transmis à Afie (24 h par étape), achats autorisés, factures manquantes ou reçues, remboursement clôturé, refus et annulation archivés. Réponses serveur fictives : aucune notification réelle ni opération financière. Le profil n’obtient ni administration générale, ni accès aux effectifs globaux.

- Statistiques Andrea : quatre indicateurs en deux colonnes, répartition par groupe en cartes compactes, rapports sur écran distinct ; état vide démontrable via `?profil=andrea&vide=1`.

- Cinq maquettes réellement navigables via `?profil=andrea&maquette=1…5` (carnet latéral, tableau de bord, classeur, parcours, bureau). Données et actions fictives partagées, onglets non répétés dans les sous-pages ; distinction factures à recevoir, remboursements prêts et archives.

- Carnet retenu : sept onglets latéraux agrandis, alignés en hauteur avec la page, limités à 850 px et à la hauteur de l'écran pour une page exceptionnellement longue.

## Portefeuille anglais validé
Le même carnet est ouvert pour Andrea, Afie et Ashley (administration) en ajoutant `portefeuille=1` et le profil fictif. La page d'administration ouvre directement Matériel via son vrai menu. Andrea donne son avis initial et gère factures/remboursements ; Afie décide après avis favorable ; l'administrateur observe sans décider ni rembourser. Les actions interdites sont refusées par le serveur simulé. Cette démonstration isolée ne configure aucun droit Supabase réel et ne doit pas être fusionnée dans main.

### Ergonomie commune (révision 6)
Un seul en-tête et une seule flèche de retour au-dessus de la page, logo commun 180 × 104 px (155 × 80 px sur les écrans courts), onglets 62–72 px de large et cibles d'au moins 44 px, cartes et typographie moins épaisses. Les écrans principaux tiennent sur un écran iPhone 428 × 730 ; les formulaires longs défilent verticalement si nécessaire. Aucun défilement horizontal. Les droits restent inchangés.

### Tableau de bord n°2
Le choix `tableau=1` ouvre la deuxième maquette sans onglets verticaux pour Andrea, Afie et l’administration. Les six cartes de suivi et les deux cartes personnelles utilisent les mêmes droits et données fictives que le carnet, avec le même en-tête et le retour supérieur. Le carnet reste uniquement disponible pour comparaison via `portefeuille=1`.

## Abigaïl — gestion des effectifs
Profil de démonstration `profil=abigail`, même espace moniteur et même interface Effectif. La permission fictive donne le sélecteur de groupe, les bilans, les retards, la régularisation, le registre, les fiches allergies, statistiques et exports. Aucun menu d'administration, planning Studio, validation matériel générale, suppression globale ni accès Supabase. Toutes les données d'enfants, les bilans et les informations médicales sont fictifs, les actions ne vivent qu'en mémoire.
