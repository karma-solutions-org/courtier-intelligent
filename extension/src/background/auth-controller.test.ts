import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthedUser,
  AuthPort,
  BackendPort,
  createAuthController,
  MESSAGES,
  toAiMessage,
  SessionPort,
  SessionRead,
  toUserMessage,
  UserFacingError,
} from './auth-controller';

const courtier: AuthedUser = {
  uid: 'u1',
  email: 'jean@cabinet.fr',
  displayName: 'Jean Dupont',
  cabinetId: 'cabinet-1',
  role: 'courtier',
  authTime: 1_790_000_500,
};

/** Fabrique un contrôleur avec des ports simulés ; `state` permet de changer ce que Firebase et Firestore « répondent ». */
function setup() {
  const state: { user: AuthedUser | null; session: SessionRead; signInResult: AuthedUser | Error; openError: unknown } = {
    user: null,
    session: { kind: 'open', extensionAuthTime: courtier.authTime },
    signInResult: courtier,
    openError: null,
  };
  const auth: AuthPort = {
    signIn: vi.fn(async () => {
      if (state.signInResult instanceof Error) throw state.signInResult;
      state.user = state.signInResult;
      return state.signInResult;
    }),
    signInWithToken: vi.fn(async () => {
      if (state.signInResult instanceof Error) throw state.signInResult;
      state.user = state.signInResult;
      return state.signInResult;
    }),
    signOut: vi.fn(async () => {
      state.user = null;
    }),
    currentUser: vi.fn(async () => state.user),
  };
  const backend: BackendPort = {
    openExtensionSession: vi.fn(async () => {
      if (state.openError) throw state.openError;
    }),
    closeExtensionSession: vi.fn(async () => undefined),
  };
  const sessions: SessionPort = { read: vi.fn(async () => state.session) };
  const controller = createAuthController({ auth, backend, sessions });
  const changes: string[] = [];
  controller.onChange(s => changes.push(s.status === 'signed_in' ? 'signed_in' : `signed_out:${s.notice ?? ''}`));
  return { state, auth, backend, sessions, controller, changes };
}

