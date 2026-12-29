# D-08 — Le chat de la page d'accueil agit par les fonctions du projet, après confirmation

- **Date :** 2026-12-24
- **Statut :** Acceptée
- **S'applique à :** front, backend

**Décision :**

- **La page d'accueil est un chat**, à la place du tableau de bord ; le contenu du tableau de bord passe dans une page « Suivi ».
- **L'IA ne fait que proposer des actions d'une liste fermée**, qui reprennent les fonctions du projet : client, dossier, réponses, documents, besoin, tarification.
- **Le courtier confirme aux moments importants** : avant de créer le client et le dossier, avant d'enregistrer des réponses (un résumé par groupe, pas question par question), avant de lancer la tarification. Chercher, lire un document ou afficher des tarifs ne demande rien.
- **La recommandation s'appuie sur les seules offres validées**, avec leur score et leurs écarts avec le besoin ; le courtier décide.
- **L'historique est propre à chaque courtier.** Sa durée de conservation reste à fixer.

**Pourquoi :** l'IA peut mal comprendre une phrase ou mal lire un document, et une erreur créerait un mauvais client ou fausserait un tarif. Tout confirmer serait trop lent, ne rien confirmer trop risqué. Passer par les fonctions existantes garde les mêmes contrôles et les mêmes droits que le parcours actuel. Un tarif lu par l'extension peut être faux tant que le courtier ne l'a pas vérifié.
