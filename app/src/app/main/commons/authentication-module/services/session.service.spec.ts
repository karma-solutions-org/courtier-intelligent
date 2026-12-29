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

  it("doit créer l'identifiant d'appareil une fois puis le réutiliser", async () => {
    // quand
    const first = await service.deviceId();

    // alors
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(await service.deviceId()).toBe(first);
  });

  it("doit retrouver le même identifiant d'appareil quand la page est rechargée (conservé dans le navigateur)", async () => {
    // étant donné
    const first = await service.deviceId();

    // quand
    const reloaded = TestBed.runInInjectionContext(() => new SessionService());

    // alors
    expect(await reloaded.deviceId()).toBe(first);
  });

  it("doit ouvrir la session de cet appareil avec une description lisible de l'appareil", async () => {
    // étant donné
    const deviceId = await service.deviceId();

    // quand
    await firstValueFrom(service.open());

    // alors
    expect(backend.calls).toEqual([
      { name: 'sessions-ouvrir', data: { deviceId, appareil: expect.stringMatching(/^(Chrome|Edge|Firefox|Safari|Navigateur) · .+$/) } },
    ]);
  });

  it('doit fermer la session sans empêcher la déconnexion quand le serveur renvoie une erreur', async () => {
    // étant donné
    backend.givenError('sessions-fermer', { code: 'functions/unavailable' });

    // alors
    await expect(firstValueFrom(service.close())).resolves.toBeUndefined();
    expect(backend.calls[0]).toEqual({ name: 'sessions-fermer', data: {} });
  });

  it('doit envoyer un signal de vie sur la fiche du membre', async () => {
    // quand
    await firstValueFrom(service.heartbeat('c1', 'u1'));

    // alors
    expect(database.calls).toEqual([{ method: 'update', path: MEMBER, data: { 'session.lastSeen': 'SERVER_TIMESTAMP' } }]);
  });

  it('doit suivre la session autorisée du membre (null sans session ou sans fiche)', async () => {
    // étant donné
    database.givenDocument(MEMBER, { id: 'u1', session: { id: 'appareil', authTime: 42, appareil: 'Chrome · Windows' } });

    // alors
    expect((await firstValueFrom(service.watchActiveSession('c1', 'u1')))?.authTime).toBe(42);
    expect(await firstValueFrom(service.watchActiveSession('c1', 'absent'))).toBeNull();
  });
});
