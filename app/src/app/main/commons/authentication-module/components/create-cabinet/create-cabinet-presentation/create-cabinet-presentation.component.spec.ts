import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { page } from 'vitest/browser';
import { CreateCabinetPresentationComponent } from './create-cabinet-presentation.component';
import { CREATE_CABINET_PAGE_STRUCTURE as TEXT } from './create-cabinet-page.structure';

async function setup(inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(CreateCabinetPresentationComponent);
  for (const [name, value] of Object.entries({ email: 'lea@cabinet.fr', ...inputs })) fixture.componentRef.setInput(name, value);
  const events: string[] = [];
  fixture.componentInstance.submitted.subscribe(name => events.push(`cabinet:${name}`));
  fixture.componentInstance.resend.subscribe(() => events.push('resend'));
  fixture.componentInstance.signOut.subscribe(() => events.push('signOut'));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('CreateCabinetPresentationComponent', () => {
  describe('email pas encore vérifié', () => {
    it("rappelle l'adresse et propose de renvoyer le lien", async () => {
      const { root, events } = await setup({ emailVerified: false });
      await expect.element(root.getByRole('heading', { name: TEXT.verifyTitle })).toBeVisible();
      await expect.element(root.getByText('lea@cabinet.fr')).toBeVisible();
      await expect.element(root.getByRole('textbox')).not.toBeInTheDocument();

      await root.getByRole('button', { name: TEXT.resend }).click();
      expect(events).toEqual(['resend']);
    });

    it('lien renvoyé : le confirme', async () => {
      const { root } = await setup({ emailVerified: false, verificationEmailSent: true });
      await expect.element(root.getByRole('status')).toHaveTextContent(TEXT.resent);
    });
  });

  describe('email vérifié', () => {
    it("reprend le nom saisi à l'inscription et crée le cabinet (sans espaces autour)", async () => {
      const { root, events } = await setup({ emailVerified: true, initialCabinetName: 'Cabinet Martin' });
      const field = root.getByRole('textbox', { name: /^Nom du cabinet/ });
      await expect.element(field).toHaveValue('Cabinet Martin');

      await field.fill('  Cabinet Martin & Fils ');
      await root.getByRole('button', { name: TEXT.submit }).click();
      expect(events).toEqual(['cabinet:Cabinet Martin & Fils']);
    });

    it('nom obligatoire (des espaces ne suffisent pas)', async () => {
      const { root, events } = await setup({ emailVerified: true });
      await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('   ');
      await root.getByRole('button', { name: TEXT.submit }).click();

      expect(events).toEqual([]);
      await expect.element(root.getByText(TEXT.cabinetNameRequired)).toBeVisible();
    });

    it("affiche l'erreur du serveur", async () => {
      const { root } = await setup({ emailVerified: true, error: 'Vous avez déjà un cabinet.' });
      await expect.element(root.getByRole('alert')).toHaveTextContent('Vous avez déjà un cabinet.');
    });
  });

  it('permet toujours de se déconnecter', async () => {
    const { root, events } = await setup({ emailVerified: false });
    await root.getByRole('button', { name: TEXT.signOut }).click();
    expect(events).toEqual(['signOut']);
  });
});
