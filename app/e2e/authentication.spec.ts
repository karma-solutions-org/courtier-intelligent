import { expect, test } from '@playwright/test';
import { resetEmulators, seedCabinet, type TestUser } from './support/emulators';
import { signIn } from './support/session';

/**
 * L'authentification : la connexion d'un membre d'un cabinet, qui ouvre sa session (function `sessions-ouvrir`)
 * et le mène à l'espace de son cabinet, la déconnexion, et la session unique (un compte, un appareil à la fois).
 */

/** Le cabinet injecté avant chaque test. */
const _CABINET_NAME = 'Cabinet Dupont';

/** Son admin, un courtier qui se connecte avec ce compte. */
const _COURTIER: TestUser = {
  email: 'marie.dupont@cabinet-dupont.test',
  password: 'mot-de-passe-e2e',
  displayName: 'Marie Dupont',
};

/** Un mot de passe qui n'est pas le sien. */
const _WRONG_PASSWORD = 'pas-le-bon-mot-de-passe';

test.beforeEach(async () => {
  await resetEmulators();
});

test('doit renvoyer à la connexion quand un visiteur déconnecté ouvre une page de l’espace', async ({
  page,
}) => {
  // quand
  await page.goto('/espace/dossiers');

  // alors
  await expect(page).toHaveURL(/\/connexion$/);
});

test.describe("étant donné un courtier d'un cabinet injecté dans les émulateurs", () => {
  test.beforeEach(async () => {
    await seedCabinet(_CABINET_NAME, _COURTIER);
  });

  test('doit arriver sur le tableau de bord de son cabinet quand il se connecte', async ({
    page,
  }) => {
    // quand
    await page.goto('/connexion');
    await page.getByLabel('Email').fill(_COURTIER.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(_COURTIER.password);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    // alors
    await expect(page).toHaveURL(/\/espace\/tableau-de-bord$/);
    await expect(page).toHaveTitle('Tableau de bord — Courtier Intelligent');
    await expect(
      page.getByRole('heading', { name: 'Dossiers du cabinet par statut' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Menu utilisateur' }).click();
    await expect(page.getByRole('menu')).toContainText(_COURTIER.displayName);
  });

  test('doit rester sur la connexion avec « Email ou mot de passe incorrect. » quand son mot de passe est faux', async ({
    page,
  }) => {
    // quand
    await page.goto('/connexion');
    await page.getByLabel('Email').fill(_COURTIER.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(_WRONG_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    // alors
    await expect(page.getByRole('alert')).toHaveText('Email ou mot de passe incorrect.');
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test.describe('étant donné ce courtier connecté', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page, _COURTIER);
    });

    test('doit revenir à l’accueil, puis être renvoyé à la connexion depuis l’espace, quand il se déconnecte', async ({
      page,
    }) => {
      // quand
      await page.getByRole('button', { name: 'Menu utilisateur' }).click();
      await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();

      // alors
      await expect(page).toHaveURL(/\/$/);
      await page.goto('/espace');
      await expect(page).toHaveURL(/\/connexion$/);
    });

    test('doit refuser la connexion sur un second appareil, avec « Ce compte est déjà ouvert sur un autre appareil »', async ({
      browser,
    }) => {
      // étant donné : un second navigateur, donc un autre identifiant d'appareil
      const otherDevice = await browser.newContext();
      const otherPage = await otherDevice.newPage();

      // quand
      await otherPage.goto('/connexion');
      await otherPage.getByLabel('Email').fill(_COURTIER.email);
      await otherPage.getByLabel('Mot de passe', { exact: true }).fill(_COURTIER.password);
      await otherPage.getByRole('button', { name: 'Se connecter' }).click();

      // alors
      await expect(
        otherPage.getByText(/Ce compte est déjà ouvert sur un autre appareil/),
      ).toBeVisible();
      await expect(otherPage).toHaveURL(/\/connexion$/);
      await otherDevice.close();
    });
  });
});
