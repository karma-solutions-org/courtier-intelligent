import { expect, test } from '@playwright/test';
import {
  addMember,
  resetEmulators,
  seedCabinet,
  seedHabitation,
  tickInsurers,
  type TestUser,
} from './support/emulators';
import { signIn } from './support/session';

/**
 * Les paramètres du cabinet, réservés à l'admin : le nom du cabinet, enregistré dans Firestore, et les invitations
 * (functions `equipe-inviter` et `equipe-annulerInvitation`).
 */

/** L'admin du cabinet. */
const _ADMIN: TestUser = {
  email: 'anne.leroy@cabinet-leroy.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Anne Leroy',
};

/** Un courtier du cabinet, qui n'est pas admin. */
const _COURTIER: TestUser = {
  email: 'marc.blanc@cabinet-leroy.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Marc Blanc',
};

/** Le collaborateur invité. */
const _INVITED_EMAIL = 'nouveau.collaborateur@cabinet-leroy.test';

let cabinetId: string;

test.beforeEach(async () => {
  await resetEmulators();
  ({ cabinetId } = await seedCabinet('Cabinet Leroy', _ADMIN));
});

test.describe("étant donné un courtier qui n'est pas admin", () => {
  test.beforeEach(async ({ page }) => {
    await addMember(cabinetId, _COURTIER, 'courtier');
    await signIn(page, _COURTIER);
  });

  test('doit être renvoyé au tableau de bord, sans « Paramètres » dans son menu, quand il ouvre les paramètres', async ({
    page,
  }) => {
    // quand
    await page.goto('/espace/parametres');

    // alors
    await expect(page).toHaveURL(/\/espace\/tableau-de-bord$/);
    await expect(page.getByRole('link', { name: 'Paramètres' })).toHaveCount(0);
  });
});

test.describe("étant donné l'admin du cabinet", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, _ADMIN);
    await page.goto('/espace/parametres');
  });

  test('doit garder le nouveau nom du cabinet après rechargement quand il le change et enregistre', async ({
    page,
  }) => {
    // étant donné : le formulaire montre le nom chargé depuis Firestore
    await expect(page.getByLabel('Nom du cabinet')).toHaveValue('Cabinet Leroy');

    // quand
    await page.getByLabel('Nom du cabinet').fill('Cabinet Leroy & Associés');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    // alors
    await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await page.reload();
    await expect(page.getByLabel('Nom du cabinet')).toHaveValue('Cabinet Leroy & Associés');
  });

  test('doit montrer l’invitation dans « Invitations en attente » quand il invite un collaborateur', async ({
    page,
  }) => {
    // quand
    await _invite(page);

    // alors
    await expect(page.locator('ul.pending')).toContainText(_INVITED_EMAIL);
  });

  test.describe('étant donné une invitation en attente', () => {
    test.beforeEach(async ({ page }) => {
      await _invite(page);
      await expect(page.locator('ul.pending')).toContainText(_INVITED_EMAIL);
    });

    test('doit la retirer de la liste quand il l’annule', async ({ page }) => {
      // quand
      await page
        .locator('ul.pending li', { hasText: _INVITED_EMAIL })
        .getByRole('button', { name: 'Annuler' })
        .click();

      // alors
      await expect(page.getByText(_INVITED_EMAIL)).toHaveCount(0);
    });
  });
});

test.describe('étant donné un catalogue Auto et Habitation', () => {
  let restoreCatalog: () => Promise<void>;

  test.beforeEach(async ({ page }) => {
    restoreCatalog = await seedHabitation('assureur-zephir-local', 'assureur-oyat-local');
    await tickInsurers(cabinetId, {});
    await signIn(page, _ADMIN);
    await page.goto('/espace/parametres');
    await page.getByRole('tab', { name: 'Assureurs et produits' }).click();
  });

  test.afterEach(() => restoreCatalog());

  test("doit ne laisser cocher que les produits gérés par chaque extranet, et garder les choix après rechargement quand l'admin enregistre", async ({
    page,
  }) => {
    // étant donné
    const box = (insurer: RegExp, product: string) =>
      page.getByRole('group', { name: insurer }).getByRole('checkbox', { name: product });
    await page.getByRole('checkbox', { name: 'Habitation' }).first().check();

    // alors
    await expect(box(/Assureur Test/, 'Habitation')).toBeDisabled();
    await expect(box(/Démo type Zephir/, 'Auto')).toBeDisabled();

    // quand
    await box(/Démo type Oyat/, 'Habitation').check();
    await box(/Assureur Test/, 'Auto').check();
    await page.getByRole('button', { name: 'Enregistrer' }).last().click();
    await expect(page.getByText('Assureurs et produits enregistrés.')).toBeVisible();
    await page.reload();

    // alors
    await expect(box(/Démo type Oyat/, 'Habitation')).toBeChecked();
    await expect(box(/Démo type Oyat/, 'Auto')).not.toBeChecked();
    await expect(box(/Assureur Test/, 'Auto')).toBeChecked();
  });
});

/** Invite `_INVITED_EMAIL` comme courtier depuis l'onglet « Membres ». */
async function _invite(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('tab', { name: 'Membres' }).click();
  // L'onglet a fini de charger quand il liste les membres : le formulaire n'est plus réinitialisé.
  await expect(page.getByRole('heading', { name: 'Membres (1)' })).toBeVisible();
  await page.getByLabel('Email').fill(_INVITED_EMAIL);
  await expect(page.getByLabel('Email')).toHaveValue(_INVITED_EMAIL);
  await page.getByRole('button', { name: 'Inviter', exact: true }).click();
}
