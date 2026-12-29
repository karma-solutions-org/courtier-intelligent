---
name: add-task
description: Ajoute une tâche au GitHub Project #46 (la liste de tâches de Courtier Intelligent pour le front, l'extension, le backend et le travail hors repos), avec ses champs, à sa place dans l'ordre de développement, et enregistre ce qu'elle change dans docs/ (plan, décisions) et PROJECT_ARCHITECTURE.md. À utiliser quand l'utilisateur lance /add-task ou demande d'ajouter, créer ou planifier une tâche.
argument-hint: <la tâche ; éventuellement son app, sa priorité>
---

Ajoute la tâche que décrit l'utilisateur au [Project #46](https://github.com/orgs/karma-solutions-org/projects/46), comme le dit [`docs/WORKFLOW.md`](../../../docs/WORKFLOW.md) § Gestion des tâches, puis enregistre ce qu'elle change dans les docs. Plusieurs tâches dans une demande : traiter chacune, et les placer aussi les unes par rapport aux autres.

La tâche : $ARGUMENTS

`node app/scripts/project.mjs` lit et modifie le projet (son en-tête liste les commandes) ; il faut `gh` connecté avec le scope `project`. S'il manque, demander à l'utilisateur de lancer `gh auth refresh -s project`.

## 1. Lire avant d'écrire

- `docs/WORKFLOW.md` § Gestion des tâches : les champs, l'ordre, les descriptions.
- [L'index des décisions](../../../docs/decisions/README.md), puis les décisions que la tâche touche, et les sections du [plan](../../../docs/plan/README.md) concernées.
- `node app/scripts/project.mjs list` pour les tâches ouvertes dans l'ordre (`--all` ajoute les terminées). Chercher une tâche qui couvre déjà celle-ci : si oui, le dire et la mettre à jour plutôt que d'en ajouter une seconde.

## 2. Définir la tâche

- **Où elle vit :** une issue du repo dont elle change le code : `courtier-intelligent` (app, extension, `shared/`) ou `courtier-intelligent-back`. Le travail hors repos (comptes, cabinets clients, Chrome Web Store) est un brouillon. Une fonctionnalité qui a besoin d'une collection ou de champs fait deux tâches, celle du backend d'abord : ajouter les deux.
- **Titre :** Conventional Commits, avec la portée du domaine (`feat(dossiers): comparer les offres`). Un brouillon est une phrase simple.
- **Champs** (App, Module, Type, Priority, Size…) : les options que liste `node app/scripts/project.mjs fields`. Quand aucun Module ne convient, en ajouter un comme le dit WORKFLOW.
- **Status :** `Backlog`, sauf si l'utilisateur dit qu'elle est prête ou en cours.

## 3. Écrire la description

Courte, avec le template du repo (`.github/ISSUE_TEMPLATE/task.md`) : ce que fait la tâche en une ou deux lignes, en citant les D-xx qui la fondent, puis `## Étapes` en checklist quand il y en a plusieurs. Nommer les tâches des autres repos dont elle dépend (`back #16`, `front #72`). Une fonctionnalité se termine par son étape de tests (D-05 : unitaires, intégration et E2E).

**Les critères d'acceptation** (D-04) sont écrits quand la tâche est la prochaine et validés avec le responsable, pas maintenant : laisser la section de côté, sauf si l'utilisateur a donné des scénarios, qui entrent alors tels quels, un Étant donné / quand / alors par case.

## 4. La créer et la placer

1. Écrire le corps dans un fichier du scratchpad, puis : `gh issue create -R karma-solutions-org/<repo> --title "…" --body-file <fichier>`, puis `node app/scripts/project.mjs add <url de l'issue>`. Un brouillon : `node app/scripts/project.mjs add-draft "<titre>" <fichier>`.
2. `node app/scripts/project.mjs set <repo>#<n> Status=… App=… Module=… Type=… Priority=… Size=…`.
3. **La placer là où elle sera développée**, jamais à la fin par défaut : `node app/scripts/project.mjs move <élément> <celui qu'il suit>`. Elle suit ce dont elle dépend (la tâche backend avant celle du front, une mise en place avant ce qui l'utilise).
4. Vérifier avec `node app/scripts/project.mjs list` qu'elle est entre les tâches voulues.

## 5. Enregistrer ce qu'elle change dans les docs

Chaque chose est écrite une fois ([`docs/README.md`](../../../docs/README.md) § Où vit chaque chose) :

- **Change-t-elle le plan ?** Alors la section du plan qui décrit ce qu'elle change.
- **Prend-elle une décision ?** Un nouveau `docs/decisions/D-xx-<slug>.md` au prochain numéro, puis `npm run docs:index` depuis `app/`. Quand le choix est encore ouvert, proposer les options avec une recommandation et laisser l'utilisateur choisir.
- **Change-t-elle la façon d'écrire le code ?** Alors la règle va dans la section de `PROJECT_ARCHITECTURE.md` (ou du README backend), en citant la décision.
- Sinon, pas de modification des docs.

Ne pas commiter : l'utilisateur commite lui-même.

## 6. Compte rendu

Dire ce qui a été ajouté (WORKFLOW : annoncer chaque changement) : le lien et le titre de la tâche, ses champs, où elle se place (entre quelles tâches) et pourquoi, et les docs modifiées, ou qu'aucune ne l'a été.
