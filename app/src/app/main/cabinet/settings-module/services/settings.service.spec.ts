import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { StorageProvider } from '../../../../core/providers/storage.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { FakeStorageProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-storage.provider';
import { SettingsService } from './settings.service';

const CABINET = 'ci_cabinets/c1';

describe('SettingsService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let storage: FakeStorageProvider;
  let service: SettingsService;

  beforeEach(() => {
    database = new FakeDatabaseProvider();
    backend = new FakeBackendProvider();
    storage = new FakeStorageProvider();
    TestBed.configureTestingModule({
      providers: [
        { provide: DatabaseProvider, useValue: database },
        { provide: BackendProvider, useValue: backend },
        { provide: StorageProvider, useValue: storage },
      ],
    });
    service = TestBed.inject(SettingsService);
  });

  describe('cabinet', () => {
    it('doit lire la fiche du cabinet, puis la mettre à jour', async () => {
      // étant donné
      database.givenDocument(CABINET, { id: 'c1', name: 'Cabinet Test' });
      const info = { name: 'Nouveau nom', orias: null, address: null, phone: null, email: null };

      // quand
      const name = (await firstValueFrom(service.watchCabinet('c1')))?.name;
      await firstValueFrom(service.updateCabinet('c1', info));

      // alors
      expect(name).toBe('Cabinet Test');
      expect(database.calls[1]).toEqual({ method: 'update', path: CABINET, data: info });
    });

    it("doit envoyer le logo à son emplacement puis enregistrer son adresse dans le cabinet", async () => {
      // quand
      await firstValueFrom(service.uploadLogo('c1', new File(['x'], 'logo.png')));

      // alors
      expect(storage.calls[0].path).toBe('cabinets/c1/logo/logo');
      expect(database.calls).toEqual([
        { method: 'update', path: CABINET, data: { logoPath: 'https://storage.test/cabinets/c1/logo/logo' } },
      ]);
    });

    it('doit enregistrer les assureurs et produits choisis', async () => {
      // étant donné
      const choices = { insurersByProduct: { auto: ['alpha'] }, enabledProducts: ['auto'], autoSubmitInsurers: [] };

      // quand
      await firstValueFrom(service.saveCatalogChoices('c1', choices));

      // alors
      expect(database.calls[0]).toEqual({ method: 'update', path: CABINET, data: choices });
    });
  });

  describe('équipe', () => {
    it('doit lire les membres par date d’arrivée et les invitations en attente', async () => {
      // quand
      await firstValueFrom(service.watchMembers('c1'));
      await firstValueFrom(service.watchPendingInvitations('c1'));

      // alors
      expect(database.calls).toEqual([
        { method: 'watchCollection', path: `${CABINET}/ci_members`, query: { orderBy: [{ field: 'createdAt', direction: 'asc' }] } },
        {
          method: 'watchCollection',
          path: `${CABINET}/ci_invitations`,
          query: { filters: [{ field: 'status', operator: '==', value: 'pending' }] },
        },
      ]);
    });

    it("doit inviter avec l'adresse de l'application, changer rôle et statut, annuler une invitation et réinitialiser un appareil", async () => {
      // quand
      await firstValueFrom(service.invite('new@test.fr', 'courtier'));
      await firstValueFrom(service.setRole('u2', 'admin'));
      await firstValueFrom(service.setStatus('u2', 'disabled'));
      await firstValueFrom(service.cancelInvitation('i1'));
      await firstValueFrom(service.resetDevice('u2'));

      // alors
      expect(backend.calls).toEqual([
        { name: 'equipe-inviter', data: { email: 'new@test.fr', role: 'courtier', appUrl: location.origin } },
        { name: 'equipe-changerRole', data: { uid: 'u2', role: 'admin' } },
        { name: 'equipe-activerMembre', data: { uid: 'u2', status: 'disabled' } },
        { name: 'equipe-annulerInvitation', data: { invitationId: 'i1' } },
        { name: 'equipe-reinitialiserAppareil', data: { uid: 'u2' } },
      ]);
    });
  });

  it('doit lire le journal, du plus récent au plus ancien, et signaler qu’il en reste', async () => {
    // étant donné
    database.givenDocuments(`${CABINET}/ci_auditLog`, [{ id: 'e1' }, { id: 'e2' }]);

    // quand
    const log = await firstValueFrom(service.watchAuditLog('c1', 2));

    // alors
    expect(database.calls[0].query).toEqual({ orderBy: [{ field: 'at', direction: 'desc' }], limit: 2 });
    expect(log.hasMore).toBe(true);
    expect(log.entries).toHaveLength(2);
  });

  it('doit trier produits et assureurs par nom, selon l’ordre français', async () => {
    // étant donné
    database.givenDocuments('ci_products', [{ id: 'p1', name: 'Santé' }, { id: 'p2', name: 'Auto' }, { id: 'p3', name: 'Écoles' }]);
    database.givenDocuments('ci_insurers', [{ id: 'i1', name: 'Zéphir' }, { id: 'i2', name: 'Alpha' }]);

    // quand
    const products = await firstValueFrom(service.watchProducts());
    const insurers = await firstValueFrom(service.watchInsurers());

    // alors
    expect(products.map((p) => p.name)).toEqual(['Auto', 'Écoles', 'Santé']);
    expect(insurers.map((i) => i.name)).toEqual(['Alpha', 'Zéphir']);
  });

  it('doit demander au serveur le bilan de fiabilité des extranets', async () => {
    // quand
    await firstValueFrom(service.extranetReliability(30));

    // alors
    expect(backend.calls[0]).toEqual({ name: 'fiabilite-extranets', data: { days: 30 } });
  });
});
