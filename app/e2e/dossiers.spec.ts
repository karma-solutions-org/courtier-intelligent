import { expect, test } from '@playwright/test';
import {
  addMember,
  readAnswers,
  resetEmulators,
  seedAssure,
  seedCabinet,
  seedDiscoveredQuestions,
  tickInsurers,
  seedDossier,
  seedReadDocument,
  type TestUser,
} from './support/emulators';
import { signIn } from './support/session';

/**
 * Les dossiers : la liste (« Mes dossiers », filtre par statut), la création d'un dossier pour un client
 * (function `dossiers-creer`) et le détail d'un dossier. La recherche avancée (Elasticsearch) n'existe pas dans les
 * émulateurs : la liste filtre les dossiers chargés depuis Firestore.
 */

/** Le courtier connecté, admin de son cabinet. */
const _COURTIER: TestUser = {
  email: 'luc.girard@cabinet-girard.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Luc Girard',
};

/** Un collègue du même cabinet. */
const _COLLEGUE: TestUser = {
  email: 'emma.roux@cabinet-girard.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Emma Roux',
};

/** Les références des dossiers injectés : les siens, et celui du collègue. */
const _MY_COMPLETE = '2026-000101';
const _MY_DRAFT = '2026-000102';
const _COLLEAGUE_COMPLETE = '2026-000103';

let cabinetId: string;
let uid: string;
let assureId: string;

test.beforeEach(async () => {
  await resetEmulators();
  ({ cabinetId, uid } = await seedCabinet('Cabinet Girard', _COURTIER));
  assureId = await seedAssure(cabinetId, { firstName: 'Hugo', lastName: 'Petit' });
});

test.describe('étant donné des dossiers du courtier et de son collègue, de plusieurs statuts', () => {
  let completeId: string;

  test.beforeEach(async ({ page }) => {
    const colleague = await addMember(cabinetId, _COLLEGUE, 'courtier');
    completeId = await seedDossier(cabinetId, {
      reference: _MY_COMPLETE,
      assureId,
      assignedTo: uid,
      status: 'complet',
    });
    await seedDossier(cabinetId, {
      reference: _MY_DRAFT,
      assureId,
      assignedTo: uid,
      status: 'brouillon',
    });
    await seedDossier(cabinetId, {
      reference: _COLLEAGUE_COMPLETE,
      assureId,
      assignedTo: colleague,
      status: 'complet',
    });
    await signIn(page, _COURTIER);
  });

  test('doit montrer seulement ses dossiers, puis tous quand il désactive « Mes dossiers »', async ({
    page,
  }) => {
    // quand
    await page.goto('/espace/dossiers');

    // alors
    await expect(page.getByRole('link', { name: _MY_COMPLETE })).toBeVisible();
    await expect(page.getByRole('link', { name: _MY_DRAFT })).toBeVisible();
    await expect(page.getByRole('link', { name: _COLLEAGUE_COMPLETE })).toHaveCount(0);

    // quand
    await page.getByRole('switch', { name: 'Mes dossiers' }).click();

    // alors
    await expect(page.getByRole('link', { name: _COLLEAGUE_COMPLETE })).toBeVisible();
  });

  test('doit montrer seulement les dossiers « Complet » quand il ouvre la liste filtrée sur ce statut', async ({
    page,
  }) => {
    // quand
    await page.goto('/espace/dossiers?statut=complet');

    // alors
    await expect(page.getByRole('link', { name: _MY_COMPLETE })).toBeVisible();
    await expect(page.getByRole('link', { name: _COLLEAGUE_COMPLETE })).toBeVisible();
    await expect(page.getByRole('link', { name: _MY_DRAFT })).toHaveCount(0);
  });

  test('doit montrer sa référence, son client et son statut quand il ouvre un dossier « Complet »', async ({
    page,
  }) => {
    // quand
    await page.goto(`/espace/dossiers/${completeId}`);

    // alors
    await expect(page.getByRole('heading', { level: 1, name: _MY_COMPLETE })).toBeVisible();
    await expect(page.locator('header.header')).toContainText('Petit');
    await expect(page.locator('header.header')).toContainText('Complet');
  });
});

test.describe('étant donné un client du cabinet', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, _COURTIER);
  });

  test('doit ouvrir le brouillon sur le choix des extranets quand le courtier crée un dossier pour ce client', async ({
    page,
  }) => {
    // étant donné
    await page.goto('/espace/dossiers/nouveau');

    // quand
    await page.getByRole('radio', { name: /Petit/ }).check();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('radio', { name: 'Auto' }).check();
    await page.getByRole('button', { name: 'Continuer' }).click();

    // alors
    await expect(page).toHaveURL(/\/espace\/dossiers\/[^/]+\/brouillon$/);
    await expect(
      page.getByRole('heading', { name: 'Sur quels extranets tarifer ?' }),
    ).toBeVisible();
  });
});

test.describe('étant donné un brouillon avec une carte grise déjà lue', () => {
  test('doit enregistrer les valeurs cochées, même si le document en porte une que ce dossier ne demande pas', async ({
    page,
  }) => {
    // étant donné
    const dossierId = await seedDossier(cabinetId, {
      reference: _MY_DRAFT,
      assureId,
      assignedTo: uid,
      status: 'brouillon',
    });
    await seedReadDocument(cabinetId, dossierId, [
      { canonicalPath: 'vehicle.registration', value: 'AB-123-CD', confidence: 0.98 },
      { canonicalPath: 'vehicle.brand', value: 'Renault', confidence: 0.97 },
      { canonicalPath: 'extra.question_autre_extranet', value: 'x', confidence: 0.99 },
    ]);
    await signIn(page, _COURTIER);
    await page.goto(`/espace/dossiers/${dossierId}`);

    // quand
    await page.getByRole('button', { name: 'Voir les valeurs lues' }).click();
    await page.getByRole('button', { name: 'Appliquer (2)' }).click();

    // alors
    await expect
      .poll(() => readAnswers(cabinetId, dossierId))
      .toMatchObject({ 'vehicle.registration': 'AB-123-CD', 'vehicle.brand': 'Renault' });
  });
});

