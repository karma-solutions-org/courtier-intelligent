import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ChromeExtensionProvider, OPEN_FAILED_MESSAGE } from './extension.provider';

type Callback = (response?: { type?: string; version?: string; signedIn?: boolean; uid?: string | null; message?: string }) => void;

/** Remplace `chrome.runtime` : l'extension répond (ou non) au message `PING` de l'app. */
function stubChrome(onMessage: (extensionId: string, message: unknown, callback: Callback, runtime: { lastError?: unknown }) => void) {
  const runtime: { lastError?: unknown; sendMessage: (id: string, message: unknown, callback: Callback) => void } = {
    sendMessage: (id, message, callback) => onMessage(id, message, callback, runtime),
  };
  vi.stubGlobal('chrome', { runtime });
}

describe('ChromeExtensionProvider', () => {
  const provider = new ChromeExtensionProvider();
  const originalId = environment.extensionId;

  beforeEach(() => {
    environment.extensionId = 'abcdefghijklmnopabcdefghijklmnop';
  });

  afterEach(() => {
    environment.extensionId = originalId;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("doit envoyer PING à l'extension et lire sa version dans la réponse PONG", async () => {
    // étant donné
    const sent: unknown[] = [];
    stubChrome((id, message, callback) => {
      sent.push([id, message]);
      callback({ type: 'PONG', version: '0.2.0' });
    });

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'installed', version: '0.2.0', signedIn: false, uid: null });
    expect(sent).toEqual([['abcdefghijklmnopabcdefghijklmnop', { type: 'PING' }]]);
  });

  it("doit lire dans le PONG si l'extension est connectée, et à quel compte", async () => {
    // étant donné
    stubChrome((_id, _message, callback) => callback({ type: 'PONG', version: '0.2.0', signedIn: true, uid: 'u1' }));

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'installed', version: '0.2.0', signedIn: true, uid: 'u1' });
  });

  describe('connect', () => {
    it("doit transmettre le jeton et l'appareil à l'extension (CONNECT) et lire la réussite", async () => {
      // étant donné
      const sent: unknown[] = [];
      stubChrome((id, message, callback) => {
        sent.push([id, message]);
        callback({ type: 'CONNECTED', uid: 'u1' });
      });

      // quand
      const result = await firstValueFrom(provider.connect('jeton', 'appareil-1'));

      // alors
      expect(result).toEqual({ ok: true });
      expect(sent).toEqual([['abcdefghijklmnopabcdefghijklmnop', { type: 'CONNECT', token: 'jeton', deviceId: 'appareil-1' }]]);
    });

    it("doit rapporter le message de refus quand l'extension refuse la connexion", async () => {
      // étant donné
      stubChrome((_id, _message, callback) => callback({ type: 'CONNECT_FAILED', message: 'Mauvais appareil.' }));

      // quand
      const result = await firstValueFrom(provider.connect('jeton', 'appareil-1'));

      // alors
      expect(result).toEqual({ ok: false, message: 'Mauvais appareil.' });
    });

    it("doit échouer proprement quand l'extension est injoignable", async () => {
      // étant donné
      stubChrome((_id, _message, callback, runtime) => {
        runtime.lastError = { message: 'Could not establish connection' };
        callback(undefined);
      });

      // quand
      const result = await firstValueFrom(provider.connect('jeton', 'appareil-1'));

      // alors
      expect(result).toMatchObject({ ok: false });
    });

    it("doit échouer après le délai quand l'extension ne répond jamais", async () => {
      // étant donné
      vi.useFakeTimers();
      stubChrome(() => undefined);

      // quand
      const result = firstValueFrom(provider.connect('jeton', 'appareil-1'));
      await vi.advanceTimersByTimeAsync(20_100);

      // alors
      expect(await result).toMatchObject({ ok: false });
    });
  });

  describe('openExtranets', () => {
    const extranets = [{ insurerId: 'oyat', url: 'https://www.oyat.fr/' }];

    it("doit demander à l'extension d'ouvrir les extranets du dossier et lire ceux ouverts", async () => {
      // étant donné
      const sent: unknown[] = [];
      stubChrome((_id, message, callback) => {
        sent.push(message);
        (callback as (response: unknown) => void)({ type: 'EXTRANETS_OPENED', opened: ['oyat'], refused: [] });
      });

      // quand
      const result = await firstValueFrom(provider.openExtranets('d1', extranets));

      // alors
      expect(result).toEqual({ ok: true, opened: ['oyat'], refused: [] });
      expect(sent).toEqual([{ type: 'OPEN_EXTRANETS', dossierId: 'd1', extranets }]);
    });

    it("doit rapporter le refus de l'extension quand elle n'est pas connectée", async () => {
      // étant donné
      stubChrome((_id, _message, callback) => callback({ type: 'OPEN_FAILED', message: "Connectez l'extension." }));

      // quand
      const result = await firstValueFrom(provider.openExtranets('d1', extranets));

      // alors
      expect(result).toEqual({ ok: false, message: "Connectez l'extension." });
    });

    it("doit expliquer l'échec quand l'extension est trop ancienne (réponse inconnue)", async () => {
      // étant donné
      stubChrome((_id, _message, callback) => callback(undefined));

      // quand
      const result = await firstValueFrom(provider.openExtranets('d1', extranets));

      // alors
      expect(result).toEqual({ ok: false, message: OPEN_FAILED_MESSAGE });
    });
  });

  it("doit conclure « absente » quand Chrome signale que l'extension est injoignable (lastError)", async () => {
    // étant donné
    stubChrome((_id, _message, callback, runtime) => {
      runtime.lastError = { message: 'Could not establish connection' };
      callback(undefined);
    });

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'absent' });
  });

  it("doit conclure « absente » quand la réponse n'est pas un PONG", async () => {
    // étant donné
    stubChrome((_id, _message, callback) => callback({ type: 'AUTRE' }));

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'absent' });
  });

  it("doit conclure « absente » quand l'envoi lève une erreur", async () => {
    // étant donné
    stubChrome(() => {
      throw new Error('Invalid extension id');
    });

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'absent' });
  });

  it("doit conclure « absente » quand l'extension ne répond jamais", async () => {
    // étant donné
    vi.useFakeTimers();
    stubChrome(() => undefined);

    // quand
    const result = firstValueFrom(provider.ping());
    await vi.advanceTimersByTimeAsync(2100);

    // alors
    expect(await result).toEqual({ status: 'absent' });
  });

  it("doit désactiver la détection quand aucun identifiant d'extension n'est configuré", async () => {
    // étant donné
    environment.extensionId = '';
    stubChrome(() => {
      throw new Error("ne doit pas être appelé");
    });

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'unconfigured' });
  });

  it('doit conclure « absente » sur un navigateur Chromium sans chrome.runtime (extension non installée)', async () => {
    // étant donné
    vi.stubGlobal('chrome', undefined);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36');

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'absent' });
  });

  it('doit conclure « non supporté » sur un navigateur sans extensions Chrome (Firefox, Safari)', async () => {
    // étant donné
    vi.stubGlobal('chrome', undefined);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/130.0');

    // quand
    const status = await firstValueFrom(provider.ping());

    // alors
    expect(status).toEqual({ status: 'unsupported' });
  });
});
