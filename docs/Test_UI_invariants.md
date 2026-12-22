# Invariants de l’espace test Superchurch
- L’accueil administration et l’accueil moniteur de test utilisent les composants CSS natifs de l’application officielle. Aucun bouton d’accès au test ne doit être placé en bandeau surdimensionné en dehors des grilles.
- Toute nouvelle touche d’administration utilise `ad-tile` dans `ad-tiles` ; toute nouvelle touche moniteur utilise `mono-tile` dans `mono-tiles`. Les dimensions, la typographie, les espacements et le relief sont hérités de ces composants, sans surcharge individuelle.
- Les libellés restent courts, lisibles et complets. La signalisation de la base test est distincte du design des modules.
- Les retours internes remontent d'un écran dans le même espace. Le passage à l'espace officiel est explicite.
- L'environnement de test reste séparé, sans notification réelle. Aucun transfert de sa présentation vers la branche officielle.

- Les accueils administration et moniteur d'un compte autorisé à changer d'espace affichent en haut une flèche compacte. Les sous-pages remontent d'un niveau, l'accueil revient au sélecteur des trois espaces, sans supprimer la session.
- Le Planning Studio de test ouvre le même document embarqué et la même feuille de style que le Studio officiel. La vérification Excel est en lecture seule : mêmes cartes, dates, périodes et couleurs de groupe, sans inventer des affectations ou simuler une édition. Les actions de validation restent dans l'espace test.
