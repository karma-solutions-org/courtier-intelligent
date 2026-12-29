# D-06 — Le projet Firebase de test est partagé : on ne déploie que les functions

- **Date :** 2026-12-15
- **Statut :** En place
- **S'applique à :** backend, front

**Décision :** `aibs-partenaire-testing` sert aussi à aibs-partenaire et compli-scan. Le backend n'y déploie que ses functions (codebase `courtier-intelligent`) ; ses règles Firestore / Storage servent aux émulateurs et sont collées à la main dans la console (`firestore.shared.rules`). Les tests automatisés tournent sur le projet `demo-courtier-intelligent` des émulateurs, jamais sur un projet réel.

**Pourquoi :** un `firebase deploy` sans `--only` remplacerait les règles des autres applications. Détail : README du backend § Projet Firebase partagé.
