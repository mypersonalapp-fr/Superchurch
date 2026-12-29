# SC-STATS-001 — Une interface, des droits distincts

## Règle

Le composant `stats-moniteur.js` est partagé par les profils moniteurs habilités. Le menu Administration et son ancien composant Statistiques sont maintenus à l'identique, conformément à la correction d'Ashley du 29 décembre. Chaque famille statistique est une case ouvrant son propre écran. Aucun ajout automatique de graphique financier à la suite d'une page d'effectifs en erreur. La case Matériel appelle exactement le composant `renderSupplyStats` déjà utilisé dans le module Matériel ; il ne s'agit pas d'une copie des données.

| Profil | Statistiques générales | Matériel | Actions / confidentialité |
|---|---|---|---|
| Ashley, mode moniteur | Vue d'ensemble, Enfants, Effectifs, Moniteurs, Alertes, Allergies, Exports, Matériel | même composant | supervision ; aucun droit de validation financière accordé par cet écran |
| Ashley, mode administration | inchangé : interface existante | inchangé pour ce chantier | administration des comptes et droits existants ; aucune refonte du menu admin |
| Afie | mêmes huit cases qu'Ashley monitrice | même composant | validation du matériel après Andrea, conformément à son rôle |
| Abigaïl | sept cases sans Matériel | demandes personnelles uniquement | gestion, consultation, export des effectifs confidentiels habilités |
| Andrea | pas de statistiques générales sans habilitation supplémentaire | statistiques du matériel dans son espace de gestion | validation initiale, factures et remboursements |
| Mono standard | aucune statistique globale | demandes personnelles uniquement | aucun accès à la statistique confidentielle |
| Responsable de groupe / adjointe | aucune statistique confidentielle globale sans habilitation spécifique | selon mission | seuls agrégats autorisés de son groupe ; circuit de relance et autres droits à traiter séparément |

La case Statistiques globale côté moniteur dépend de la réponse serveur `effectif_can_manage` ; la case Matériel dans Statistiques dépend de `supply_role`. Les fichiers médicaux ne sont chargés qu'à l'ouverture du dossier Allergies. La fonction de lecture proposée `effectif_stats_allergies` est refusée hors des gestionnaires habilités. Les données indisponibles ne valent pas zéro ; un incident effectifs ne masque pas les intitulés ni la consultation indépendante du matériel. La consultation n'accorde aucun nouveau droit de décision. À la demande d’Ashley, la case Statistiques des effectifs reste aussi accessible dans Effectif, avec Export Excel. Les deux accès portent sur les mêmes données. Les cases des menus moniteur ont un contenu centré horizontalement et verticalement. Le composant administratif original conserve sa case et sa navigation. Le nouvel endpoint effectif_stats_overview reproduit le calcul existant, avec habilitation effectif_can_manage au lieu de is_admin, sans modifier l'endpoint réservé à l'administration. Les tables Enfants sont opaques et le menu Statistiques est centré.

## Limites de mise en service

Au 29/12, la base officielle autorise les gestionnaires effectifs Ashley (admin), Afie et Abigaïl. Afie et Andrea ne disposent pas encore d'une association de compte de connexion vérifiée ; les recettes utilisent exclusivement des données fictives. Le nouvel endpoint de lecture d'allergies est préparé, non appliqué en production. La politique existante de lecture brute des bilans inclut des destinataires de rapport et doit faire l'objet d'un contrôle complémentaire avec le droit de consulter le seul groupe pour les responsables. Le registre historique existant doit également être harmonisé avec l'habilitation des trois gestionnaires. Les modifications UI ne prétendent pas résoudre les règles serveur historiques et aucune donnée réelle n'est modifiée.
