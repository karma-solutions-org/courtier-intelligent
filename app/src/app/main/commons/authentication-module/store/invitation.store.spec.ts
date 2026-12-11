import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { AuthService } from '../services/auth.service';
import { InvitationService } from '../services/invitation.service';
import { InvitationStore } from './invitation.store';

describe('InvitationService', () => {
  it("transmet l'invitation à accepter à la function de l'équipe", async () => {
    const backend = new FakeBackendProvider().givenResponse('equipe-accepterInvitation', { cabinetId: 'c1', role: 'courtier' });
    TestBed.configureTestingModule({ providers: [{ provide: BackendProvider, useValue: backend }] });

    const result = await firstValueFrom(TestBed.inject(InvitationService).accept('c1', 'i1'));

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

  it("accepte l'invitation, recharge le token (nouveau cabinet et rôle) puis ouvre l'espace", () => {
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    expect(accept).toHaveBeenCalledExactlyOnceWith('c1', 'i1');
    expect(refreshToken).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/espace');
  });

  it('ignore un second clic pendant l’acceptation', () => {
    accept.mockReturnValueOnce(new Subject());
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    expect(accept).toHaveBeenCalledOnce();
    expect(store.isPending()).toBe(true);
  });

  it("invitation adressée à un autre email : propose de changer de compte", () => {
    accept.mockReturnValueOnce(
      throwError(() => ({ code: 'functions/permission-denied', message: 'Mauvais compte.', details: { reason: 'wrong_email' } })),
    );
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    expect(store.wrongAccount()).toBe(true);
    expect(store.error()).toContain("une autre adresse email");
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('autre refus : message du serveur, sans proposer de changer de compte', () => {
    accept.mockReturnValueOnce(throwError(() => ({ code: 'functions/not-found', message: 'Invitation expirée.' })));
    store.accept({ cabinetId: 'c1', invitationId: 'i1' });

    expect(store.wrongAccount()).toBe(false);
    expect(store.error()).toBe('Invitation expirée.');
  });
});
