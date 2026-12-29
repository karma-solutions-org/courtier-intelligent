# D-04 — Les critères d'acceptation sont des scénarios Étant donné / quand / alors, gardés comme tests

- **Date :** 2026-12-15
- **Statut :** Acceptée
- **S'applique à :** tous

**Décision :**

- **Une tâche fonctionnelle liste ses critères d'acceptation en scénarios Étant donné / quand / alors**, dans les mots de l'utilisateur, dans une section à part.
- **Sa PR transforme chaque scénario en un test au même libellé**, au niveau le plus bas qui le prouve (spec de composant, spec d'intégration contre les émulateurs, spec E2E), et le coche sur la tâche. À partir du merge, les tests sont les critères : un scénario qui change plus tard change dans son test, pas dans la tâche fermée.
- **Chaque test se lit comme un scénario, dans chaque repo** : son groupe nomme le contexte partagé (`étant donné …`), son titre commence par `doit`, et son corps est découpé en `// étant donné`, `// quand`, `// alors`.
- **Pas de runner Gherkin** (Cucumber, playwright-bdd) : les scénarios vivent dans les noms des tests.
- Application : `PROJECT_ARCHITECTURE.md` § Tests (front), README du backend § Tests ; comment les tâches portent les critères : [WORKFLOW.md](../WORKFLOW.md) § Gestion des tâches.

**Pourquoi :** des critères écrits avant le code disent quand une tâche est finie, et la revue vérifie chacun contre un test. Gardés seulement sur la tâche, ils s'écartent de ce que fait l'app ; gardés comme tests, ils échouent quand elle cesse de le faire. Un runner Gherkin ajouterait des fichiers `.feature` et des step definitions à synchroniser, pour une petite équipe. Repris de sg-ecommerce (D-47).
