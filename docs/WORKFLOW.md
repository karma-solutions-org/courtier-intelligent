# Workflow

## Gestion des tâches : GitHub Project #46

https://github.com/orgs/karma-solutions-org/projects/46 est la seule liste de tâches des deux repos (D-01). La consulter avant de commencer une tâche, et y ajouter une tâche dès qu'on la découvre.

**`/add-task`** dans Claude Code, depuis ce repo (`.claude/skills/add-task/`), ajoute une tâche comme le dit cette section : ses champs, sa place dans l'ordre, et ce qu'elle change dans les docs. `node app/scripts/project.mjs` lit et modifie le projet en ligne de commande (la liste dans l'ordre, les champs, placer un élément).

- **Les tâches de code** sont des issues dans leur repo, ajoutées au projet. Les titres suivent Conventional Commits (`feat(dossiers): comparer les offres`), pour que le titre du squash de la PR serve à release-please (§ Commits et releases).
- **Le travail hors des repos** (cabinets clients, comptes Firebase, Chrome Web Store) est un brouillon (draft item) du projet.
- **Champs de chaque tâche :** Status, App, Module, Type, Priority, Size, listés avec leurs options par `node app/scripts/project.mjs fields`. Pas de labels.
  - **App :** `App::Front` (`app/`), `App::Extension` (`extension/`), `App::Backend` (`courtier-intelligent-back`), `App::Outside` (hors des repos). Quand aucune option de Module ne convient, en ajouter une en passant les ids des options existantes à `updateProjectV2Field`, pour que les tâches gardent leur valeur.
- **Status :** une nouvelle tâche commence en `Backlog`, sauf si elle est prête à développer.
- **Ordre :** la vue « Next To Do » n'a pas de tri, elle montre l'ordre manuel du projet. Le garder dans l'ordre où l'on développera ; placer une nouvelle tâche là où elle doit aller, pas à la fin par défaut.
- **Les descriptions sont courtes** : seulement le nécessaire, avec une checklist quand la tâche a plusieurs étapes. Le template de chaque repo (`.github/ISSUE_TEMPLATE/task.md`) donne les sections.
- **Une tâche fonctionnelle liste ses critères d'acceptation** en scénarios Étant donné / quand / alors, une case chacun, dans les mots de l'utilisateur (D-04). Ils sont écrits quand la tâche est la prochaine, validés avec le responsable avant de créer sa branche, pas quand on l'ajoute. Sa PR transforme chacun en test du même libellé et le coche ; à partir du merge, les tests sont les critères et la tâche n'est plus modifiée.
- **Ouvrir une PR en brouillon dès que la branche d'une tâche est poussée**, et passer la tâche en `In progress`.
- **Une PR issue d'une tâche reprend son titre et sa description**, et la lie (`Closes #n`). Un élément coché sur la PR est coché sur la tâche en même temps.
- **Réglages des repos, identiques pour les deux :** squash merge uniquement ; le commit squashé prend le titre et la description de la PR ; branches supprimées au merge. `main` exige que les checks CI du repo passent sur une branche à jour. La tâche qui ajoute un check CI le rend aussi obligatoire.
- **Annoncer chaque changement** : qui ajoute ou modifie une tâche (personne ou session Claude Code) le dit.
- **Une collection arrive avec ses règles** : la tâche qui ajoute une collection ou des champs ajoute aussi ses types partagés (`shared/`), ses règles de sécurité et leurs tests, dans la même PR (une fonctionnalité du front a une PR backend à côté).
- **Une fonctionnalité arrive avec ses tests** (D-05) : unitaires, d'intégration et E2E, dans la même PR.
- **Une tâche est finie quand elle marche sur l'environnement de test**, déployée par la CI, pas seulement en local.

## Commits et releases

- **Les commits et titres de PR suivent Conventional Commits**, avec la portée du domaine (`feat(assures): …`) ; un changement cassant est marqué par `!`.
- **Les PR sont squashées, et release-please crée les releases depuis `main`.** Un titre `refactor:` ne crée pas de release : une PR qui corrige des bugs sous un tel titre les liste dans un bloc `BEGIN_COMMIT_OVERRIDE`.
- **Ne jamais modifier une version, un `CHANGELOG.md` ou les badges du README à la main** : release-please et la CI les écrivent.

## Décisions

Quand une décision est prise, l'enregistrer dans la même session, dans la PR en cours : un nouveau fichier dans [decisions/](decisions/README.md), dont le README donne le format et les statuts ; l'index réécrit par `npm run docs:index` (depuis `app/`) ; et la section du [plan](plan/README.md) qu'elle change. Ne pas compter sur la mémoire locale de Claude Code : elle reste sur un seul PC.

**Chaque chose est écrite une fois**, là où le [README](README.md) § Où vit chaque chose le dit. Une décision sur la façon d'écrire le code énonce le choix en une ou deux lignes et nomme la section de `PROJECT_ARCHITECTURE.md` (ou du README backend) qui porte la règle ; celle-ci cite le numéro de la décision au lieu de répéter ses raisons.

Les docs et les tâches décrivent le plan **actuel**, pas comment on y est arrivé. Une décision Acceptée est mise à jour sur place, sous le même numéro, puisque des tâches la citent ; une décision En place est changée par une nouvelle décision, qui la remplace.

## Installation locale

Cloner les repos côte à côte ; les docs et les scripts de test s'appuient sur ces chemins relatifs :

```
karma-solutions-org/
  courtier-intelligent/              contient aussi ces docs (docs/)
  courtier-intelligent-back/         émulateurs utilisés par les tests d'intégration et E2E du front
  aibs-partenaire-web-and-desktop/   référence : architecture du front
  ngx-sg/                            providers, features SignalStore
```
