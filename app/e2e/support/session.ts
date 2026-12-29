import { expect, type Page } from '@playwright/test';
import type { TestUser } from './emulators';

/** Connecte `user` par la page de connexion, et attend son tableau de bord : sa session est alors ouverte. */
export async function signIn(page: Page, user: TestUser): Promise<void> {
  await page.goto('/connexion');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/espace\/tableau-de-bord$/);
}
