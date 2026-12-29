import { expect, test } from '@playwright/test';
import { resetEmulators, seedAssure, seedCabinet, type TestUser } from './support/emulators';
import { signIn } from './support/session';

/**
 * La corbeille, réservée à l'admin : un client supprimé depuis sa fiche y arrive (function `corbeille-supprimer`), et
 * en revient quand il est restauré (`corbeille-restaurer`).
 */

/** L'admin du cabinet. */
const _ADMIN: TestUser = {
  email: 'louis.faure@cabinet-faure.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Louis Faure',
};

/** Le client supprimé puis restauré. */
const _CLIENT = { firstName: 'Léa', lastName: 'Gauthier' };

let cabinetId: string;

test.beforeEach(async ({ page }) => {
  await resetEmulators();
  ({ cabinetId } = await seedCabinet('Cabinet Faure', _ADMIN));
  await signIn(page, _ADMIN);
});

test.describe('étant donné un client sans dossier', () => {
  let assureId: string;

  test.beforeEach(async () => {
    assureId = await seedAssure(cabinetId, _CLIENT);
  });

  test('doit le mettre dans la corbeille, et le retirer des devis, quand l’admin le supprime depuis sa fiche', async ({
    page,
  }) => {
    // étant donné
    await page.goto(`/espace/clients/${assureId}`);

    // quand
    await page.getByRole('button', { name: 'Supprimer le client' }).click();
    await page.getByRole('alert').getByRole('button', { name: 'Supprimer', exact: true }).click();

    // alors
    await expect(page).not.toHaveURL(new RegExp(assureId));
    await page.goto('/espace/corbeille');
    await expect(
      page.getByRole('button', { name: new RegExp(`^Restaurer .*${_CLIENT.lastName}`) }),
    ).toBeVisible();
    await page.goto('/espace/clients');
    await expect(
      page.getByText('Aucun devis pour le moment. Créez le premier pour démarrer un dossier.'),
    ).toBeVisible();
  });
});

test.describe('étant donné un client dans la corbeille', () => {
  test.beforeEach(async () => {
    await seedAssure(cabinetId, { ..._CLIENT, deletedAt: new Date() });
  });

  test('doit afficher « Client restauré. » et le remettre dans les devis quand l’admin le restaure', async ({
    page,
  }) => {
    // étant donné
    await page.goto('/espace/corbeille');

    // quand
    await page
      .getByRole('button', { name: new RegExp(`^Restaurer .*${_CLIENT.lastName}`) })
      .click();

    // alors
    await expect(page.getByText('Client restauré.')).toBeVisible();
    await page.goto('/espace/clients');
    await expect(page.getByRole('main')).toContainText(_CLIENT.lastName);
  });
});
