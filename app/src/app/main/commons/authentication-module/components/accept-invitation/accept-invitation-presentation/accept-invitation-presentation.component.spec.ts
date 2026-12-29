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
  it('doit signaler un lien incomplet, sans aucune action', async () => {
    // étant donné
    const { root } = await setup({ isValidLink: false });

    // alors
    await expect.element(root.getByRole('alert')).toHaveTextContent(TEXT.invalidLink);
    await expect.element(root.getByRole('button')).not.toBeInTheDocument();
    await expect.element(root.getByRole('link')).not.toBeInTheDocument();
  });

  describe('étant donné un visiteur pas connecté', () => {
    it('doit proposer de créer son compte ou de se connecter', async () => {
      // étant donné
      const { root } = await setup({ userEmail: null });

      // alors
      await expect.element(root.getByText(TEXT.needAccount)).toBeVisible();
      await expect.element(root.getByRole('link', { name: TEXT.signup })).toHaveAttribute('href', '/inscription');
      await expect.element(root.getByRole('link', { name: TEXT.signin })).toHaveAttribute('href', '/connexion');
    });
  });

  describe('étant donné un courtier connecté', () => {
    it("doit afficher le compte et émettre l'acceptation quand il rejoint le cabinet", async () => {
      // étant donné
      const { root, events } = await setup({ userEmail: 'paul@cabinet.fr' });
      await expect.element(root.getByText('paul@cabinet.fr')).toBeVisible();

      // quand
      await root.getByRole('button', { name: TEXT.accept }).click();

      // alors
      expect(events).toEqual(['accepted']);
    });

    it("doit expliquer et proposer de changer de compte, sans acceptation, quand l'invitation a été envoyée à une autre adresse", async () => {
      // étant donné
      const { root, events } = await setup({ userEmail: 'autre@mail.fr', wrongAccount: true });
      await expect.element(root.getByRole('alert')).toHaveTextContent(TEXT.wrongAccount);
      await expect.element(root.getByRole('button', { name: TEXT.accept })).not.toBeInTheDocument();

      // quand
      await root.getByRole('button', { name: TEXT.switchAccount }).click();

      // alors
      expect(events).toEqual(['switchAccount']);
    });

    it('doit afficher une autre erreur au-dessus du bouton', async () => {
      // étant donné
      const withError = await setup({ userEmail: 'paul@cabinet.fr', error: 'Invitation expirée.' });

      // alors
      await expect.element(withError.root.getByRole('alert')).toHaveTextContent('Invitation expirée.');
    });

    it("doit bloquer le bouton pendant l'acceptation", async () => {
      // étant donné
      const pending = await setup({ userEmail: 'paul@cabinet.fr', isPending: true });

      // alors
      await expect.element(pending.root.getByRole('button', { name: 'Traitement en cours' })).toBeDisabled();
    });
  });
});
