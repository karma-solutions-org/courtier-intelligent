import { expect, test } from '@playwright/test';
import {
  resetEmulators,
  seedAssure,
  seedCabinet,
  seedDossier,
  type TestUser,
} from './support/emulators';
import { signIn } from './support/session';

/**
 * Le tableau de bord : les dossiers du cabinet comptés par statut, qui mènent à la liste filtrée, et les dossiers qui
 * attendent le courtier connecté.
 */

/** Le courtier connecté, admin de son cabinet. */
const _COURTIER: TestUser = {
  email: 'paul.lefevre@cabinet-lefevre.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Paul Lefèvre',
};

/** La référence du brouillon qui l'attend. */
const _DRAFT_REFERENCE = '2026-000003';

test.beforeEach(async () => {
  await resetEmulators();
});

test.describe('étant donné un cabinet avec deux dossiers « Complet » et un « Brouillon » assignés au courtier', () => {
  test.beforeEach(async ({ page }) => {
    const { cabinetId, uid } = await seedCabinet('Cabinet Lefèvre', _COURTIER);
    const assureId = await seedAssure(cabinetId, { firstName: 'Julie', lastName: 'Moreau' });
    await seedDossier(cabinetId, {
      reference: '2026-000001',
      assureId,
      assignedTo: uid,
      status: 'complet',
    });
    await seedDossier(cabinetId, {
      reference: '2026-000002',
      assureId,
      assignedTo: uid,
      status: 'complet',
    });
    await seedDossier(cabinetId, {
      reference: _DRAFT_REFERENCE,
      assureId,
      assignedTo: uid,
      status: 'brouillon',
    });
    await signIn(page, _COURTIER);
  });

  test('doit compter deux dossiers « Complet » et un « Brouillon »', async ({ page }) => {
    // alors
    await expect(page.getByRole('link', { name: '2 Complet — Voir les dossiers' })).toBeVisible();
    await expect(
      page.getByRole('link', { name: '1 Brouillon — Voir les dossiers' }),
    ).toBeVisible();
  });

  test('doit ouvrir la liste des dossiers filtrée sur « Complet » quand il clique sur son compteur', async ({
    page,
  }) => {
    // quand
    await page.getByRole('link', { name: '2 Complet — Voir les dossiers' }).click();

    // alors
    await expect(page).toHaveURL(/\/espace\/dossiers\?statut=complet$/);
    await expect(page.getByRole('heading', { name: 'Dossiers', exact: true })).toBeVisible();
  });

  test('doit montrer le brouillon dans « Mes dossiers à traiter »', async ({ page }) => {
    // alors
    const toProcess = page.locator('section', {
      has: page.getByRole('heading', { name: 'Mes dossiers à traiter' }),
    });
    await expect(toProcess.getByRole('link', { name: _DRAFT_REFERENCE })).toBeVisible();
  });
});
