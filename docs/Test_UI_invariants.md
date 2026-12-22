# Invariants de l’espace test Superchurch
- L’accueil administration et l’accueil moniteur de test utilisent les composants CSS natifs de l’application officielle. Aucun bouton d’accès au test ne doit être placé en bandeau surdimensionné en dehors des grilles.
- Toute nouvelle touche d’administration utilise `ad-tile` dans `ad-tiles` ; toute nouvelle touche moniteur utilise `mono-tile` dans `mono-tiles`. Les dimensions, la typographie, les espacements et le relief sont hérités de ces composants, sans surcharge individuelle.
- Les libellés restent courts, lisibles et complets. La signalisation de la base test est distincte du design des modules.
- Les retours internes remontent d'un écran dans le même espace. Le passage à l'espace officiel est explicite.
- L'environnement de test reste séparé, sans notification réelle. Aucun transfert de sa présentation vers la branche officielle.
