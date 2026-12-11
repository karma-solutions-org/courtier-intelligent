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
  it('crée un compte et un cabinet : envoie le nom du cabinet sans espaces autour', async () => {
    const t = await setup();
    await expect.element(t.root.getByText(TEXT.subtitle)).toBeVisible();

    await t.cabinet.fill('  Cabinet Martin  ');
    await t.name.fill('Léa Martin');
    await t.email.fill('lea@cabinet-martin.fr');
    await t.password.fill('motdepasse123');
    await t.confirm.fill('motdepasse123');
    await t.submit.click();

    expect(t.submitted).toEqual([
      { cabinetName: 'Cabinet Martin', displayName: 'Léa Martin', email: 'lea@cabinet-martin.fr', password: 'motdepasse123' },
    ]);
  });

  it('le nom du cabinet est obligatoire (des espaces ne suffisent pas)', async () => {
    const t = await setup();
    await t.cabinet.fill('   ');
    await t.name.fill('Léa');
    await t.email.fill('lea@b.fr');
    await t.password.fill('motdepasse123');
    await t.confirm.fill('motdepasse123');
    await t.submit.click();

    expect(t.submitted).toEqual([]);
    await expect.element(t.root.getByText(TEXT.cabinetNameRequired)).toBeVisible();
  });

  it('rejoindre un cabinet par invitation : pas de nom de cabinet demandé ni envoyé', async () => {
    const t = await setup({ withCabinet: false });
    await expect.element(t.root.getByText(TEXT.subtitleInvitation)).toBeVisible();
    await expect.element(t.cabinet).not.toBeInTheDocument();

    await t.name.fill('Paul');
    await t.email.fill('paul@b.fr');
    await t.password.fill('motdepasse123');
    await t.confirm.fill('motdepasse123');
    await t.submit.click();

    expect(t.submitted).toEqual([{ displayName: 'Paul', email: 'paul@b.fr', password: 'motdepasse123' }]);
  });

  it('formulaire vide : signale chaque champ obligatoire, rien ne part', async () => {
    const t = await setup();
    await t.submit.click();

    expect(t.submitted).toEqual([]);
    for (const message of [TEXT.cabinetNameRequired, TEXT.displayNameRequired, TEXT.emailRequired, TEXT.passwordRequired]) {
      await expect.element(t.root.getByText(message)).toBeVisible();
    }
  });

  it('email invalide, mot de passe trop court, confirmation différente', async () => {
    const t = await setup({ withCabinet: false });
    await t.name.fill('Paul');
    await t.email.fill('pas-un-email');
    await t.password.fill('court');
    await t.confirm.fill('autre');
    await t.submit.click();

    expect(t.submitted).toEqual([]);
    await expect.element(t.root.getByText(TEXT.emailInvalid)).toBeVisible();
    await expect.element(t.root.getByText(TEXT.passwordMinLength)).toBeVisible();
    await expect.element(t.root.getByText(TEXT.confirmMismatch)).toBeVisible();
  });

  it('lien de vérification envoyé : le message remplace une éventuelle erreur', async () => {
    const t = await setup({ verificationEmailSent: true, error: 'Erreur précédente' });
    await expect.element(t.root.getByRole('status')).toHaveTextContent(TEXT.verificationSent);
    await expect.element(t.root.getByText('Erreur précédente')).not.toBeInTheDocument();
  });

  it("affiche l'erreur et bloque l'envoi pendant le traitement", async () => {
    const withError = await setup({ error: 'Un compte existe déjà avec cet email.' });
    await expect.element(withError.root.getByRole('alert')).toHaveTextContent('Un compte existe déjà avec cet email.');

    TestBed.resetTestingModule();
    const pending = await setup({ isPending: true });
    await expect.element(pending.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
  });

  it('propose de se connecter avec un compte existant', async () => {
    const t = await setup();
    await expect.element(t.root.getByRole('link', { name: TEXT.alreadyAccount })).toHaveAttribute('href', '/connexion');
  });
});
