import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { page } from 'vitest/browser';
import { AuthService } from '../../../services/auth.service';
import { InvitationService } from '../../../services/invitation.service';
import { AuthStore } from '../../../store/auth.store';
import { fakeAuthStore, FakeAuthStore } from '../../../../../../core/utils/unit-test-utils/mocks/fake-auth-store';
import { AcceptInvitationContainerComponent } from './accept-invitation-container.component';

const URL = '/invitation?cabinet=c1&invitation=i1';

describe('AcceptInvitationContainerComponent', () => {
  let store: FakeAuthStore;
  let invitations: { accept: ReturnType<typeof vi.fn> };
  let auth: { refreshToken: ReturnType<typeof vi.fn> };
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  async function open(email: string | null, params = { cabinet: 'c1', invitation: 'i1' }) {
    store = fakeAuthStore(email ? { uid: 'u1', email } : null);
    invitations = { accept: vi.fn(() => of(undefined)) };
    auth = { refreshToken: vi.fn(() => of(undefined)) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: AuthStore, useValue: store },
        { provide: InvitationService, useValue: invitations },
        { provide: AuthService, useValue: auth },
      ],
    });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(URL);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AcceptInvitationContainerComponent);
    fixture.componentRef.setInput('cabinet', params.cabinet);
    fixture.componentRef.setInput('invitation', params.invitation);
    await fixture.whenStable();
    return page.elementLocator(fixture.nativeElement);
  }

  describe('étant donné un visiteur pas connecté', () => {
    it("doit retenir l'invitation pour y revenir après connexion ou inscription quand il ouvre le lien", async () => {
      // quand
      await open(null);

      // alors
      expect(store.setRedirectUrl).toHaveBeenCalledWith(URL);
    });
  });

  describe('étant donné un courtier connecté', () => {
    it("doit signaler le lien comme incomplet quand il n'a pas de cabinet ou pas d'invitation", async () => {
      // quand
      const root = await open('paul@b.fr', { cabinet: 'c1', invitation: '' });

      // alors
      await expect.element(root.getByRole('alert')).toHaveTextContent("Ce lien d'invitation est incomplet. Utilisez le lien reçu par email.");
    });

    it("doit accepter l'invitation, recharger les droits puis ouvrir l'espace quand il rejoint le cabinet", async () => {
      // étant donné
      const root = await open('paul@b.fr');
      expect(store.setRedirectUrl).not.toHaveBeenCalled();

      // quand
      await root.getByRole('button', { name: 'Rejoindre le cabinet' }).click();

      // alors
      expect(invitations.accept).toHaveBeenCalledWith('c1', 'i1');
      expect(auth.refreshToken).toHaveBeenCalled();
      expect(navigateByUrl).toHaveBeenCalledWith('/espace');
    });

    it("doit proposer de changer de compte, puis revenir sur cette invitation quand l'invitation vise une autre adresse", async () => {
      // étant donné
      const root = await open('autre@b.fr');
      invitations.accept.mockReturnValue(
        throwError(() => ({ code: 'functions/permission-denied', message: 'Autre adresse.', details: { reason: 'wrong_email' } })),
      );

      // quand
      await root.getByRole('button', { name: 'Rejoindre le cabinet' }).click();
      await root.getByRole('button', { name: 'Changer de compte' }).click();

      // alors
      expect(store.setRedirectUrl).toHaveBeenCalledWith(URL);
      expect(store.signOut).toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });
  });
});
