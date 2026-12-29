import { expect, test } from '@playwright/test';
import {
  readCollection,
  resetEmulators,
  seedAssure,
  seedCabinet,
  seedDossier,
  type TestUser,
} from './support/emulators';
import { signIn } from './support/session';

/**
 * Les devis (les clients du cabinet) : la liste, la création d'un devis, qui crée le client puis son dossier
 * (functions `assures-creer` et `dossiers-creer`), et la fiche d'un client.
 */

/** Le courtier connecté, admin de son cabinet. */
const _COURTIER: TestUser = {
  email: 'sophie.bernard@cabinet-bernard.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Sophie Bernard',
};

/** Le client du devis créé, puis celui injecté. */
const _CLIENT = { firstName: 'Claire', lastName: 'Martin' };

let cabinetId: string;
let uid: string;

test.beforeEach(async ({ page }) => {
  await resetEmulators();
  ({ cabinetId, uid } = await seedCabinet('Cabinet Bernard', _COURTIER));
  await signIn(page, _COURTIER);
});

test.describe('étant donné un cabinet sans client', () => {
  test('doit afficher la liste vide quand le courtier ouvre « Devis »', async ({ page }) => {
    // quand
    await page.goto('/espace/clients');

    // alors
    await expect(
      page.getByText('Aucun devis pour le moment. Créez le premier pour démarrer un dossier.'),
    ).toBeVisible();
  });

  test('doit signaler les champs obligatoires et ne rien créer quand il valide un devis sans prénom ni nom', async ({
    page,
  }) => {
    // étant donné
    await page.goto('/espace/clients/nouveau');
    await page.getByRole('radio', { name: 'Auto' }).check();

    // quand
    await page.getByRole('button', { name: 'Créer le devis' }).click();

    // alors
    await expect(page.getByText('Ce champ est obligatoire')).toHaveCount(2);
    await expect(page).toHaveURL(/\/espace\/clients\/nouveau$/);
    expect(await readCollection(`ci_cabinets/${cabinetId}/ci_assures`)).toEqual([]);
  });

  test('doit ouvrir le brouillon du dossier, et lister le client, quand il crée un devis pour un particulier', async ({
    page,
  }) => {
    // étant donné
    await page.goto('/espace/clients/nouveau');
    await page.getByRole('radio', { name: 'Auto' }).check();
    await page.getByLabel('Prénom').fill(_CLIENT.firstName);
    await page.getByLabel('Nom', { exact: true }).fill(_CLIENT.lastName);

    // quand
    await page.getByRole('button', { name: 'Créer le devis' }).click();

    // alors
    await expect(page).toHaveURL(/\/espace\/dossiers\/[^/]+\/brouillon$/);
    await page.goto('/espace/clients');
    await expect(page.getByRole('main')).toContainText(_CLIENT.lastName);
  });
});

test.describe('étant donné un client avec un dossier « Complet »', () => {
  const reference = '2026-000042';
  let assureId: string;

  test.beforeEach(async () => {
    assureId = await seedAssure(cabinetId, _CLIENT);
    await seedDossier(cabinetId, { reference, assureId, assignedTo: uid, status: 'complet' });
  });

  test('doit montrer ses informations et ce dossier quand le courtier ouvre sa fiche', async ({
    page,
  }) => {
    // quand
    await page.goto(`/espace/clients/${assureId}`);

    // alors
    await expect(page.getByRole('main')).toContainText(_CLIENT.firstName);
    await expect(page.getByRole('main')).toContainText(_CLIENT.lastName);
    await page.getByRole('tab', { name: 'Dossiers (1)' }).click();
    await expect(page.getByRole('tabpanel')).toContainText(reference);
    await expect(page.getByRole('link', { name: 'Ouvrir' })).toBeVisible();
  });
});
