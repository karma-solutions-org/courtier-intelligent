import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { AuthService } from '../services/auth.service';
import { InvitationService } from '../services/invitation.service';
import { InvitationStore } from './invitation.store';

describe('InvitationService', () => {
  it("doit transmettre l'invitation à accepter à la function de l'équipe", async () => {
    // étant donné
    const backend = new FakeBackendProvider().givenResponse('equipe-accepterInvitation', { cabinetId: 'c1', role: 'courtier' });
    TestBed.configureTestingModule({ providers: [{ provide: BackendProvider, useValue: backend }] });

    // quand
    const result = await firstValueFrom(TestBed.inject(InvitationService).accept('c1', 'i1'));

    // alors
    expect(result).toEqual({ cabinetId: 'c1', role: 'courtier' });
    expect(backend.calls).toEqual([{ name: 'equipe-accepterInvitation', data: { cabinetId: 'c1', invitationId: 'i1' } }]);
  });
});

describe('InvitationStore', () => {
  let accept: ReturnType<typeof vi.fn>;
  let refreshToken: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let store: InstanceType<typeof InvitationStore>;

  beforeEach(() => {
    accept = vi.fn(() => of({ cabinetId: 'c1', role: 'courtier' }));
    refreshToken = vi.fn(() => of(undefined));
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      providers: [
        InvitationStore,
        { provide: InvitationService, useValue: { accept } },
        { provide: AuthService, useValue: { refreshToken } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
    store = TestBed.inject(InvitationStore);
  });

  it("doit accepter l'invitation, recharger le token (nouveau cabinet et rôle) puis ouvrir l'espace", () => {
    // quand
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    // alors
    expect(accept).toHaveBeenCalledExactlyOnceWith('c1', 'i1');
    expect(refreshToken).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/espace');
  });

  it('doit ignorer un second clic pendant l’acceptation', () => {
    // étant donné
    accept.mockReturnValueOnce(new Subject());
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    // quand
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    // alors
    expect(accept).toHaveBeenCalledOnce();
    expect(store.isPending()).toBe(true);
  });

  it("doit proposer de changer de compte quand l'invitation est adressée à un autre email", () => {
    // étant donné
    accept.mockReturnValueOnce(
      throwError(() => ({ code: 'functions/permission-denied', message: 'Mauvais compte.', details: { reason: 'wrong_email' } })),
    );

    // quand
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    // alors
    expect(store.wrongAccount()).toBe(true);
    expect(store.error()).toContain("une autre adresse email");
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('doit afficher le message du serveur, sans proposer de changer de compte, quand l’invitation est refusée pour une autre raison', () => {
    // étant donné
    accept.mockReturnValueOnce(throwError(() => ({ code: 'functions/not-found', message: 'Invitation expirée.' })));

    // quand
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    // alors
    expect(store.wrongAccount()).toBe(false);
    expect(store.error()).toBe('Invitation expirée.');
  });
});
