# Charte Superchurch — à lire AVANT toute modification d'écran

Objectif : aucun écran ne se déforme ni ne se décale quand on touche à l'appli.

## Règles
1. **Une seule case modèle.** Même taille, même forme, même espace partout (`css/charte.css`, classes `sc-grille` / `sc-case`). Pas de case refaite pour un écran.
2. **Espaces et polices pris dans `css/charte.css` uniquement** : espaces 6 / 10 / 14 px ; polices 22 (titre de page), 16 (titre de case), 14 (texte), 12 (petite indication). Jamais de valeur au hasard (13 px, 17 px…).
3. **Grille fixe** : 3 colonnes égales, dernière rangée centrée.
4. **Aucun espace réservé pour du contenu absent.** Un bloc vide disparaît (`sc-bloc-vide`), il ne laisse pas de trou.
5. **Pas de style collé dans une page HTML pour corriger un autre écran** (ex. `<style>` dans `espace.html`). Les styles vont dans les fichiers `css/`, et on corrige à la source plutôt que par un `!important` de plus.
6. **Même rangement pour tous les profils** (Admin, Responsable, Moniteur, Aide, Formation) : seul le nombre de cases change, jamais la place du titre, du calendrier ou du début des cases.
7. Aucun mot coupé, rien qui dépasse de l'écran, pas de grand vide (notamment en bas).
8. Non cliquable = à plat (ne ressemble pas à un bouton). Cases, jamais de lignes ni de listes en rangées.
9. Avant de changer l'affichage d'un écran : montrer une maquette interactive à Ashley et attendre son accord.
10. Après chaque modification : changer le `?v=` du fichier touché et le nom de cache dans `sw.js`, puis vérifier une capture de chaque profil.

## Travail à plusieurs assistants
Un autre assistant pousse aussi dans ce dépôt : toujours `git pull --rebase origin main` avant de modifier ou d'envoyer.

## Contrôle automatique
À chaque envoi, `tools/controle-charte.mjs` (GitHub Actions) vérifie le code et refuse tout ajout de `<style>` dans une page, de `!important`, de polices à virgule ou de largeurs fixes trop grandes. Pour garder un progrès : `node tools/controle-charte.mjs --maj`.

Le robot `tools/robot-profils.py` ouvre l'accueil ET chaque écran (Planning, Absences, Équipe, Matériel, Effectif, administration, Planning Studio…) avec les profils Admin, Responsable, Monitrice et Aide (données factices) et refuse : écran qui dépasse, élément hors de l'écran, mot coupé, police de plus de 24 px, cases de tailles différentes, vide de plus de 24 px entre le calendrier et les cases. Les captures sont jointes à chaque contrôle.


## Retour en arrière automatique
Si une modification déforme l'affichage alors que la précédente était bonne, et qu'elle ne touche que l'affichage (css, js, pages html), elle est annulée par un nouveau retour (`git revert`, rien n'est effacé de l'historique), le cache de l'appli est renouvelé et un fichier `A-REFAIRE.md` indique quoi refaire. La base de données n'est jamais touchée par ce retour. Un assistant qui ouvre le dépôt lit `A-REFAIRE.md` et refait la demande sans le défaut.