test.describe("étant donné un dossier en tarification, avec un permis déjà lu, et un assureur qui pose d'autres questions", () => {
  let restoreCatalog: () => Promise<void>;

  test.beforeEach(async () => {
    restoreCatalog = await seedDiscoveredQuestions('assureur-oyat-local', [
      { canonicalPath: 'extra.e2e_ville_naissance', label: 'Ville de naissance', type: 'text' },
      {
        canonicalPath: 'extra.e2e_npp',
        label: 'Avez-vous été résilié pour non-paiement (NPP) ?',
        type: 'boolean',
      },
      { canonicalPath: 'extra.e2e_loisir', label: 'Loisir préféré', type: 'text' },
    ]);
  });

  test.afterEach(() => restoreCatalog());

  test("doit ne demander que ce qui manque quand le courtier ajoute l'assureur, et tout enregistrer", async ({
    page,
  }) => {
    // étant donné
    const dossierId = await seedDossier(cabinetId, {
      reference: _MY_COMPLETE,
      assureId,
      assignedTo: uid,
      status: 'tarification',
      insurerIds: ['assureur-test-local'],
      needValidated: true,
      data: { 'insuranceHistory.wasTerminated': false },
    });
    await seedReadDocument(
      cabinetId,
      dossierId,
      [{ canonicalPath: 'extra.e2e_ville_naissance', value: 'Lyon', confidence: 0.95 }],
      'permis',
    );
    await signIn(page, _COURTIER);
    await page.goto(`/espace/dossiers/${dossierId}`);

    // quand
    await page.getByRole('button', { name: 'Ajouter un assureur' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: /Démo type Oyat/ }).check();
    await dialog.getByRole('button', { name: 'Suivant' }).click();

    // alors
    await expect(
      dialog.getByRole('heading', { name: 'À remplir ou à confirmer (1)' }),
    ).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Déjà trouvé : vérifiez (2)' })).toBeVisible();

    // quand
    await dialog.getByRole('textbox', { name: 'Loisir préféré' }).fill('Lecture');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();

    // alors
    await expect
      .poll(() => readAnswers(cabinetId, dossierId))
      .toMatchObject({
        'extra.e2e_ville_naissance': 'Lyon',
        'extra.e2e_npp': false,
        'extra.e2e_loisir': 'Lecture',
      });
  });
});

test.describe("étant donné un dossier à tarifer et un assureur que le cabinet n'a pas coché", () => {
  test('doit afficher son tarif avec les autres quand le courtier saisit son devis à la main', async ({
    page,
  }) => {
    // étant donné
    await tickInsurers(cabinetId, { auto: ['assureur-test-local'] });
    const dossierId = await seedDossier(cabinetId, {
      reference: _MY_COMPLETE,
      assureId,
      assignedTo: uid,
      status: 'tarification',
      needValidated: true,
    });
    await signIn(page, _COURTIER);
    await page.goto(`/espace/dossiers/${dossierId}`);

    // quand
    await page.getByRole('button', { name: "Saisir le devis d'un autre assureur" }).click();
    await page.getByRole('menuitem', { name: /Démo type Oyat/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Prime annuelle (€)').fill('512');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();

    // alors
    const card = page.getByRole('article', { name: /Démo type Oyat/ });
    await expect(card).toContainText('512');
    await expect(card).toContainText('Saisie manuelle');
    await expect(card.getByRole('button', { name: 'Tarifer' })).toHaveCount(0);
  });
});

test.describe('étant donné un dossier dont le produit n’a aucun extranet coché', () => {
  let dossierId: string;

  test.beforeEach(async () => {
    await tickInsurers(cabinetId, { auto: [] });
    dossierId = await seedDossier(cabinetId, {
      reference: _MY_COMPLETE,
      assureId,
      assignedTo: uid,
      status: 'tarification',
      needValidated: true,
    });
  });

  test("doit alerter l'admin et le mener aux cases à cocher, puis ne plus alerter quand il en coche une", async ({
    page,
  }) => {
    // étant donné
    await signIn(page, _COURTIER);
    await page.goto(`/espace/dossiers/${dossierId}`);
    await expect(page.getByRole('alert')).toContainText(
      "Aucun extranet n'est coché pour le produit Auto",
    );

    // quand
    await page.getByRole('link', { name: 'Choisir les extranets' }).click();
    await page
      .getByRole('group', { name: /Assureur Test/ })
      .getByRole('checkbox', { name: 'Auto' })
      .check();
    await page.getByRole('button', { name: 'Enregistrer' }).last().click();
    await expect(page.getByText('Assureurs et produits enregistrés.')).toBeVisible();
    await page.goto(`/espace/dossiers/${dossierId}`);

    // alors
    await expect(page.getByRole('article', { name: /Assureur Test/ })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test("doit renvoyer un courtier vers son administrateur, sans lien vers les paramètres, et lui laisser le devis à la main", async ({
    page,
  }) => {
    // étant donné
    await addMember(cabinetId, _COLLEGUE, 'courtier');
    await signIn(page, _COLLEGUE);

    // quand
    await page.goto(`/espace/dossiers/${dossierId}`);

    // alors
    await expect(page.getByRole('alert')).toContainText('Demandez à un administrateur');
    await expect(page.getByRole('link', { name: 'Choisir les extranets' })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: "Saisir le devis d'un autre assureur" }),
    ).toBeVisible();
  });
});
