# 2. Tests

### 2.1 Règles Firestore et Storage — avec chaque collection

Contre les émulateurs, avec les SDK clients. Un cabinet A ne lit jamais les dossiers, assurés ou offres du cabinet B ; sans claim `ci_cabinet_id`, rien n'est lisible ; l'extension n'écrit que ce que ses règles lui laissent. Une collection n'est mergée qu'avec ses tests de règles (WORKFLOW § Gestion des tâches).

### 2.2 Cloud Functions

Tests unitaires (catalogue, limites, questionnaire, comparaison) et d'intégration contre les émulateurs (session unique, dossiers, extension, `ia-proxy`, scripts ops).

### 2.3 E2E Playwright pour chaque fonctionnalité (D-05)

Chaque fonctionnalité ajoute ses scénarios dans la PR qui la construit, contre les émulateurs du backend, sur chaque PR et avant chaque déploiement.

Les critères d'acceptation d'une fonctionnalité sont des scénarios Étant donné / quand / alors sur sa tâche, chacun gardé comme test au niveau le plus bas qui le prouve, E2E quand il traverse des pages ou atteint le backend (D-04).

**Du critère au test**, par exemple :

- La tâche : `- [ ] **Étant donné** un dossier avec deux offres, **quand** le courtier ouvre la comparaison, **alors** les deux offres s'affichent côte à côte`
- Le test (`app/e2e/dossiers.spec.ts`) :

```ts
test.describe('étant donné un dossier avec deux offres', () => {
  test.beforeEach(async () => {
    await seedDossierWithOffers(2);
  });

  test('doit afficher les deux offres côte à côte quand le courtier ouvre la comparaison', async ({
    page,
  }) => {
    // quand
    await page.goto(`/dossiers/${_DOSSIER_ID}`);
    await page.getByRole('tab', { name: 'Comparaison' }).click();

    // alors
    await expect(page.getByRole('article')).toHaveCount(2);
  });
});
```

La PR coche le critère sur la tâche ; à partir du merge, c'est le test qui fait foi.

### 2.4 Parcours prioritaires

Le parcours le plus important : connexion → nouveau dossier → questionnaire → tarification par l'extension → offres capturées → comparaison. Puis la session unique (refus sur un second appareil) et l'isolement des cabinets.
