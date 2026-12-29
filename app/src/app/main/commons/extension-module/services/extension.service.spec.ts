import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { ExtensionProvider } from '../../../../core/providers/extension.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { SessionService } from '../../authentication-module/services/session.service';
import { ExtensionService } from './extension.service';

describe('ExtensionService', () => {
  let backend: FakeBackendProvider;
  let extension: { ping: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; openExtranets: ReturnType<typeof vi.fn> };
  let deviceId: ReturnType<typeof vi.fn>;
  let service: ExtensionService;

  beforeEach(() => {
    backend = new FakeBackendProvider().givenResponse('sessions-emettreJetonExtension', { token: 'jeton' });
    extension = {
      ping: vi.fn(() => of({ installed: true, version: '1.2.0' })),
      connect: vi.fn(() => of({ ok: true })),
      openExtranets: vi.fn(() => of({ ok: true })),
    };
    deviceId = vi.fn(() => Promise.resolve('appareil-1'));
    TestBed.configureTestingModule({
      providers: [
        { provide: BackendProvider, useValue: backend },
        { provide: ExtensionProvider, useValue: extension },
        { provide: SessionService, useValue: { deviceId } },
      ],
    });
    service = TestBed.inject(ExtensionService);
  });

  describe('ping', () => {
    it("doit présenter l'identifiant de cet appareil à l'extension", async () => {
      // alors
      expect(await firstValueFrom(service.ping())).toEqual({ installed: true, version: '1.2.0' });
      expect(extension.ping).toHaveBeenCalledExactlyOnceWith('appareil-1');
    });

    it("doit interroger quand même l'extension quand l'identifiant d'appareil est illisible", async () => {
      // étant donné
      deviceId.mockReturnValueOnce(Promise.reject(new Error('IndexedDB indisponible')));

      // quand
      await firstValueFrom(service.ping());

      // alors
      expect(extension.ping).toHaveBeenCalledExactlyOnceWith(undefined);
    });
  });

  describe('connect', () => {
    it("doit demander un jeton au serveur pour cet appareil et le transmettre à l'extension", async () => {
      // alors
      expect(await firstValueFrom(service.connect())).toEqual({ ok: true });
      expect(backend.calls).toEqual([{ name: 'sessions-emettreJetonExtension', data: { deviceId: 'appareil-1' } }]);
      expect(extension.connect).toHaveBeenCalledExactlyOnceWith('jeton', 'appareil-1');
    });

    it('doit rendre un refus du serveur comme un résultat, jamais comme une erreur', async () => {
      // étant donné
      backend.givenError('sessions-emettreJetonExtension', { code: 'functions/permission-denied', message: 'Session fermée.' });

      // alors
      expect(await firstValueFrom(service.connect())).toEqual({ ok: false, message: 'Session fermée.' });
      expect(extension.connect).not.toHaveBeenCalled();
    });
  });

  it("doit demander à l'extension d'ouvrir les extranets du dossier", async () => {
    // étant donné
    const extranets = [{ insurerId: 'alpha', url: 'https://alpha.test' }] as never;

    // quand
    await firstValueFrom(service.openExtranets('d1', extranets));

    // alors
    expect(extension.openExtranets).toHaveBeenCalledExactlyOnceWith('d1', extranets);
  });
});
