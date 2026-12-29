import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { ExtensionConnectResult, ExtensionPing, ExtensionProvider } from '../../../../core/providers/extension.provider';
import { FakeSessionService } from '../../../../core/utils/unit-test-utils/mocks/fake-session.service';
import { SessionService } from '../../authentication-module/services/session.service';
import { AuthStore } from '../../authentication-module/store/auth.store';
import { ExtensionStore } from './extension.store';

describe('ExtensionStore', () => {
  let answer: ExtensionPing;
  let ping: ReturnType<typeof vi.fn>;
  let connect: ReturnType<typeof vi.fn>;
  let call: ReturnType<typeof vi.fn>;
  let connectAnswer: ExtensionConnectResult;
  const user = signal<{ uid: string; cabinetId: string | null; authTime: number | null } | null>(null);
  const sessionStatus = signal<'none' | 'opening' | 'open'>('none');

  const create = () => {
    TestBed.configureTestingModule({ providers: [
        { provide: ExtensionProvider, useValue: { ping, connect } },
        { provide: BackendProvider, useValue: { call } },
        { provide: SessionService, useClass: FakeSessionService },
        { provide: AuthStore, useValue: { user, sessionStatus } },
      ], });
    const store = TestBed.inject(ExtensionStore);
    TestBed.tick();
    return store;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    answer = { status: 'installed', version: '0.1.0', signedIn: false, uid: null };
    ping = vi.fn(() => of(answer));
    connectAnswer = { ok: true };
    connect = vi.fn((): Observable<ExtensionConnectResult> => of(connectAnswer));
    call = vi.fn(() => of({ token: 'jeton-serveur' }));
    user.set(null);
    sessionStatus.set('none');
  });

  afterEach(() => vi.useRealTimers());

  it("doit transmettre l'identifiant de cet appareil à l'extension", async () => {
    // quand
    create();
    await vi.advanceTimersByTimeAsync(0);

    // alors
    expect(ping).toHaveBeenCalledWith('appareil-de-test');
  });

  it("doit détecter l'extension dès le démarrage", async () => {
    // quand
    const store = create();
    await vi.advanceTimersByTimeAsync(0);

    // alors
    expect(store.isInstalled()).toBe(true);
    expect(store.version()).toBe('0.1.0');
    expect(store.status()).toBe('installed');
  });

  it("doit n'avoir aucun statut tant que la première vérification n'a pas répondu", () => {
    // étant donné
    ping = vi.fn(() => NEVER);

    // quand
    const store = create();

    // alors
    expect(store.status()).toBeNull();
    expect(store.isInstalled()).toBe(false);
  });

  it('doit signaler une extension absente', async () => {
    // étant donné
    answer = { status: 'absent' };

    // quand
    const store = create();
    await vi.advanceTimersByTimeAsync(0);

    // alors
    expect(store.status()).toBe('absent');
    expect(store.isInstalled()).toBe(false);
    expect(store.version()).toBeNull();
  });

  it("doit détecter une extension installée en cours de route quand il revérifie, toutes les 30 secondes", async () => {
    // étant donné
    answer = { status: 'absent' };
    const store = create();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.isInstalled()).toBe(false);

    // quand
    answer = { status: 'installed', version: '0.1.0', signedIn: false, uid: null };
    await vi.advanceTimersByTimeAsync(30_000);

    // alors
    expect(store.isInstalled()).toBe(true);
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it("doit revérifier quand le courtier revient sur l'onglet", async () => {
    // étant donné
    const store = create();
    await vi.advanceTimersByTimeAsync(0);
    ping.mockClear();

    // quand
    answer = { status: 'absent' };
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);

    // alors
    expect(ping).toHaveBeenCalledOnce();
    expect(store.status()).toBe('absent');
  });

  describe('étant donné un membre de cabinet connecté', () => {
    beforeEach(() => {
      user.set({ uid: 'u1', cabinetId: 'cabinet-1', authTime: 1000 });
      sessionStatus.set('open');
    });

    it("doit connecter l'extension avec un jeton émis par le serveur pour cet appareil", async () => {
      // quand
      const store = create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(call).toHaveBeenCalledWith('sessions-emettreJetonExtension', { deviceId: 'appareil-de-test' });
      expect(connect).toHaveBeenCalledWith('jeton-serveur', 'appareil-de-test');
      expect(store.connectError()).toBeNull();
    });

    it('doit ne demander aucun jeton quand l’extension est déjà connectée au même compte', async () => {
      // étant donné
      answer = { status: 'installed', version: '0.1.0', signedIn: true, uid: 'u1' };

      // quand
      create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(call).not.toHaveBeenCalled();
    });

    it('doit reconnecter une extension connectée à un autre compte', async () => {
      // étant donné
      answer = { status: 'installed', version: '0.1.0', signedIn: true, uid: 'autre' };

      // quand
      create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(connect).toHaveBeenCalledOnce();
    });

    it("doit n'essayer qu'une fois par connexion de l'app (une déconnexion volontaire de l'extension est respectée)", async () => {
      // quand
      create();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(60_000);

      // alors
      expect(call).toHaveBeenCalledOnce();
    });

    it("doit garder la raison d'un refus sans réessayer en boucle", async () => {
      // étant donné
      connectAnswer = { ok: false, message: 'Mauvais appareil.' };

      // quand
      const store = create();
      await vi.advanceTimersByTimeAsync(30_000);

      // alors
      expect(store.connectError()).toBe('Mauvais appareil.');
      expect(call).toHaveBeenCalledOnce();
    });

    it("doit transformer une erreur du serveur en message, sans casser la détection", async () => {
      // étant donné
      call = vi.fn(() => throwError(() => ({ code: 'functions/permission-denied', message: 'Session expirée.' })));

      // quand
      const store = create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(store.connectError()).toBeTruthy();
      expect(store.isInstalled()).toBe(true);
    });

    it("doit n'émettre aucun jeton quand la session n'est pas encore ouverte sur cet appareil", async () => {
      // étant donné
      sessionStatus.set('opening');

      // quand
      create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(call).not.toHaveBeenCalled();
    });

    it("doit n'émettre aucun jeton quand l'extension n'est pas installée", async () => {
      // étant donné
      answer = { status: 'absent' };

      // quand
      create();
      await vi.advanceTimersByTimeAsync(0);

      // alors
      expect(call).not.toHaveBeenCalled();
    });
  });
});
