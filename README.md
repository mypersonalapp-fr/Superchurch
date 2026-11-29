# Superchurch — Mon univers V0.3

Prototype web responsive de démonstration, conforme à l'organisation visuelle du cahier des charges V1.3. **Ne pas saisir de vraies données personnelles, notamment de mineurs.** Aucun contrôle d'accès serveur : les comptes fictifs sont interchangeables et les données restent dans le navigateur (localStorage). Les notifications sont simulées, non envoyées à d'autres appareils. Le logo est provisoire, sans fond noir.

## Tester
Ouvrir index.html dans un navigateur, ou lancer `python -m http.server 8000` dans ce dossier puis ouvrir http://localhost:8000. Pour Netlify : importer le dépôt, sans commande de build, dossier de publication `.`.

## Parcours de test
- Sarah : déclarer une absence, vérifier l'historique et le calendrier sur deux mois.
- Sarah : choisir le service du 6 décembre 2026, proposer un échange à Eva. Dans Profil changer pour Eva et accepter dans Notifications ou Planning > Mes échanges. Passer à Julie ou Admin pour confirmer. Vérifier le planning. La validation responsable est un choix provisoire.
- Sarah : remplir le carnet avec des prénoms fictifs. Essayer Compliqué sans commentaire, puis avec moins de 151 mots. Julie voit les bilans du groupe et peut exporter CSV/PNG ou imprimer en PDF ; Esther ne voit que son groupe et ne peut pas exporter.
- Admin : publier un enseignement, changer le verset, créer une réunion ou un document texte, attribuer un service.

## Avant toute utilisation réelle
Connecter authentification individuelle, base et stockage privés, règles d'accès côté serveur, notifications inter-utilisateurs et push, échanges atomiques, journal d'audit, sauvegardes. Définir les groupes, horaires, seuils d'encadrement, droits, circuit de validation et conservation des données. Importer les vrais membres et contenus seulement dans le système sécurisé. Prévoir gestion des échanges de compensation après service effectué, gestion complète des remplacements urgents, filtres statistiques détaillés, export XLSX, dépôt PDF/images, et tests multi-comptes et appareils. Le prototype ne satisfait pas encore ces critères de production. Les statistiques implémentées portent sur les bilans enfants, avec filtre mensuel/groupe.

## Organisation du code
Voir [le guide de lecture](docs/Guide_de_lecture.md). Les fonctionnalités de la V0.1 sont réparties dans des fichiers distincts.

## V0.3 — Messagerie Superchurch
`js/pages/messagerie.js` gère les publications officielles, les filtres par mois et thématique et les liens utiles. Seuls les comptes fictifs responsables publient. Les notifications et le stockage sont locaux ; les permissions devront être imposées côté serveur avant usage réel.