describe('createAuthController', () => {
  describe('étant donné un courtier qui se connecte par e-mail et mot de passe (E6-1)', () => {
    let t: ReturnType<typeof setup>;
    beforeEach(() => {
      t = setup();
    });

    it('doit connecter un courtier de cabinet dont la session de l’app est ouverte', async () => {
      // quand
      const result = await t.controller.signIn(' jean@cabinet.fr ', 'secret');

      // alors
      expect(t.auth.signIn).toHaveBeenCalledWith('jean@cabinet.fr', 'secret');
      expect(t.backend.openExtensionSession).toHaveBeenCalledOnce();
      expect(result).toEqual({
        status: 'signed_in',
        user: { uid: 'u1', email: 'jean@cabinet.fr', displayName: 'Jean Dupont', cabinetId: 'cabinet-1', role: 'courtier' },
      });
      expect(t.changes).toEqual(['signed_in']);
    });

    it('doit refuser un compte sans cabinet, et le déconnecter', async () => {
      // étant donné
      t.state.signInResult = { ...courtier, cabinetId: null, role: null };

      // quand
      const connexion = t.controller.signIn('a@b.fr', 'x');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.noCabinet);
      expect(t.backend.openExtensionSession).not.toHaveBeenCalled();
      expect(t.auth.signOut).toHaveBeenCalledOnce();
      expect(await t.controller.getState()).toEqual({ status: 'signed_out', notice: null });
    });

    it('doit refuser, et déconnecter, quand aucune session de l’app n’est ouverte sur l’appareil', async () => {
      // étant donné
      t.state.openError = { code: 'functions/failed-precondition', message: 'peu importe', details: { reason: 'no_app_session' } };

      // quand
      const connexion = t.controller.signIn('a@b.fr', 'x');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.noAppSession);
      expect(t.auth.signOut).toHaveBeenCalledOnce();
      expect(await t.controller.getState()).toEqual({ status: 'signed_out', notice: null });
      expect(t.changes).toEqual([]);
    });

    it('doit refuser un mauvais mot de passe avec un message clair', async () => {
      // étant donné
      t.state.signInResult = Object.assign(new Error('x'), { code: 'auth/invalid-credential' });

      // quand
      const connexion = t.controller.signIn('a@b.fr', 'mauvais');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.badCredentials);
      expect(t.backend.openExtensionSession).not.toHaveBeenCalled();
    });

    it('doit refuser un compte désactivé par le serveur (cabinet désactivé, membre désactivé)', async () => {
      // étant donné
      t.state.openError = { code: 'functions/permission-denied', message: 'Ce cabinet est désactivé.' };

      // quand
      const connexion = t.controller.signIn('a@b.fr', 'x');

      // alors
      await expect(connexion).rejects.toThrow('Ce cabinet est désactivé.');
      expect(t.auth.signOut).toHaveBeenCalled();
    });

    it('doit lever une UserFacingError (message affichable tel quel) quand la connexion échoue', async () => {
      // étant donné
      t.state.signInResult = Object.assign(new Error('x'), { code: 'auth/network-request-failed' });

      // quand
      const connexion = t.controller.signIn('a@b.fr', 'x');

      // alors
      await expect(connexion).rejects.toBeInstanceOf(UserFacingError);
    });
  });

  describe('étant donné un courtier connecté automatiquement par le jeton de l’app', () => {
    let t: ReturnType<typeof setup>;
    beforeEach(() => {
      t = setup();
    });

    it('doit connecter avec le jeton transmis par l’app et ouvrir la session d’extension', async () => {
      // quand
      const result = await t.controller.signInWithToken('jeton-app');

      // alors
      expect(t.auth.signInWithToken).toHaveBeenCalledWith('jeton-app');
      expect(t.auth.signIn).not.toHaveBeenCalled();
      expect(t.backend.openExtensionSession).toHaveBeenCalledOnce();
      expect(result).toMatchObject({ status: 'signed_in', user: { uid: 'u1', cabinetId: 'cabinet-1' } });
      expect(t.changes).toEqual(['signed_in']);
    });

    it('doit refuser un compte sans cabinet, et le déconnecter', async () => {
      // étant donné
      t.state.signInResult = { ...courtier, cabinetId: null, role: null };

      // quand
      const connexion = t.controller.signInWithToken('jeton-app');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.noCabinet);
      expect(t.backend.openExtensionSession).not.toHaveBeenCalled();
      expect(t.auth.signOut).toHaveBeenCalledOnce();
    });

    it('doit refuser, et déconnecter, quand l’extension n’est pas sur l’appareil de l’app', async () => {
      // étant donné
      t.state.openError = { code: 'functions/failed-precondition', message: 'x', details: { reason: 'device_mismatch' } };

      // quand
      const connexion = t.controller.signInWithToken('jeton-app');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.wrongDevice);
      expect(t.auth.signOut).toHaveBeenCalledOnce();
      expect(t.changes).toEqual([]);
    });

    it('doit donner un message affichable quand le jeton est expiré ou invalide', async () => {
      // étant donné
      t.state.signInResult = Object.assign(new Error('x'), { code: 'auth/invalid-custom-token' });

      // quand
      const connexion = t.controller.signInWithToken('perime');

      // alors
      await expect(connexion).rejects.toThrow(MESSAGES.autoConnectExpired);
      expect(t.backend.openExtensionSession).not.toHaveBeenCalled();
    });
  });

  describe('étant donné une extension connectée dans la même seconde que l’app (même auth_time : le serveur refuse)', () => {
    const sameSecond = { code: 'functions/failed-precondition', message: 'Réessayez dans quelques secondes.', details: { reason: 'retry' } };
    let t: ReturnType<typeof setup>;
    beforeEach(() => {
      vi.useFakeTimers();
      t = setup();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ['le jeton de l’app', 'signInWithToken' as const, (c: typeof t.controller) => c.signInWithToken('jeton-app')],
      ['e-mail et mot de passe', 'signIn' as const, (c: typeof t.controller) => c.signIn('jean@cabinet.fr', 'secret')],
    ])('doit se reconnecter avec %s à la seconde suivante, sans rien demander au courtier', async (_, port, connect) => {
      // étant donné
      vi.mocked(t.backend.openExtensionSession).mockRejectedValueOnce(sameSecond);

      // quand
      const connexion = connect(t.controller);
      await vi.advanceTimersByTimeAsync(1_000);

      // alors
      expect(t.auth[port]).toHaveBeenCalledOnce(); // toujours la même seconde, peut-être
      expect(t.auth.signOut).toHaveBeenCalledOnce(); // le jeton indiscernable de celui de l'app n'est pas gardé
      await vi.advanceTimersByTimeAsync(100);
      expect(await connexion).toMatchObject({ status: 'signed_in', user: { uid: 'u1' } });
      expect(t.auth[port]).toHaveBeenCalledTimes(2);
      expect(t.changes).toEqual(['signed_in']);
    });

    it('doit ne se reconnecter qu’une fois, puis afficher le message du serveur', async () => {
      // étant donné
      t.state.openError = sameSecond;

      // quand
      const connexion = expect(t.controller.signInWithToken('jeton-app')).rejects.toThrow('Réessayez dans quelques secondes.');
      await vi.advanceTimersByTimeAsync(10_000);

      // alors
      await connexion;
      expect(t.auth.signInWithToken).toHaveBeenCalledTimes(2);
      expect(await t.controller.getState()).toEqual({ status: 'signed_out', notice: null });
    });
  });

  describe('étant donné une vérification de la session pendant une connexion (réveil du service worker, side panel ouvert)', () => {
    let t: ReturnType<typeof setup>;
    beforeEach(() => {
      t = setup();
      t.state.session = { kind: 'open', extensionAuthTime: null }; // la connexion n'est pas encore enregistrée
    });

    it('doit ne pas couper la connexion en cours, ni la dire déjà établie', async () => {
      // étant donné
      let accept = (): void => undefined;
      vi.mocked(t.backend.openExtensionSession).mockReturnValueOnce(new Promise(resolve => (accept = () => resolve())));
      const connexion = t.controller.signInWithToken('jeton-app');
      await vi.waitFor(() => expect(t.backend.openExtensionSession).toHaveBeenCalled());

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state).toEqual({ status: 'signed_out', notice: null });
      expect(t.auth.signOut).not.toHaveBeenCalled();
      accept();
      expect(await connexion).toMatchObject({ status: 'signed_in' });
      expect(await t.controller.getState()).toMatchObject({ status: 'signed_in' });
    });

    it('doit ne pas couper une connexion aboutie pendant la lecture de la session', async () => {
      // étant donné
      t.state.user = { ...courtier, authTime: 1 };
      let answer = (_: SessionRead): void => undefined;
      vi.mocked(t.sessions.read).mockReturnValueOnce(new Promise(resolve => (answer = resolve)));
      const verification = t.controller.verify();
      await vi.waitFor(() => expect(t.sessions.read).toHaveBeenCalled());

      // quand
      await t.controller.signInWithToken('jeton-app');
      answer({ kind: 'open', extensionAuthTime: null });

      // alors
      expect(await verification).toMatchObject({ status: 'signed_in' });
      expect(t.auth.signOut).not.toHaveBeenCalled();
    });
  });

  describe('étant donné un courtier connecté dont la session est gardée (E6-3)', () => {
    let t: ReturnType<typeof setup>;
    beforeEach(async () => {
      t = setup();
      await t.controller.signIn('jean@cabinet.fr', 'secret');
      t.changes.length = 0;
    });

    it('doit rester connecté tant que la connexion de l’extension est enregistrée dans la session de l’app', async () => {
      // quand
      const state = await t.controller.verify();

      // alors
      expect(state).toMatchObject({ status: 'signed_in' });
      expect(t.auth.signOut).not.toHaveBeenCalled();
      expect(t.changes).toEqual([]);
    });

    it('doit perdre l’accès dès que la session de l’app est coupée (déconnexion, appareil réinitialisé, membre désactivé)', async () => {
      // étant donné
      t.state.session = { kind: 'closed' };

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state).toEqual({ status: 'signed_out', notice: MESSAGES.sessionClosed });
      expect(t.auth.signOut).toHaveBeenCalledOnce();
      expect(t.changes).toEqual([`signed_out:${MESSAGES.sessionClosed}`]);
      expect(await t.controller.getState()).toEqual({ status: 'signed_out', notice: MESSAGES.sessionClosed });
    });

    it('doit perdre l’accès quand l’app s’est reconnectée (la session ne porte plus la connexion de l’extension)', async () => {
      // étant donné
      t.state.session = { kind: 'open', extensionAuthTime: null };

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state.status).toBe('signed_out');
    });

    it('doit perdre l’accès quand la session porte la connexion d’une autre extension (autre auth_time)', async () => {
      // étant donné
      t.state.session = { kind: 'open', extensionAuthTime: 999 };

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state.status).toBe('signed_out');
    });

    it('doit ne pas déconnecter sur une simple erreur réseau', async () => {
      // étant donné
      t.state.session = { kind: 'unknown' };

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state).toMatchObject({ status: 'signed_in' });
      expect(t.auth.signOut).not.toHaveBeenCalled();
    });

    it('doit signaler la perte quand le jeton a été révoqué par le serveur (membre désactivé)', async () => {
      // étant donné
      t.state.user = null; // Firebase n'a plus d'utilisateur : le jeton ne peut plus être rafraîchi

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state).toEqual({ status: 'signed_out', notice: MESSAGES.sessionClosed });
      expect(t.changes).toEqual([`signed_out:${MESSAGES.sessionClosed}`]);
    });

    it('doit ne rien signaler quand personne n’était connecté', async () => {
      // étant donné
      const fresh = setup();

      // quand
      const state = await fresh.controller.verify();

      // alors
      expect(state).toEqual({ status: 'signed_out', notice: null });
      expect(fresh.changes).toEqual([]);
      expect(fresh.sessions.read).not.toHaveBeenCalled();
    });

    it('doit retrouver la connexion au réveil du service worker (jeton restauré), sans nouvelle saisie', async () => {
      // quand
      const woken = createAuthController({ auth: t.auth, backend: t.backend, sessions: t.sessions });

      // alors
      expect(await woken.getState()).toMatchObject({ status: 'signed_in', user: { uid: 'u1' } });
      expect(await woken.verify()).toMatchObject({ status: 'signed_in' });
    });

    it('doit ne pas considérer connecté un compte sans cabinet restauré', async () => {
      // étant donné
      t.state.user = { ...courtier, cabinetId: null, role: null };

      // quand
      const state = await t.controller.verify();

      // alors
      expect(state.status).toBe('signed_out');
    });
  });

  it('doit libérer la connexion de l’extension côté serveur puis se déconnecter, même si le serveur est injoignable', async () => {
    // étant donné
    const t = setup();
    await t.controller.signIn('jean@cabinet.fr', 'secret');
    vi.mocked(t.backend.closeExtensionSession).mockRejectedValueOnce(new Error('réseau'));

    // quand
    const state = await t.controller.signOut();

    // alors
    expect(state).toEqual({ status: 'signed_out', notice: null });
    expect(t.backend.closeExtensionSession).toHaveBeenCalledOnce();
    expect(t.auth.signOut).toHaveBeenCalledOnce();
  });

  it('doit ne pas afficher de message de session perdue après une déconnexion volontaire', async () => {
    // étant donné
    const t = setup();
    await t.controller.signIn('jean@cabinet.fr', 'secret');

    // quand
    await t.controller.signOut();

    // alors
    expect(await t.controller.verify()).toEqual({ status: 'signed_out', notice: null });
  });
});

