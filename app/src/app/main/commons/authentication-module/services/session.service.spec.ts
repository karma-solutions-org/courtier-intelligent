import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { SessionService } from './session.service';

const MEMBER = 'ci_cabinets/c1/ci_members/u1';

describe('SessionService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let service: SessionService;

  beforeEach(() => {
    database = new FakeDatabaseProvider();
    backend = new FakeBackendProvider();
    TestBed.configureTestingModule({
      providers: [
        { provide: DatabaseProvider, useValue: database },
        { provide: BackendProvider, useValue: backend },
      ],
    });
    service = TestBed.inject(SessionService);
  });

  describe("identifiant d'appareil", () => {
    it('est créé une fois puis réutilisé', async () => {
      const first = await service.deviceId();

      expect(first).toMatch(/^[0-9a-f-]{36}$/);
      expect(await service.deviceId()).toBe(first);
    });

    it('est conservé dans le navigateur : une nouvelle instance (page rechargée) retrouve le même', async () => {
      const first = await service.deviceId();

      const reloaded = TestBed.runInInjectionContext(() => new SessionService());

      expect(await reloaded.deviceId()).toBe(first);
    });
  });

  it("ouvre la session de cet appareil avec une description lisible de l'appareil", async () => {
    const deviceId = await service.deviceId();

    await firstValueFrom(service.open());

    expect(backend.calls).toEqual([
      { name: 'sessions-ouvrir', data: { deviceId, appareil: expect.stringMatching(/^(Chrome|Edge|Firefox|Safari|Navigateur) · .+$/) } },
    ]);
  });

  it('ferme la session ; une erreur du serveur n’empêche pas la déconnexion', async () => {
    backend.givenError('sessions-fermer', { code: 'functions/unavailable' });

    await expect(firstValueFrom(service.close())).resolves.toBeUndefined();
    expect(backend.calls[0]).toEqual({ name: 'sessions-fermer', data: {} });
  });

  it('envoie un signal de vie sur la fiche du membre', async () => {
    await firstValueFrom(service.heartbeat('c1', 'u1'));

    expect(database.calls).toEqual([{ method: 'update', path: MEMBER, data: { 'session.lastSeen': 'SERVER_TIMESTAMP' } }]);
  });

  it('suit la session autorisée du membre (null sans session ou sans fiche)', async () => {
    database.givenDocument(MEMBER, { id: 'u1', session: { id: 'appareil', authTime: 42, appareil: 'Chrome · Windows' } });

    expect((await firstValueFrom(service.watchActiveSession('c1', 'u1')))?.authTime).toBe(42);
    expect(await firstValueFrom(service.watchActiveSession('c1', 'absent'))).toBeNull();
  });
});
