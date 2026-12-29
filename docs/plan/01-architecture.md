# 1. Architecture

| Partie         | Où                                | Rôle                                                                                             | Règles de code                                             |
| -------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Back-office    | `courtier-intelligent/app/`       | Cabinet (tableau de bord, dossiers, assurés, réglages, corbeille) et console super-admin         | [`PROJECT_ARCHITECTURE.md`](../../PROJECT_ARCHITECTURE.md) |
| Extension      | `courtier-intelligent/extension/` | Remplit les extranets des assureurs, capture les offres                                          | `extension/README.md`                                      |
| Types partagés | `courtier-intelligent/shared/`    | Modèle canonique, statuts, partagés par l'app, l'extension et les functions                      | —                                                          |
| Backend        | `courtier-intelligent-back/`      | Cloud Functions (`europe-west3`), règles Firestore / Storage, catalogue, scripts ops, émulateurs | README du backend                                          |

- **Source unique des règles Firestore :** `firestore.courtier-intelligent.rules` (front) ; le backend en génère `firestore.rules` et `firestore.shared.rules` (D-06).
- **Claims** préfixés `ci_` ; un compte = une session à la fois ; l'extension n'a jamais les droits de l'app. Détail : README du backend.
- **Environnements :** les émulateurs (`demo-courtier-intelligent`) pour les tests ; `aibs-partenaire-testing`, partagé, pour la recette (D-06) ; la release de `main` déploie en production.
