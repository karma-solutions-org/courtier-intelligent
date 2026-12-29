# Courtier Intelligent

[![NPM VERSION Badge](https://img.shields.io/badge/npm%20version-0.0.0-red)](https://github.com/karma-solutions-org/courtier-intelligent/blob/main/app/package.json)
![Statements](https://img.shields.io/badge/statements-91.11%25-brightgreen.svg?style=flat)
![Branches](https://img.shields.io/badge/branches-85.22%25-yellow.svg?style=flat)
![Functions](https://img.shields.io/badge/functions-83.57%25-yellow.svg?style=flat)
![Lines](https://img.shields.io/badge/lines-92.01%25-brightgreen.svg?style=flat)

SaaS back-office pour courtiers en assurance + extension Chrome **Courtier Intelligent – Remplissage auto** qui remplit les extranets des assureurs.

## Structure

| Dossier | Contenu |
|---|---|
| `app/` | Angular — back-office cabinet + console super-admin |
| `extension/` | Extension Chrome MV3 |
| `functions/` | Cloud Functions |
| `shared/` | Types partagés (modèle canonique, statuts…) |

## Branches

- `main` : production
- `develop` : intégration
- `feature/<Epic>-<description> (ex. feature/E0-fondations)` : un Epic = une branche = une PR vers `develop`

## Commits

`feat(E4): …`, `fix(E7): …`, `chore: …`, `docs: …`
