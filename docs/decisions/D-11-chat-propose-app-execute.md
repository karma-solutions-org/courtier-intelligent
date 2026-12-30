# D-11 — Le serveur propose les actions du chat, l'app les exécute ; une conversation est gardée 3 mois

- **Date :** 2026-12-30
- **Statut :** Acceptée
- **S'applique à :** front, backend

**Décision :**

- **La function `chat-envoyer` propose, l'app exécute.** Elle renvoie une réponse et au plus une action de la liste fermée (D-08). L'app l'exécute par ses services existants, puis en rend compte à `chat-terminerAction`, qui propose l'étape suivante sans appel d'IA.
- **L'IA n'est jamais crue sur parole.** Chaque valeur doit citer un extrait des messages du courtier, et le serveur vérifie cet extrait. Une valeur absente est demandée, une valeur impossible est refusée puis redemandée. Les identifiants viennent de la conversation, jamais de l'IA.
- **Un message est rangé avant l'appel à l'IA.** Si elle ne répond pas ou si le quota est atteint, il reste dans la conversation et se renvoie.
- **Une conversation est lisible par son seul courtier**, pas même par l'admin du cabinet, et **supprimée 3 mois après son dernier message**. Les clients et dossiers créés restent.
- **Le chat utilise le quota d'IA du cabinet** (`limits.appelsIaParMois`) : un message compte un appel, rendu s'il échoue.

**Pourquoi :** l'app a déjà les écrans, les services et les droits de chaque action ; les refaire côté serveur doublerait les contrôles. Une conversation contient des données personnelles : la garder plus longtemps n'apporte rien, le dossier porte déjà ce qui compte. La suppression est une function planifiée plutôt qu'une règle d'expiration Firestore, parce que seules les functions se déploient sur le projet partagé (D-06).

**Conséquences :** application : `functions/src/chat/` (backend), `shared/chat.ts` et `firestore.courtier-intelligent.rules` (front).
