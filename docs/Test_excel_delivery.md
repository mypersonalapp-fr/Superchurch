# Superchurch — livraison test uniquement
Branche `test-excel-activities` : la configuration utilise exclusivement Superchurch Test. Aucun appel de publication officielle n'est nécessaire.
- Route `tests/activities-preview.html?test=1` : import, vérification, publication simulée, alertes, journal et aperçu personnel.
- `espace.html` : accès test et Messages & Activités ; section planning importé consultable depuis Calendrier.
- RPC `sc_test_api(action,data)` : `directory`, `publish`, `state`, `resync`, `personal`. Migration dans docs/sql/test_excel_delivery.sql, exclusivement sur le projet test. Les écritures sont limitées aux tables privées sc_test_* ; pas de transport réel.
- Le renvoi exige une fiche active, un nom, un e-mail valide, un compte confirmé rattaché et un profil de connexion. Les affectations restent stockées si l'un de ces critères manque.
- Les réunions non classifiées nécessitent une décision de contrôle. Les marqueurs collectifs sont signalés. Les pictogrammes d'activité servent de repli.
- Pour rejouer les tests unitaires : `node --test tests/test-planning-model.mjs`.
- Tests SQL réalisés sous transaction annulée : annuaire, publication du classeur, réimport identique, alertes et renvoi, refus membre ordinaire, autorisation Afie, réunions par rôle/groupe, absence de nouvelles lignes de notifications réelles.
- La mise en ligne Netlify est séparée du commit et dépend des crédits du compte. Aucun déploiement de production ne doit être lancé à partir de cette branche.
