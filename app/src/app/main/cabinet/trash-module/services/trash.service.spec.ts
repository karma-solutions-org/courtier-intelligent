import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { TrashService } from './trash.service';

const ASSURES = 'ci_cabinets/c1/ci_assures';
const DOSSIERS = 'ci_cabinets/c1/ci_dossiers';
const DELETED = { deletedAt: { toMillis: () => 1 } };
const BY_DELETION = { orderBy: [{ field: 'deletedAt', direction: 'desc' }], limit: 2 };

describe('TrashService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let service: TrashService;

  beforeEach(() => {
    database = new FakeDatabaseProvider();
    backend = new FakeBackendProvider();
    TestBed.configureTestingModule({
      providers: [
        { provide: DatabaseProvider, useValue: database },
        { provide: BackendProvider, useValue: backend },
      ],
    });
    service = TestBed.inject(TrashService);
  });

  describe('lectures', () => {
    it('lit les clients supprimés, du plus récent au plus ancien, et signale qu’il en reste', async () => {
      database.givenDocuments(ASSURES, [{ id: 'a1', ...DELETED }, { id: 'a2' }]);

      const page = await firstValueFrom(service.watchDeletedAssures('c1', 2));

      expect(database.calls[0]).toEqual({ method: 'watchCollection', path: ASSURES, query: BY_DELETION });
      expect(page.items.map((a) => a.id)).toEqual(['a1']);
      expect(page.hasMore).toBe(true);
    });

    it('lit les dossiers supprimés ; une tranche incomplète signale la fin', async () => {
      database.givenDocuments(DOSSIERS, [{ id: 'd1', ...DELETED }]);

      const page = await firstValueFrom(service.watchDeletedDossiers('c1', 2));

      expect(database.calls[0]).toEqual({ method: 'watchCollection', path: DOSSIERS, query: BY_DELETION });
      expect(page).toEqual({ items: [{ id: 'd1', ...DELETED }], hasMore: false });
    });

    it('rend les dossiers trouvés encore dans la corbeille, dans l’ordre demandé', async () => {
      database.givenDocuments(DOSSIERS, [{ id: 'd1', ...DELETED }, { id: 'd2' }, { id: 'd3', ...DELETED }]);

      const dossiers = await firstValueFrom(service.watchDeletedDossiersByIds('c1', ['d3', 'd2', 'd1']));

      expect(dossiers.map((d) => d.id)).toEqual(['d3', 'd1']);
    });

    it('rend les clients des dossiers, actifs ou supprimés', async () => {
      database.givenDocuments(ASSURES, [{ id: 'a1' }, { id: 'a2', ...DELETED }]);

      const assures = await firstValueFrom(service.watchAssuresByIds('c1', ['a1', 'a2']));

      expect(assures.map((a) => a.id)).toEqual(['a1', 'a2']);
    });
  });

  it('cherche dans la corbeille sans envoyer les paramètres vides', async () => {
    backend.givenResponse('recherche-corbeille', { items: [{ kind: 'client', id: 'a1' }] });

    const items = await firstValueFrom(service.search({ q: '', kind: 'client', from: undefined, size: 20 }));

    expect(items).toEqual([{ kind: 'client', id: 'a1' }]);
    expect(backend.calls[0]).toEqual({ name: 'recherche-corbeille', data: { kind: 'client', size: 20 } });
  });

  it('restaure et supprime définitivement via les functions de la corbeille', async () => {
    await firstValueFrom(service.restore('assure', 'a1'));
    await firstValueFrom(service.deleteForever('dossier', 'd1'));

    expect(backend.calls).toEqual([
      { name: 'corbeille-restaurer', data: { kind: 'assure', id: 'a1' } },
      { name: 'corbeille-supprimerDefinitivement', data: { kind: 'dossier', id: 'd1' } },
    ]);
  });
});
