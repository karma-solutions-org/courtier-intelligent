# Décisions

Ce qui a été choisi pour Courtier Intelligent et pourquoi, un fichier par décision. Lire d'abord l'index ci-dessous, puis les décisions que la tâche touche. Quand une décision et le plan divergent, la décision gagne. Comment et quand une décision est enregistrée : [WORKFLOW.md](../WORKFLOW.md) § Décisions.

## Format

Un fichier `D-xx-<slug>.md`, avec le prochain numéro libre et quelques mots du titre comme slug :

```markdown
# D-xx — Le choix, en une phrase

- **Date :** aaaa-mm-jj
- **Statut :** Acceptée
- **S'applique à :** front, extension, backend ou tous

**Décision :** ce qui a été choisi ; des puces quand il y a plusieurs parties.

**Pourquoi :** les raisons.

**Conséquences :** si utile.
```

Une décision énonce le choix et ses raisons, pas ce qu'un autre fichier contient ([README des docs](../README.md) § Où vit chaque chose) : elle nomme où le code l'applique, par une ligne comme « Application : `PROJECT_ARCHITECTURE.md` § Tests ».

## Statuts

- **Acceptée :** choisie, pas encore construite et livrée. Mise à jour sur place tant qu'elle est affinée, sous le même numéro, puisque des tâches la citent.
- **En place :** construite et livrée, ou en vigueur pour une décision sur la façon de travailler. Un changement est une nouvelle décision, et celle-ci devient **Remplacée par D-xx**.
- **Remplacée par D-xx :** conservée, puisque des tâches et du code citent son numéro.

## Index

Écrit à partir du titre, du statut et du périmètre de chaque fichier par `npm run docs:index` (depuis `app/`) ; `npm run docs:check` échoue quand il n'est pas à jour ou qu'un fichier de `docs/` n'est pas formaté ; le job Linting de la CI le lance.

<!-- index:start -->

| D    | Décision                                                                                                                                  | Statut   | S'applique à              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------- |
| D-01 | [Les tâches des deux repos vivent sur GitHub Project #46](D-01-gestion-des-taches.md)                                                     | En place | tous                      |
| D-02 | [Les docs partagées vivent dans `docs/` du repo front](D-02-docs-partagees.md)                                                            | En place | tous                      |
| D-03 | [Les docs : un fichier par décision et par section du plan, chaque chose écrite à un seul endroit](D-03-un-fichier-par-entree.md)         | En place | tous                      |
| D-04 | [Les critères d'acceptation sont des scénarios Étant donné / quand / alors, gardés comme tests](D-04-criteres-etant-donne-quand-alors.md) | Acceptée | tous                      |
| D-05 | [Des tests E2E pour chaque fonctionnalité, contre les émulateurs du backend](D-05-e2e-pour-chaque-fonctionnalite.md)                      | Acceptée | front, extension, backend |
| D-06 | [Le projet Firebase de test est partagé : on ne déploie que les functions](D-06-projet-firebase-partage.md)                               | En place | backend, front            |
| D-07 | [La session est liée à l'`auth_time` du jeton ; une collision la ferme](D-07-session-liee-a-auth-time.md)                                 | En place | backend, front, extension |
| D-08 | [Le chat de la page d'accueil agit par les fonctions du projet, après confirmation](D-08-chat-par-fonctions-existantes.md)                | Acceptée | front, backend            |
| D-09 | [Le cabinet choisit ses extranets par produit ; aucun choix veut dire aucun](D-09-extranets-par-produit.md)                               | Acceptée | tous                      |
| D-10 | [L'Habitation démarre avec un questionnaire provisoire, sans assureur réel activé](D-10-habitation-questionnaire-provisoire.md)           | Acceptée | tous                      |
| D-11 | [Le serveur propose les actions du chat, l'app les exécute ; une conversation est gardée 3 mois](D-11-chat-propose-app-execute.md)        | Acceptée | front, backend            |

<!-- index:end -->
