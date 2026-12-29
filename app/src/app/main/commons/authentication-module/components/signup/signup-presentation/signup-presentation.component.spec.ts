import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { SignupModel } from '../../../models/signup.model';
import { SignupPresentationComponent } from './signup-presentation.component';
import { SIGNUP_PAGE_STRUCTURE as TEXT } from './signup-page.structure';

/** La page d'inscription manipulée par ses libellés, comme le courtier. */
async function setup(inputs: { withCabinet?: boolean; isPending?: boolean; error?: string | null; verificationEmailSent?: boolean } = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(SignupPresentationComponent);
  fixture.componentRef.setInput('signinUrl', '/connexion');
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const submitted: SignupModel[] = [];
  fixture.componentInstance.submitted.subscribe(model => submitted.push(model));
  await fixture.whenStable();
  const root = page.elementLocator(fixture.nativeElement);
  return {
    root,
    submitted,
    cabinet: root.getByRole('textbox', { name: /^Nom du cabinet/ }),
    name: root.getByRole('textbox', { name: /^Nom complet/ }),
    email: root.getByRole('textbox', { name: /^Email/ }),
    password: root.getByLabelText(/^Mot de passe/),
    confirm: root.getByLabelText(/^Confirmer le mot de passe/),
    submit: root.getByRole('button', { name: TEXT.submit }),
  };
}

describe('SignupPresentationComponent', () => {
  describe('étant donné une inscription avec création de cabinet', () => {
    it('doit émettre le nom du cabinet sans espaces autour quand le courtier crée son compte', async () => {
      // étant donné
      const t = await setup();
      await expect.element(t.root.getByText(TEXT.subtitle)).toBeVisible();

      // quand
      await t.cabinet.fill('  Cabinet Martin  ');
      await t.name.fill('Léa Martin');
      await t.email.fill('lea@cabinet-martin.fr');
      await t.password.fill('motdepasse123');
      await t.confirm.fill('motdepasse123');
      await t.submit.click();

      // alors
      expect(t.submitted).toEqual([
        { cabinetName: 'Cabinet Martin', displayName: 'Léa Martin', email: 'lea@cabinet-martin.fr', password: 'motdepasse123' },
      ]);
    });

    it('doit exiger le nom du cabinet quand le courtier ne saisit que des espaces', async () => {
      // étant donné
      const t = await setup();

      // quand
      await t.cabinet.fill('   ');
      await t.name.fill('Léa');
      await t.email.fill('lea@b.fr');
      await t.password.fill('motdepasse123');
      await t.confirm.fill('motdepasse123');
      await t.submit.click();

      // alors
      expect(t.submitted).toEqual([]);
      await expect.element(t.root.getByText(TEXT.cabinetNameRequired)).toBeVisible();
    });

    it('doit signaler chaque champ obligatoire, sans rien émettre, quand le formulaire est envoyé vide', async () => {
      // étant donné
      const t = await setup();

      // quand
      await t.submit.click();

      // alors
      expect(t.submitted).toEqual([]);
      for (const message of [TEXT.cabinetNameRequired, TEXT.displayNameRequired, TEXT.emailRequired, TEXT.passwordRequired]) {
        await expect.element(t.root.getByText(message)).toBeVisible();
      }
    });
  });

  describe('étant donné une inscription pour rejoindre un cabinet par invitation', () => {
    it('doit créer le compte sans demander ni émettre de nom de cabinet quand le courtier valide', async () => {
      // étant donné
      const t = await setup({ withCabinet: false });
      await expect.element(t.root.getByText(TEXT.subtitleInvitation)).toBeVisible();
      await expect.element(t.cabinet).not.toBeInTheDocument();

      // quand
      await t.name.fill('Paul');
      await t.email.fill('paul@b.fr');
      await t.password.fill('motdepasse123');
      await t.confirm.fill('motdepasse123');
      await t.submit.click();

      // alors
      expect(t.submitted).toEqual([{ displayName: 'Paul', email: 'paul@b.fr', password: 'motdepasse123' }]);
    });

    it('doit signaler un email invalide, un mot de passe trop court et une confirmation différente', async () => {
      // étant donné
      const t = await setup({ withCabinet: false });

      // quand
      await t.name.fill('Paul');
      await t.email.fill('pas-un-email');
      await t.password.fill('court');
      await t.confirm.fill('autre');
      await t.submit.click();

      // alors
      expect(t.submitted).toEqual([]);
      await expect.element(t.root.getByText(TEXT.emailInvalid)).toBeVisible();
      await expect.element(t.root.getByText(TEXT.passwordMinLength)).toBeVisible();
      await expect.element(t.root.getByText(TEXT.confirmMismatch)).toBeVisible();
    });
  });

  it('doit remplacer une éventuelle erreur par le message quand le lien de vérification est envoyé', async () => {
    // étant donné
    const t = await setup({ verificationEmailSent: true, error: 'Erreur précédente' });

    // alors
    await expect.element(t.root.getByRole('status')).toHaveTextContent(TEXT.verificationSent);
    await expect.element(t.root.getByText('Erreur précédente')).not.toBeInTheDocument();
  });

  it("doit afficher l'erreur", async () => {
    // étant donné
    const withError = await setup({ error: 'Un compte existe déjà avec cet email.' });

    // alors
    await expect.element(withError.root.getByRole('alert')).toHaveTextContent('Un compte existe déjà avec cet email.');
  });

  it("doit bloquer l'envoi pendant le traitement", async () => {
    // étant donné
    const pending = await setup({ isPending: true });

    // alors
    await expect.element(pending.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
  });

  it('doit proposer de se connecter avec un compte existant', async () => {
    // étant donné
    const t = await setup();

    // alors
    await expect.element(t.root.getByRole('link', { name: TEXT.alreadyAccount })).toHaveAttribute('href', '/connexion');
  });
});
