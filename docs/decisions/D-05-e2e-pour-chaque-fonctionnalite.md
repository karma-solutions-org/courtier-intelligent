# D-05 — Des tests E2E pour chaque fonctionnalité, contre les émulateurs du backend

- **Date :** 2026-12-15
- **Statut :** Acceptée
- **S'applique à :** front, extension, backend

**Décision :**

- Le front teste comme `aibs-partenaire-web-and-desktop` et sg-ecommerce : tests unitaires (Vitest), tests d'intégration contre les émulateurs, et **des scénarios E2E Playwright pour chaque fonctionnalité**, ajoutés dans la PR qui la construit.
- Les E2E tournent contre les émulateurs Firebase (auth, firestore, functions, storage) lancés depuis le checkout `../courtier-intelligent-back` (un script `with-emulators`, un seul worker puisque les tests partagent les émulateurs), sur chaque PR en CI et avant chaque déploiement.
- L'app est servie dans une configuration `e2e` (`environment.e2e.ts`) branchée sur les émulateurs ; chaque test part d'émulateurs vidés puis remplis (cabinet, membres et leurs claims `ci_`, catalogue).
- L'extension garde ses tests Vitest ; ses parcours avec l'app (connexion, jobs de tarification) sont couverts par des E2E sur ses extranets de démo.
- Le backend garde ses tests unitaires, de règles et d'intégration ; les E2E du front couvrent les parcours qui traversent les deux.
- Application : `PROJECT_ARCHITECTURE.md` § Tests.

**Pourquoi :** les bugs qui coûtent cher (un cabinet qui lit les données d'un autre, une session unique qui saute, une offre mal capturée) se trouvent là où l'UI, les règles et les functions se rencontrent, ce que seuls les E2E atteignent. Le prix est le temps de CI.
