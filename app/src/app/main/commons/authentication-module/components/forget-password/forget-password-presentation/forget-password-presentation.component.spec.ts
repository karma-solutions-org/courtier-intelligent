import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { ForgetPasswordPresentationComponent } from './forget-password-presentation.component';
import { FORGET_PASSWORD_PAGE_STRUCTURE as TEXT } from './forget-password-page.structure';

async function setup(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(ForgetPasswordPresentationComponent);
  for (const [name, value] of Object.entries({ signinUrl: '/connexion', ...inputs })) fixture.componentRef.setInput(name, value);
  const sent: string[] = [];
  fixture.componentInstance.submitted.subscribe(email => sent.push(email));
  await fixture.whenStable();
  const root = page.elementLocator(fixture.nativeElement);
  return { root, sent, email: root.getByRole('textbox', { name: /^Email/ }), submit: root.getByRole('button', { name: TEXT.submit }) };
}

describe('ForgetPasswordPresentationComponent', () => {
  it("doit émettre l'email saisi quand le courtier envoie le formulaire", async () => {
    // étant donné
    const t = await setup();

    // quand
    await t.email.fill('lea@cabinet.fr');
    await t.submit.click();

    // alors
    expect(t.sent).toEqual(['lea@cabinet.fr']);
  });

  it("doit signaler l'email vide puis invalide, sans rien émettre, quand le courtier envoie le formulaire", async () => {
    // étant donné
    const t = await setup();

    // quand
    await t.submit.click();

    // alors
    await expect.element(t.root.getByText(TEXT.emailRequired)).toBeVisible();

    // quand
    await t.email.fill('pas-un-email');
    await t.submit.click();

    // alors
    await expect.element(t.root.getByText(TEXT.emailInvalid)).toBeVisible();
    expect(t.sent).toEqual([]);
  });

  it('doit afficher un message neutre, qui ne révèle pas si le compte existe, et masquer le formulaire quand le lien est envoyé', async () => {
    // étant donné
    const t = await setup({ emailSent: true });

    // alors
    await expect.element(t.root.getByRole('status')).toHaveTextContent(TEXT.success);
    await expect.element(t.email).not.toBeInTheDocument();
  });

  it("doit afficher l'erreur, bloquer l'envoi pendant le traitement et ramener à la connexion", async () => {
    // étant donné
    const t = await setup({ error: 'Trop de tentatives.', isPending: true });

    // alors
    await expect.element(t.root.getByRole('alert')).toHaveTextContent('Trop de tentatives.');
    await expect.element(t.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
    await expect.element(t.root.getByRole('link', { name: TEXT.backToSignin })).toHaveAttribute('href', '/connexion');
  });
});
