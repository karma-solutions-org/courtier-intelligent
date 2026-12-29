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
  describe('étant donné un email pas encore vérifié', () => {
    it("doit rappeler l'adresse et émettre le renvoi du lien quand le courtier le demande", async () => {
      // étant donné
      const { root, events } = await setup({ emailVerified: false });
      await expect.element(root.getByRole('heading', { name: TEXT.verifyTitle })).toBeVisible();
      await expect.element(root.getByText('lea@cabinet.fr')).toBeVisible();
      await expect.element(root.getByRole('textbox')).not.toBeInTheDocument();

      // quand
      await root.getByRole('button', { name: TEXT.resend }).click();

      // alors
      expect(events).toEqual(['resend']);
    });

    it('doit confirmer le renvoi quand le lien a été renvoyé', async () => {
      // étant donné
      const { root } = await setup({ emailVerified: false, verificationEmailSent: true });

      // alors
      await expect.element(root.getByRole('status')).toHaveTextContent(TEXT.resent);
    });
  });

  describe('étant donné un email vérifié', () => {
    it("doit reprendre le nom saisi à l'inscription et émettre le cabinet sans espaces autour quand le courtier valide", async () => {
      // étant donné
      const { root, events } = await setup({ emailVerified: true, initialCabinetName: 'Cabinet Martin' });
      const field = root.getByRole('textbox', { name: /^Nom du cabinet/ });
      await expect.element(field).toHaveValue('Cabinet Martin');

      // quand
      await field.fill('  Cabinet Martin & Fils ');
      await root.getByRole('button', { name: TEXT.submit }).click();

      // alors
      expect(events).toEqual(['cabinet:Cabinet Martin & Fils']);
    });

    it('doit exiger le nom quand le courtier ne saisit que des espaces', async () => {
      // étant donné
      const { root, events } = await setup({ emailVerified: true });

      // quand
      await root.getByRole('textbox', { name: /^Nom du cabinet/ }).fill('   ');
      await root.getByRole('button', { name: TEXT.submit }).click();

      // alors
      expect(events).toEqual([]);
      await expect.element(root.getByText(TEXT.cabinetNameRequired)).toBeVisible();
    });

    it("doit afficher l'erreur du serveur", async () => {
      // étant donné
      const { root } = await setup({ emailVerified: true, error: 'Vous avez déjà un cabinet.' });

      // alors
      await expect.element(root.getByRole('alert')).toHaveTextContent('Vous avez déjà un cabinet.');
    });
  });

  it('doit toujours permettre de se déconnecter', async () => {
    // étant donné
    const { root, events } = await setup({ emailVerified: false });

    // quand
    await root.getByRole('button', { name: TEXT.signOut }).click();

    // alors
    expect(events).toEqual(['signOut']);
  });
});
