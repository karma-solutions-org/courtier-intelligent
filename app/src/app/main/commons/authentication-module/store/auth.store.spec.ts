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

  describe('étant donné un utilisateur déconnecté', () => {
    it('doit être initialisé, sans cabinet et prêt, sans ouvrir de session', () => {
      // quand
      const store = create(null);

      // alors
      expect(store.initialized()).toBe(true);
      expect(store.isAuthenticated()).toBe(false);
      expect(store.cabinetId()).toBeNull();
      expect(store.ready()).toBe(true);
      expect(session.open).not.toHaveBeenCalled();
    });

    it('doit aller à l’espace, ou à la page demandée avant la connexion (une seule fois), quand il se connecte', () => {
      // étant donné
      const store = create();

      // quand
      store.signIn({ email: 'a@b.fr', password: 'secret' });

      // alors
      expect(router.navigateByUrl).toHaveBeenLastCalledWith('/espace');
      expect(store.isFulfilled()).toBe(true);

      // quand
      store.setRedirectUrl('/invitation?code=abc');
      store.signIn({ email: 'a@b.fr', password: 'secret' });

      // alors
      expect(router.navigateByUrl).toHaveBeenLastCalledWith('/invitation?code=abc');
      expect(store.redirectUrl()).toBeNull();
    });

    it("doit n'accepter qu'une page interne comme retour après connexion", () => {
      // étant donné
      const store = create();
      for (const url of ['https://pirate.example', '//pirate.example', 'javascript:alert(1)']) {
        // quand
        store.setRedirectUrl(url);

        // alors
        expect(store.redirectUrl()).toBeNull();
      }
    });

    it('doit afficher un message lisible, sans révéler si le compte existe, quand les identifiants sont refusés', () => {
      // étant donné
      const store = create();
      auth.signIn.mockReturnValue(throwError(() => ({ code: 'auth/user-not-found' })));

      // quand
      store.signIn({ email: 'a@b.fr', password: 'x' });

      // alors
      expect(store.error()).toBe('Email ou mot de passe incorrect.');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('doit signaler le lien de vérification envoyé, puis ouvrir l’espace une fois le cabinet créé, quand il s’inscrit', () => {
      // étant donné
      const store = create();
      const completed = new Subject<void>();
      auth.completeSignUp.mockReturnValue(completed);

      // quand
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'Cabinet Martin' } as never);

      // alors
      expect(store.verificationEmailSent()).toBe(true);
      expect(auth.completeSignUp).toHaveBeenCalledWith('Cabinet Martin');

      // quand
      completed.next();

      // alors
      expect(store.verificationEmailSent()).toBe(false);
      expect(router.navigateByUrl).toHaveBeenCalledWith('/espace');
    });

    it('doit afficher son message pour une erreur Firebase Auth et pour une erreur du serveur quand l’inscription échoue', () => {
      // étant donné
      const store = create();
      auth.signUp.mockReturnValueOnce(throwError(() => ({ code: 'auth/email-already-in-use' })));

      // quand
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'X' } as never);

      // alors
      expect(store.error()).toBe('Un compte existe déjà avec cet email.');

      // quand
      auth.completeSignUp.mockReturnValueOnce(throwError(() => ({ code: 'functions/unavailable' })));
      store.signUp({ email: 'a@b.fr', password: 'secret', cabinetName: 'X' } as never);

      // alors
      expect(store.error()).toBe('Le service est momentanément indisponible. Réessayez.');
      expect(store.verificationEmailSent()).toBe(false);
    });

    it('doit le déconnecter sans rien fermer quand il n’a pas de session ouverte', () => {
      // étant donné
      const store = create(null);

      // quand
      store.signOut();

      // alors
      expect(session.close).not.toHaveBeenCalled();
      expect(auth.signOut).toHaveBeenCalled();
    });

    it('doit envoyer l’email de mot de passe oublié, puis remettre les indicateurs à zéro', () => {
      // étant donné
      const store = create();

      // quand
      store.sendPasswordReset('a@b.fr');

      // alors
      expect(auth.sendPasswordReset).toHaveBeenCalledWith('a@b.fr');
      expect(store.resetEmailSent()).toBe(true);

      // quand
      store.resetStatus();

      // alors
      expect(store.resetEmailSent()).toBe(false);
      expect(store.requestStatus()).toBe('idle');
    });
  });

  it("doit être prêt sans ouvrir de session quand le compte n'a pas de cabinet (inscription interrompue)", () => {
    // quand
    const store = create({ ...MEMBER, cabinetId: null });

    // alors
    expect(session.open).not.toHaveBeenCalled();
    expect(store.ready()).toBe(true);
  });

  describe('étant donné un membre de cabinet qui se connecte', () => {
    it('doit ouvrir la session de cet appareil, puis devenir prêt', () => {
      // étant donné
      const opened = new Subject<unknown>();
      const store = create(null);
      session.open.mockReturnValue(opened);

      // quand
      user$.next(MEMBER);

      // alors
      expect(store.cabinetId()).toBe('c1');
      expect(store.role()).toBe('admin');
      expect(store.sessionStatus()).toBe('opening');
      expect(store.ready()).toBe(false);

      // quand
      opened.next({});

      // alors
      expect(store.sessionStatus()).toBe('open');
      expect(store.ready()).toBe(true);
    });

    it("doit le déconnecter et ouvrir l'écran dédié quand l'appareil n'est pas autorisé", () => {
      // étant donné
      const store = create(null);
      session.open.mockReturnValue(throwError(() => ({ code: 'functions/permission-denied', message: 'x', details: { reason: 'device_not_authorized' } })));

      // quand
      user$.next(MEMBER);

      // alors
      expect(store.sessionStatus()).toBe('none');
      expect(store.sessionIssue()).toBe('device_not_authorized');
      expect(auth.signOut).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/appareil-non-autorise');
    });

    it('doit revenir à la connexion avec le message quand l’ouverture est refusée pour une autre raison', () => {
      // étant donné
      const store = create(null);
      session.open.mockReturnValue(throwError(() => ({ code: 'functions/internal' })));

      // quand
      user$.next(MEMBER);

      // alors
      expect(store.sessionIssue()).toBeNull();
      expect(store.sessionNotice()).toBeTruthy();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/connexion');
    });
  });

  describe('étant donné un membre de cabinet avec sa session ouverte sur cet appareil', () => {
    it('doit le déconnecter et ouvrir l’écran « session ouverte ailleurs » quand un autre appareil reprend la session', () => {
      // étant donné
      const store = create(MEMBER);
      expect(store.sessionStatus()).toBe('open');
      expect(session.watchActiveSession).toHaveBeenCalledWith('c1', 'u1');

      // quand
      // Ancien état du cache (avant notre connexion) : ignoré.
      activeSession.next({ authTime: 500 } as Session);

      // alors
      expect(store.sessionStatus()).toBe('open');

      // quand
      // Notre session devient visible, puis un autre appareil la remplace.
      activeSession.next({ authTime: 1000 } as Session);

      // alors
      expect(store.sessionStatus()).toBe('open');

      // quand
      activeSession.next({ authTime: 2000 } as Session);

      // alors
      expect(store.sessionStatus()).toBe('none');
      expect(store.sessionIssue()).toBe('session_replaced');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/session-ouverte-ailleurs');
    });

    it('doit déconnecter cet appareil quand un appel est refusé car la session est fermée', () => {
      // étant donné
      const store = create(MEMBER);

      // quand
      sessionClosed.next();

      // alors
      expect(store.sessionIssue()).toBe('session_replaced');
      expect(auth.signOut).toHaveBeenCalled();
    });

    it('doit envoyer un signal de vie aussitôt, puis toutes les 30 secondes, sans couper le suivi sur une erreur', () => {
      // étant donné
      vi.useFakeTimers();

      // quand
      create(MEMBER);

      // alors
      expect(session.heartbeat).toHaveBeenCalledTimes(1);
      expect(session.heartbeat).toHaveBeenCalledWith('c1', 'u1');

      // quand
      session.heartbeat.mockReturnValueOnce(throwError(() => new Error('hors ligne')));
      vi.advanceTimersByTime(30_000);
      vi.advanceTimersByTime(30_000);

      // alors
      expect(session.heartbeat).toHaveBeenCalledTimes(3);
    });

    it('doit fermer la session de cet appareil puis revenir à l’accueil quand il se déconnecte', () => {
      // étant donné
      const store = create(MEMBER);

      // quand
      store.signOut();

      // alors
      expect(session.close).toHaveBeenCalled();
      expect(auth.signOut).toHaveBeenCalled();
      expect(store.sessionStatus()).toBe('none');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/');
    });
  });
});
