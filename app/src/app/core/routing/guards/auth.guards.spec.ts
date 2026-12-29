import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanMatchFn, PartialMatchRouteSnapshot, provideRouter, Route, Router, UrlSegment, UrlTree } from '@angular/router';
import { UserRole } from '@shared';
import { firstValueFrom, isObservable, Observable, of } from 'rxjs';
import { BackendProvider } from '../../providers/backend.provider';
import { mockAuthUser } from '../../utils/unit-test-utils/mocks/cabinet.mock';
import {
  FakeAuthenticationProvider,
  provideFakeAuthentication,
} from '../../utils/unit-test-utils/mocks/fake-authentication.provider';
import { FakeSessionService, provideFakeSession } from '../../utils/unit-test-utils/mocks/fake-session.service';
import { AuthStore } from '../../../main/commons/authentication-module/store/auth.store';
import { authGuard, guestGuard, roleGuard } from './auth.guards';

/** Le résultat d'un guard : `true`, ou l'URL vers laquelle il redirige. */
async function evaluate(guard: CanMatchFn): Promise<true | string> {
  const result = runInInjectionContext(TestBed.inject(EnvironmentInjector), () =>
    guard({} as Route, [] as UrlSegment[], {} as PartialMatchRouteSnapshot),
  );
  const value = isObservable(result) ? await firstValueFrom(result as Observable<boolean | UrlTree>) : await result;
  return value === true ? true : (value as UrlTree).toString();
}

describe('Guards', () => {
  let auth: FakeAuthenticationProvider;
  let session: FakeSessionService;

  const signInAs = (role: UserRole | null) => auth.signInAs(mockAuthUser({ role, cabinetId: role ? 'cabinet' : null }));

  beforeEach(() => {
    auth = new FakeAuthenticationProvider();
    session = new FakeSessionService();
    TestBed.configureTestingModule({
      providers: [
        // Route attrape-tout : la déconnexion d'un appareil refusé navigue vers /connexion.
        provideRouter([{ path: '**', children: [] }]),
        provideFakeAuthentication(auth),
        provideFakeSession(session),
        { provide: BackendProvider, useValue: { call: vi.fn(() => of({})) } },
      ],
    });
  });

  describe('authGuard', () => {
    it('doit laisser passer un utilisateur connecté', async () => {
      // étant donné
      signInAs('courtier');

      // quand
      const result = await evaluate(authGuard);

      // alors
      expect(result).toBe(true);
    });

    it('doit renvoyer un visiteur vers la connexion', async () => {
      // étant donné
      auth.signOutUser();

      // quand
      const result = await evaluate(authGuard);

      // alors
      expect(result).toBe('/connexion');
    });

    it("doit attendre que Firebase ait donné l'état de connexion avant de décider", async () => {
      // quand
      const decision = evaluate(authGuard);
      signInAs('courtier');

      // alors
      expect(await decision).toBe(true);
    });
  });

  describe('guestGuard', () => {
    it("doit renvoyer un utilisateur déjà connecté vers son espace", async () => {
      // étant donné
      signInAs('admin');

      // quand
      const result = await evaluate(guestGuard);

      // alors
      expect(result).toBe('/espace');
    });

    it('doit laisser un visiteur accéder aux pages de connexion', async () => {
      // étant donné
      auth.signOutUser();

      // quand
      const result = await evaluate(guestGuard);

      // alors
      expect(result).toBe(true);
    });
  });

  describe('roleGuard', () => {
    it("doit refuser les paramètres du cabinet à un courtier", async () => {
      // étant donné
      signInAs('courtier');

      // quand
      const result = await evaluate(roleGuard('admin'));

      // alors
      expect(result).toBe('/espace');
    });

    it("doit ouvrir les paramètres du cabinet à l'admin", async () => {
      // étant donné
      signInAs('admin');

      // quand
      const result = await evaluate(roleGuard('admin'));

      // alors
      expect(result).toBe(true);
    });

    it('doit laisser passer un rôle autorisé', async () => {
      // étant donné
      signInAs('courtier');

      // quand
      const result = await evaluate(roleGuard('admin', 'courtier'));

      // alors
      expect(result).toBe(true);
    });

    it("doit refuser un compte qui n'a pas encore de rôle", async () => {
      // étant donné
      signInAs(null);

      // quand
      const result = await evaluate(roleGuard('admin', 'courtier'));

      // alors
      expect(result).toBe('/espace');
    });
  });

  describe('Un seul appareil', () => {
    it("doit ouvrir la session de l'appareil avant de laisser entrer un membre de cabinet", async () => {
      // étant donné
      signInAs('courtier');

      // quand
      const result = await evaluate(authGuard);

      // alors
      expect(result).toBe(true);
      expect(session.open).toHaveBeenCalledOnce();
    });

    it("doit déconnecter un autre appareil et afficher l'écran « Appareil non autorisé » quand sa session est refusée", async () => {
      // étant donné
      session.refuseWith = "Cet appareil n'est pas autorisé : votre compte est lié à un autre appareil.";
      session.refuseReason = 'device_not_authorized';
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');

      // quand
      const decision = evaluate(authGuard);
      signInAs('courtier');

      // alors
      // L'ouverture de session est refusée : l'appareil est déconnecté…
      expect(auth.signOut).toHaveBeenCalled();
      auth.signOutUser();
      // … et renvoyé vers la connexion, sans jamais être entré dans l'espace.
      expect(await decision).toBe('/connexion');
      expect(TestBed.inject(AuthStore).sessionIssue()).toBe('device_not_authorized');
      expect(navigate).toHaveBeenCalledWith('/appareil-non-autorise');
    });

    it("doit envoyer un compte sans cabinet créer son cabinet, sans ouvrir de session", async () => {
      // étant donné
      signInAs(null);

      // quand
      const result = await evaluate(authGuard);

      // alors
      expect(result).toBe('/creer-mon-cabinet');
      expect(session.open).not.toHaveBeenCalled();
    });
  });
});
