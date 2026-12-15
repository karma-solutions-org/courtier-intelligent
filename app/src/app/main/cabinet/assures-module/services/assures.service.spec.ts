import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { StorageProvider } from '../../../../core/providers/storage.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { FakeStorageProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-storage.provider';
import { AssureData } from '../models/assure-form.model';
import { AssuresService } from './assures.service';

const ASSURES = 'ci_cabinets/c1/ci_assures';
const DOSSIERS = 'ci_cabinets/c1/ci_dossiers';
const at = (millis: number) => ({ toMillis: () => millis });

describe('AssuresService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let storage: FakeStorageProvider;
  let service: AssuresService;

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
    service = TestBed.inject(AssuresService);
  });

  describe('lectures', () => {
    it('liste les clients du cabinet par nom, sans ceux de la corbeille', async () => {
      database.givenDocuments(ASSURES, [{ id: 'a1' }, { id: 'a2', deletedAt: at(1) }]);

      const assures = await firstValueFrom(service.watchAssures('c1'));

      expect(assures.map((a) => a.id)).toEqual(['a1']);
      expect(database.calls[0]).toEqual({ method: 'watchCollection', path: ASSURES, query: { orderBy: [{ field: 'lastName', direction: 'asc' }] } });
    });

    it.each([
      ['name', { field: 'lastName', direction: 'asc' }],
      ['recent', { field: 'createdAt', direction: 'desc' }],
    ] as const)('lit une tranche triée (%s) et signale qu’il en reste quand elle est pleine', async (sort, orderBy) => {
      database.givenDocuments(ASSURES, [{ id: 'a1' }, { id: 'a2', deletedAt: at(1) }]);

      const page = await firstValueFrom(service.watchAssuresPage('c1', 2, sort));

      expect(database.calls[0].query).toEqual({ orderBy: [orderBy], limit: 2 });
      expect(page).toEqual({ assures: [{ id: 'a1' }], hasMore: true });
    });

    it('une tranche incomplète signale la fin de la liste', async () => {
      database.givenDocuments(ASSURES, [{ id: 'a1' }]);

      expect((await firstValueFrom(service.watchAssuresPage('c1', 20, 'name'))).hasMore).toBe(false);
    });

    it('rend les clients trouvés dans l’ordre demandé, sans ceux de la corbeille', async () => {
      database.givenDocuments(ASSURES, [{ id: 'a1' }, { id: 'a2', deletedAt: at(1) }, { id: 'a3' }]);

      const assures = await firstValueFrom(service.watchAssuresByIds('c1', ['a3', 'a2', 'a1']));

      expect(assures.map((a) => a.id)).toEqual(['a3', 'a1']);
    });

    it('lit une fiche client', async () => {
      database.givenDocument(`${ASSURES}/a1`, { id: 'a1', lastName: 'Dupont' });

      expect((await firstValueFrom(service.watchAssure('c1', 'a1')))?.lastName).toBe('Dupont');
    });

    it("liste les dossiers du client, du plus récent au plus ancien, sans la corbeille", async () => {
      database.givenDocuments(DOSSIERS, [
        { id: 'd1', createdAt: at(1) },
        { id: 'd2', createdAt: at(3) },
        { id: 'd3', createdAt: at(2), deletedAt: at(4) },
        { id: 'd4' },
      ]);

      const dossiers = await firstValueFrom(service.watchDossiersOf('c1', 'a1'));

      expect(dossiers.map((d) => d.id)).toEqual(['d2', 'd1', 'd4']);
      expect(database.calls[0].query).toEqual({ filters: [{ field: 'assureId', operator: '==', value: 'a1' }] });
    });

    it('liste les dossiers de plusieurs clients par lots de 30, sans la corbeille', async () => {
      database.givenDocuments(DOSSIERS, [{ id: 'd1' }, { id: 'd2', deletedAt: at(1) }]);
      const ids = Array.from({ length: 31 }, (_, i) => `a${i}`);

      const dossiers = await firstValueFrom(service.watchDossiersOfAssures('c1', [...ids, 'a0']));

      // Le faux fournisseur ignore les filtres : chaque lot renvoie toute la collection.
      expect(dossiers.map((d) => d.id)).toEqual(['d1', 'd1']);
      expect(database.calls.map((call) => call.query)).toEqual([
        { filters: [{ field: 'assureId', operator: 'in', value: ids.slice(0, 30) }] },
        { filters: [{ field: 'assureId', operator: 'in', value: ['a30'] }] },
      ]);
    });

    it('sans client, ne lit aucun dossier', async () => {
      expect(await firstValueFrom(service.watchDossiersOfAssures('c1', []))).toEqual([]);
      expect(database.calls).toEqual([]);
    });

    it('liste les pièces du client, de la plus récente à la plus ancienne', async () => {
      database.givenDocuments(`${ASSURES}/a1/ci_documents`, [
        { id: 'p1', createdAt: at(1) },
        { id: 'p2', createdAt: at(2) },
        { id: 'p3' },
      ]);

      const documents = await firstValueFrom(service.watchDocuments('c1', 'a1'));

      expect(documents.map((d) => d.id)).toEqual(['p2', 'p1', 'p3']);
    });
  });

  describe('pièces', () => {
    it('dépose la pièce et lit son URL dans Storage', async () => {
      await firstValueFrom(service.uploadImport('imports/u1/cin.pdf', new Blob(['x'])));
      await firstValueFrom(service.downloadUrl('imports/u1/cin.pdf'));

      expect(storage.calls.map((c) => c.method)).toEqual(['upload', 'getUrl']);
    });

    it("fait lire, reconnaître puis ranger la pièce par les functions", async () => {
      const values = { lastName: 'Dupont' };
      await firstValueFrom(service.readPiece('cin', 'imports/u1/cin.pdf'));
      await firstValueFrom(service.recognizePiece('imports/u1/cin.pdf'));
      await firstValueFrom(
        service.attachPiece({ assureId: 'a1', type: 'cin', storagePath: 'imports/u1/cin.pdf', fileName: 'cin.pdf', values }),
      );

      expect(backend.calls).toEqual([
        { name: 'assures-lirePiece', data: { type: 'cin', storagePath: 'imports/u1/cin.pdf' } },
        { name: 'assures-reconnaitrePiece', data: { storagePath: 'imports/u1/cin.pdf' } },
        {
          name: 'assures-rattacherPiece',
          data: { assureId: 'a1', type: 'cin', storagePath: 'imports/u1/cin.pdf', fileName: 'cin.pdf', values },
        },
      ]);
    });
  });

  describe('recherche et doublons', () => {
    it('cherche dans tout le portefeuille et rend les identifiants trouvés', async () => {
      backend.givenResponse('recherche-clients', { ids: ['a2', 'a1'] });

      expect(await firstValueFrom(service.search('dupont'))).toEqual(['a2', 'a1']);
      expect(backend.calls[0].data).toEqual({ q: 'dupont', size: 50 });
    });

    it("vérifie les doublons sans envoyer les champs vides", async () => {
      backend.givenResponse('assures-verifierDoublon', { duplicates: [{ id: 'a1', reasons: ['email'], deleted: false }] });

      const duplicates = await firstValueFrom(service.verifyDuplicates({ lastName: 'Dupont', email: '  ', siret: '' }));

      expect(duplicates).toEqual([{ id: 'a1', reasons: ['email'], deleted: false }]);
      expect(backend.calls[0].data).toEqual({ lastName: 'Dupont' });
    });
  });

  describe('écritures', () => {
    const fiche = { type: 'particulier', firstName: 'Jean', lastName: 'Dupont' } as AssureData;

    it("crée le client et rend son identifiant", async () => {
      backend.givenResponse('assures-creer', { id: 'a9' });

      expect(await firstValueFrom(service.create(fiche))).toBe('a9');
      expect(backend.calls[0]).toEqual({ name: 'assures-creer', data: fiche });
    });

    it('modifie la fiche via la function de modification', async () => {
      backend.givenResponse('assures-modifier', { id: 'a1' });

      expect(await firstValueFrom(service.update('a1', fiche))).toBeUndefined();
      expect(backend.calls[0]).toEqual({ name: 'assures-modifier', data: { id: 'a1', fiche } });
    });

    it('met le client à la corbeille', async () => {
      await firstValueFrom(service.remove('a1'));

      expect(backend.calls[0]).toEqual({ name: 'corbeille-supprimer', data: { kind: 'assure', id: 'a1' } });
    });
  });
});
