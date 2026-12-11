import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UserRole } from '@shared';
import { page } from 'vitest/browser';
import { LimitBannerPresentationComponent } from './limit-banner-presentation.component';

registerLocaleData(localeFr);

const IN_GRACE = new Date('2999-01-15T12:00:00').getTime();
const EXPIRED = new Date('2020-01-15T12:00:00').getTime();

async function setup(graceEndsAt: number, role: UserRole) {
  TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'fr-FR' }] });
  const fixture = TestBed.createComponent(LimitBannerPresentationComponent);
  fixture.componentRef.setInput('graceEndsAt', graceEndsAt);
  fixture.componentRef.setInput('maxUtilisateurs', 3);
  fixture.componentRef.setInput('role', role);
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement).getByRole('status');
}

describe('LimitBannerPresentationComponent', () => {
  describe('pendant le délai de grâce', () => {
    it("l'administrateur sait quoi faire et avant quand", async () => {
      const banner = await setup(IN_GRACE, 'admin');
      await expect.element(banner.getByText(/Votre offre autorise 3 utilisateurs, votre cabinet en compte davantage\./)).toBeVisible();
      await expect.element(banner.getByText(/Désactivez des membres avant le 15 janvier 2999/)).toBeVisible();
      await expect.element(banner).not.toHaveClass('expired');
    });

    it('le courtier est prévenu de la date', async () => {
      const banner = await setup(IN_GRACE, 'courtier');
      await expect.element(banner.getByText(/Après le 15 janvier 2999, l'accès sera réservé aux administrateurs\./)).toBeVisible();
      await expect.element(banner.getByText(/Désactivez des membres/)).not.toBeInTheDocument();
    });
  });

  describe('délai dépassé', () => {
    it("l'administrateur sait comment rétablir l'accès", async () => {
      const banner = await setup(EXPIRED, 'admin');
      await expect.element(banner).toHaveClass('expired');
      await expect.element(banner.getByText(/dépasse la limite de son offre \(3 utilisateurs\)/)).toBeVisible();
      await expect.element(banner.getByText(/Paramètres → Membres/)).toBeVisible();
    });

    it("le courtier apprend que l'accès est réservé aux administrateurs", async () => {
      const banner = await setup(EXPIRED, 'courtier');
      await expect.element(banner.getByText(/l'accès est réservé aux administrateurs\./)).toBeVisible();
      await expect.element(banner.getByText(/Paramètres → Membres/)).not.toBeInTheDocument();
    });
  });
});
