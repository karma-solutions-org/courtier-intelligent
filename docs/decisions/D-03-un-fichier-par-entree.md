# D-03 — Les docs : un fichier par décision et par section du plan, chaque chose écrite à un seul endroit

- **Date :** 2026-12-15
- **Statut :** En place
- **S'applique à :** tous

**Décision :**

- **Un fichier par décision** dans `docs/decisions/`, avec sa date, son statut (Acceptée, En place, Remplacée par D-xx) et son périmètre. **L'index** de `docs/decisions/README.md` est généré à partir de ces fichiers par `npm run docs:index`.
- **Un fichier par section du plan** dans `docs/plan/`, numérotés dans l'ordre de lecture.
- **Une session lit d'abord l'index**, puis seulement les décisions et sections que sa tâche touche.
- **Chaque chose est écrite à un seul endroit**, celui que nomme [le README des docs](../README.md) § Où vit chaque chose. Ailleurs, elle est citée par une ligne et son numéro, jamais copiée.

**Pourquoi :** lire toute la documentation à chaque session coûte cher et grossit avec le projet ; les règles écrites deux ou trois fois dérivent. Un index écrit à la main dériverait de la même façon, d'où sa génération.