describe('toUserMessage', () => {
  it.each([
    [{ code: 'auth/invalid-credential' }, MESSAGES.badCredentials],
    [{ code: 'auth/user-not-found' }, MESSAGES.badCredentials],
    [{ code: 'auth/too-many-requests' }, MESSAGES.tooManyRequests],
    [{ code: 'auth/user-disabled' }, MESSAGES.disabled],
    [{ code: 'auth/network-request-failed' }, MESSAGES.network],
    [{ code: 'functions/failed-precondition', details: { reason: 'no_app_session' } }, MESSAGES.noAppSession],
    [{ code: 'functions/failed-precondition', details: { reason: 'device_mismatch' } }, MESSAGES.wrongDevice],
    [{ code: 'functions/resource-exhausted', message: 'Limite atteinte.' }, 'Limite atteinte.'],
    [{ code: 'functions/internal', message: 'INTERNAL' }, MESSAGES.generic],
    [{ code: 'functions/unavailable', message: 'x' }, MESSAGES.generic],
    [new Error('inattendu'), MESSAGES.generic],
    [undefined, MESSAGES.generic],
  ])('doit traduire l’erreur %j en message affichable', (error, expected) => {
    // quand
    const message = toUserMessage(error);

    // alors
    expect(message).toBe(expected);
  });

  it('doit demander de se reconnecter quand la session a expiré', () => {
    // alors
    expect(toUserMessage({ code: 'auth/user-token-expired' })).toBe(MESSAGES.sessionExpired);
    expect(toUserMessage({ code: 'functions/unauthenticated', message: 'x' })).toBe(MESSAGES.sessionExpired);
    expect(MESSAGES.sessionExpired).toMatch(/reconnectez-vous/);
  });

  it('doit signaler l’autorisation manquante quand Firestore refuse l’accès', () => {
    // alors
    expect(toUserMessage({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })).toBe(MESSAGES.permissionDenied);
  });
});

describe('toAiMessage', () => {
  it('doit dire l’IA indisponible pour toute autre panne de l’IA que la session ou l’autorisation', () => {
    // alors
    expect(toAiMessage({ code: 'functions/resource-exhausted', message: 'quota' })).toBe(MESSAGES.aiUnavailable);
    expect(toAiMessage({ code: 'functions/unavailable' })).toBe(MESSAGES.aiUnavailable);
    expect(toAiMessage({ code: 'functions/unauthenticated' })).toBe(MESSAGES.sessionExpired);
    expect(toAiMessage({ code: 'functions/permission-denied', message: 'Refusé' })).toBe(MESSAGES.permissionDenied);
  });
});
