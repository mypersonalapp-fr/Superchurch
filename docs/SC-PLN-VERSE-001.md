# SC-PLN-VERSE-001
- Retirer un planning publié appelle la suppression du verset du même mois dans la même transaction, par le mécanisme de versement existant. Les autres mois et brouillons restent inchangés.
- L'accueil ne rend visible que le verset d'un mois réellement publié, même pour un membre sans service personnel.
- L'éditeur peut sauvegarder le verset avant la publication ; il est masqué sur l'accueil jusque-là.
- Planning Studio vide le champ après confirmation du retrait, invalide les lectures anciennes et informe l'accueil sans rechargement. Retour et visibilité actualisent aussi l'accueil.
- La migration d'installation ne supprime pas automatiquement les données anciennes. Correction ciblée d'un ancien verset orphelin : uniquement après contrôle du mois, absence de planning/brouillon et horodatage inchangé.
- Recette SQL transactionnelle avec données fictives : mois voisin conservé, droit de retrait contrôlé, publication visible par moniteur non affecté, absence d'affichage avant et après retrait.
