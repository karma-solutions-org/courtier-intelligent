import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Session } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthUser } from '../../../../core/providers/authentication.provider';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { AuthService } from '../services/auth.service';
import { SessionService } from '../services/session.service';
import { AuthStore } from './auth.store';

const MEMBER: AuthUser = {
  uid: 'u1',
  email: 'lea@cabinet.fr',
  displayName: 'Léa',
  cabinetId: 'c1',
  role: 'admin',
  authTime: 1000,
  emailVerified: true,
} as AuthUser;

describe('AuthStore', () => {
  let user$: BehaviorSubject<AuthUser | null>;
  let activeSession: Subject<Session | null>;
  let sessionClosed: Subject<void>;
  type Mock = ReturnType<typeof vi.fn>;
  let auth: { user$: BehaviorSubject<AuthUser | null> } & Record<
    | 'signIn' | 'signUp' | 'completeSignUp' | 'signOut' | 'createCabinet' | 'sendPasswordReset'
    | 'resendEmailVerification' | 'waitForEmailVerification' | 'refreshToken' | 'pendingCabinetName',
    Mock
  >;
  let session: Record<'open' | 'close' | 'heartbeat' | 'watchActiveSession', Mock>;
  let router: { navigateByUrl: ReturnType<typeof vi.fn> };

  function create(initialUser: AuthUser | null = null) {
    user$ = new BehaviorSubject<AuthUser | null>(initialUser);
    activeSession = new Subject();
    sessionClosed = new Subject();
    auth = {
      user$,
      signIn: vi.fn(() => of(undefined)),
      signUp: vi.fn(() => of(undefined)),
      completeSignUp: vi.fn(() => of(undefined)),
      signOut: vi.fn(() => of(undefined)),
      createCabinet: vi.fn(() => of(undefined)),
      sendPasswordReset: vi.fn(() => of(undefined)),
      resendEmailVerification: vi.fn(() => of(undefined)),
      waitForEmailVerification: vi.fn(() => of(undefined)),
      refreshToken: vi.fn(() => of(undefined)),
      pendingCabinetName: vi.fn(() => 'Cabinet Martin'),
    };
    session = {
      open: vi.fn(() => of({})),
      close: vi.fn(() => of(undefined)),
      heartbeat: vi.fn(() => of(undefined)),
      watchActiveSession: vi.fn(() => activeSession),
    };
    router = { navigateByUrl: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: SessionService, useValue: session },
        { provide: Router, useValue: router },
        { provide: BackendProvider, useValue: { sessionClosed } },
      ],
    });
    const store = TestBed.inject(AuthStore);
    TestBed.tick();
    return store;
  }

  afterEach(() => vi.useRealTimers());

  describe('état de connexion', () => {
    it('déconnecté : initialisé, sans cabinet, prêt', () => {
      const store = create(null);
      expect(store.initialized()).toBe(true);
      expect(store.isAuthenticated()).toBe(false);
      expect(store.cabinetId()).toBeNull();
      expect(store.ready()).toBe(true);
      expect(session.open).not.toHaveBeenCalled();
    });

    it('membre de cabinet : ouvre la session de cet appareil, puis devient prêt', () => {
      const opened = new Subject<unknown>();
      const store = create(null);
      session.open.mockReturnValue(opened);
      user$.next(MEMBER);

      expect(store.cabinetId()).toBe('c1');
      expect(store.role()).toBe('admin');
      expect(store.sessionStatus()).toBe('opening');
      expect(store.ready()).toBe(false);

      opened.next({});
      expect(store.sessionStatus()).toBe('open');
      expect(store.ready()).toBe(true);
    });

    it('compte sans cabinet (inscription interrompue) : pas de session à ouvrir', () => {
      const store = create({ ...MEMBER, cabinetId: null });
      expect(session.open).not.toHaveBeenCalled();
      expect(store.ready()).toBe(true);
    });
  });

  describe('un seul appareil par utilisateur', () => {
    it('appareil non autorisé : déconnexion et écran dédié', () => {
      const store = create(null);
      session.open.mockReturnValue(throwError(() => ({ code: 'functions/permission-denied', message: 'x', details: { reason: 'device_not_authorized' } })));
      user$.next(MEMBER);

      expect(store.sessionStatus()).toBe('none');
      expect(store.sessionIssue()).toBe('device_not_authorized');
      expect(auth.signOut).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/appareil-non-autorise');
    });

    it('autre refus à l’ouverture : retour à la connexion avec le message', () => {
      const store = create(null);
      session.open.mockReturnValue(throwError(() => ({ code: 'functions/internal' })));
      user$.next(MEMBER);

      expect(store.sessionIssue()).toBeNull();
      expect(store.sessionNotice()).toBeTruthy();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/connexion');
    });

    it('session reprise par un autre appareil : déconnexion, écran « session ouverte ailleurs »', () => {
      const store = create(MEMBER);
      expect(store.sessionStatus()).toBe('open');
      expect(session.watchActiveSession).toHaveBeenCalledWith('c1', 'u1');

      // Ancien état du cache (avant notre connexion) : ignoré.
      activeSession.next({ authTime: 500 } as Session);
      expect(store.sessionStatus()).toBe('open');
      // Notre session devient visible, puis un autre appareil la remplace.
      activeSession.next({ authTime: 1000 } as Session);
      expect(store.sessionStatus()).toBe('open');
      activeSession.next({ authTime: 2000 } as Session);

      expect(store.sessionStatus()).toBe('none');
      expect(store.sessionIssue()).toBe('session_replaced');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/session-ouverte-ailleurs');
    });

    it('un appel refusé car la session est fermée déconnecte cet appareil', () => {
      const store = create(MEMBER);
      sessionClosed.next();
      expect(store.sessionIssue()).toBe('session_replaced');
      expect(auth.signOut).toHaveBeenCalled();
    });

    it("signal de vie aussitôt la session ouverte, puis toutes les 30 secondes ; une erreur ne coupe pas le suivi", () => {
      vi.useFakeTimers();
      create(MEMBER);
      expect(session.heartbeat).toHaveBeenCalledTimes(1);
      expect(session.heartbeat).toHaveBeenCalledWith('c1', 'u1');

      session.heartbeat.mockReturnValueOnce(throwError(() => new Error('hors ligne')));
      vi.advanceTimersByTime(30_000);
      vi.advanceTimersByTime(30_000);
      expect(session.heartbeat).toHaveBeenCalledTimes(3);
    });
  });

  describe('connexion', () => {
    it('va à l’espace, ou à la page demandée avant la connexion (une seule fois)', () => {
      const store = create();
      store.signIn({ email: 'a@b.fr', password: 'secret' });
      expect(router.navigateByUrl).toHaveBeenLastCalledWith('/espace');
      expect(store.isFulfilled()).toBe(true);

      store.setRedirectUrl('/invitation?code=abc');
      store.signIn({ email: 'a@b.fr', password: 'secret' });
      expect(router.navigateByUrl).toHaveBeenLastCalledWith('/invitation?code=abc');
      expect(store.redirectUrl()).toBeNull();
    });

    it("n'accepte qu'une page interne comme retour après connexion", () => {
      const store = create();
      for (const url of ['https://pirate.example', '//pirate.example', 'javascript:alert(1)']) {
        store.setRedirectUrl(url);
        expect(store.redirectUrl()).toBeNull();
      }
    });

    it('identifiants refusés : message lisible, sans révéler si le compte existe', () => {
      const store = create();
      auth.signIn.mockReturnValue(throwError(() => ({ code: 'auth/user-not-found' })));
      store.signIn({ email: 'a@b.fr', password: 'x' });
      expect(store.error()).toBe('Email ou mot de passe incorrect.');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });
  });

  describe('inscription', () => {
    it('lien de vérification envoyé, puis espace ouvert une fois le cabinet créé', () => {
      const store = create();
      const completed = new Subject<void>();
      auth.completeSignUp.mockReturnValue(completed);
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'Cabinet Martin' } as never);

      expect(store.verificationEmailSent()).toBe(true);
      expect(auth.completeSignUp).toHaveBeenCalledWith('Cabinet Martin');
      completed.next();
      expect(store.verificationEmailSent()).toBe(false);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/espace');
    });

    it('erreur Firebase Auth ou erreur du serveur : chacune avec son message', () => {
      const store = create();
      auth.signUp.mockReturnValueOnce(throwError(() => ({ code: 'auth/email-already-in-use' })));
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'X' } as never);
      expect(store.error()).toBe('Un compte existe déjà avec cet email.');

      auth.completeSignUp.mockReturnValueOnce(throwError(() => ({ code: 'functions/unavailable' })));
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'X' } as never);
      expect(store.error()).toBe('Le service est momentanément indisponible. Réessayez.');
      expect(store.verificationEmailSent()).toBe(false);
    });
  });

  describe('déconnexion', () => {
    it('ferme la session de cet appareil puis revient à l’accueil', () => {
      const store = create(MEMBER);
      store.signOut();
      expect(session.close).toHaveBeenCalled();
      expect(auth.signOut).toHaveBeenCalled();
      expect(store.sessionStatus()).toBe('none');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    });

    it('sans session ouverte : rien à fermer', () => {
      const store = create(null);
      store.signOut();
      expect(session.close).not.toHaveBeenCalled();
      expect(auth.signOut).toHaveBeenCalled();
    });
  });

  it('mot de passe oublié : email envoyé, et remise à zéro des indicateurs', () => {
    const store = create();
    store.sendPasswordReset('a@b.fr');
    expect(auth.sendPasswordReset).toHaveBeenCalledWith('a@b.fr');
    expect(store.resetEmailSent()).toBe(true);

    store.resetStatus();
    expect(store.resetEmailSent()).toBe(false);
    expect(store.requestStatus()).toBe('idle');
  });
});
