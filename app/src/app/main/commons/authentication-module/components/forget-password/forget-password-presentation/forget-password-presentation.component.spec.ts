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
  it("envoie l'email saisi", async () => {
    const t = await setup();
    await t.email.fill('lea@cabinet.fr');
    await t.submit.click();
    expect(t.sent).toEqual(['lea@cabinet.fr']);
  });

  it('email vide ou invalide : signalé, rien ne part', async () => {
    const t = await setup();
    await t.submit.click();
    await expect.element(t.root.getByText(TEXT.emailRequired)).toBeVisible();

    await t.email.fill('pas-un-email');
    await t.submit.click();
    await expect.element(t.root.getByText(TEXT.emailInvalid)).toBeVisible();
    expect(t.sent).toEqual([]);
  });

  it("lien envoyé : message neutre (ne révèle pas si le compte existe), formulaire masqué", async () => {
    const t = await setup({ emailSent: true });
    await expect.element(t.root.getByRole('status')).toHaveTextContent(TEXT.success);
    await expect.element(t.email).not.toBeInTheDocument();
  });

  it("affiche l'erreur, bloque l'envoi pendant le traitement, et ramène à la connexion", async () => {
    const t = await setup({ error: 'Trop de tentatives.', isPending: true });
    await expect.element(t.root.getByRole('alert')).toHaveTextContent('Trop de tentatives.');
    await expect.element(t.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
    await expect.element(t.root.getByRole('link', { name: TEXT.backToSignin })).toHaveAttribute('href', '/connexion');
  });
});
