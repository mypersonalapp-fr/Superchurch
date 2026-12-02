# Import Excel du planning

Décision fonctionnelle : le fichier de décembre fourni est un exemple de test, jamais un planning officiel ni un fichier à archiver.

- Deux modes : saisie directe ou import XLSX.
- Lire uniquement la feuille de planning sélectionnée, jamais les contacts ou autres feuilles.
- Traiter le fichier en mémoire côté navigateur ; aucun upload du fichier original vers Supabase Storage, GitHub ou un serveur. Libérer les références au fichier et au classeur après extraction ou annulation. Ne conserver ni fichier ni contenu brut dans le stockage local.
- Transformer les dates, créneaux, sections, regroupements et affectations en brouillon structuré. Identifier enseignant, second, moniteur, aide et formation ; ne jamais déduire une fonction ambiguë sans contrôle.
- Vérifier correspondance des membres, homonymes, dates, doublons, absences, regroupements et conflits avec planning existant. Prévisualiser le tableau et permettre correction manuelle. Ne pas écraser un planning publié silencieusement.
- Seule l'administratrice valide l'import et publie le planning après contrôle. Avant validation, aucun changement du planning officiel ni notification. Contrôle serveur obligatoire lors du raccordement authentifié.
- Après validation, conserver uniquement les données structurées du planning et les métadonnées minimales de validation (acteur, date, statut), jamais le fichier source. Annulation : abandonner le brouillon d'import.
- Notifications après publication réussie uniquement.

État : spécification validée par la demande utilisateur ; parseur XLSX, interface de correction, contrôle serveur et publication transactionnelle restent à implémenter. Le fichier test n'est pas ajouté au dépôt.
