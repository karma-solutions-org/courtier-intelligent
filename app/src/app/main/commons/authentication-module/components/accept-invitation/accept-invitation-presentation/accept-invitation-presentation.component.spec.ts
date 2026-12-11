import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { AcceptInvitationPresentationComponent } from './accept-invitation-presentation.component';
import { ACCEPT_INVITATION_PAGE_STRUCTURE as TEXT } from './accept-invitation-page.structure';

async function setup(inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
  });
  const fixture = TestBed.createComponent(AcceptInvitationPresentationComponent);
  for (const [name, value] of Object.entries({ signinUrl: '/connexion', signupUrl: '/inscription', ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  const events: string[] = [];
  fixture.componentInstance.accepted.subscribe(() => events.push('accepted'));
  fixture.componentInstance.switchAccount.subscribe(() => events.push('switchAccount'));
  await fixture.whenStable();
  return { root: page.elementLocator(fixture.nativeElement), events };
}

describe('AcceptInvitationPresentationComponent', () => {
  it('lien incomplet : le signale, sans aucune action', async () => {
    const { root } = await setup({ isValidLink: false });
    await expect.element(root.getByRole('alert')).toHaveTextContent(TEXT.invalidLink);
    await expect.element(root.getByRole('button')).not.toBeInTheDocument();
    await expect.element(root.getByRole('link')).not.toBeInTheDocument();
  });

  it('pas connecté : propose de créer son compte ou de se connecter', async () => {
    const { root } = await setup({ userEmail: null });
    await expect.element(root.getByText(TEXT.needAccount)).toBeVisible();
    await expect.element(root.getByRole('link', { name: TEXT.signup })).toHaveAttribute('href', '/inscription');
    await expect.element(root.getByRole('link', { name: TEXT.signin })).toHaveAttribute('href', '/connexion');
  });

  it('connecté : affiche le compte et permet de rejoindre le cabinet', async () => {
    const { root, events } = await setup({ userEmail: 'paul@cabinet.fr' });
    await expect.element(root.getByText('paul@cabinet.fr')).toBeVisible();
    await root.getByRole('button', { name: TEXT.accept }).click();
    expect(events).toEqual(['accepted']);
  });

  it("invitation envoyée à une autre adresse : explique et propose de changer de compte (pas d'acceptation)", async () => {
    const { root, events } = await setup({ userEmail: 'autre@mail.fr', wrongAccount: true });
    await expect.element(root.getByRole('alert')).toHaveTextContent(TEXT.wrongAccount);
    await expect.element(root.getByRole('button', { name: TEXT.accept })).not.toBeInTheDocument();

    await root.getByRole('button', { name: TEXT.switchAccount }).click();
    expect(events).toEqual(['switchAccount']);
  });

  it("autre erreur : affichée au-dessus du bouton ; pendant l'acceptation, bouton bloqué", async () => {
    const withError = await setup({ userEmail: 'paul@cabinet.fr', error: 'Invitation expirée.' });
    await expect.element(withError.root.getByRole('alert')).toHaveTextContent('Invitation expirée.');

    TestBed.resetTestingModule();
    const pending = await setup({ userEmail: 'paul@cabinet.fr', isPending: true });
    await expect.element(pending.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
  });
});
