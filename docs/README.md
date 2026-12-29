# Docs de Courtier Intelligent

Documentation partagée de **Courtier Intelligent** : un SaaS pour les cabinets de courtage en assurance (back-office Angular) et une extension Chrome qui remplit les extranets des assureurs. Elle vit dans le repo front, et le backend y renvoie (`../courtier-intelligent/docs/`, D-02).

**Avant de planifier ou de construire quoi que ce soit**, dans l'un ou l'autre repo, lire [l'index des décisions](decisions/README.md), puis les décisions et les sections du [plan](plan/README.md) que la tâche touche (D-03).

## Où vit chaque chose

Chaque chose est écrite à un seul endroit. Ailleurs, une ligne la nomme et cite son numéro D-xx ou sa section ; tout le reste est une seconde copie, qui dérive.

| Où                                                              | Contient                                                                                          | Pas                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [decisions/](decisions/README.md)                               | Ce qui a été choisi et pourquoi, un fichier par décision, avec son statut                         | Comment le code l'applique ; les étapes du processus                      |
| [plan/](plan/README.md)                                         | Le produit et le système à travers les repos : architecture, ce qui est testé, jalons             | Le détail d'un choix (il cite la décision) ; les règles de code d'un repo |
| [WORKFLOW.md](WORKFLOW.md)                                      | Comment on travaille : tâches, critères d'acceptation, branches, PR, commits, releases, décisions | Les règles de code                                                        |
| [`PROJECT_ARCHITECTURE.md`](../PROJECT_ARCHITECTURE.md) (front) | Comment le code du front est écrit, construit et testé                                            | Les raisons (il cite le D-xx) ; le workflow (il renvoie à `WORKFLOW.md`)  |
| `README.md` du backend                                          | Les functions, les règles, les scripts ops, comment tester le backend                             | Idem                                                                      |

Les docs sont en français, et les entrées sont courtes.

Les autres fichiers de ce dossier (`RAPPORT-DUPLIX.md`, `back-end/`, les `*.rules`) sont antérieurs à cette organisation : à ranger dans `decisions/` ou `plan/` quand on y touche.

## Repos

| Repo                                                                                          | Rôle                                                                         | Stack                               |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------- |
| [courtier-intelligent](https://github.com/karma-solutions-org/courtier-intelligent)           | Back-office des cabinets (`app/`), extension Chrome (`extension/`), ces docs | Angular 22, SignalStore, Chrome MV3 |
| [courtier-intelligent-back](https://github.com/karma-solutions-org/courtier-intelligent-back) | Cloud Functions, règles Firestore / Storage, catalogue, émulateurs           | Firebase                            |

Projet Firebase de test : `aibs-partenaire-testing`, partagé avec d'autres applications (D-06). Émulateurs : projet `demo-courtier-intelligent`.

Tâches : https://github.com/orgs/karma-solutions-org/projects/46 (D-01)
