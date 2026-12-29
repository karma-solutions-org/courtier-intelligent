import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BackendProvider } from '../../../../core/providers/backend.provider';
import { DatabaseProvider } from '../../../../core/providers/database.provider';
import { StorageProvider } from '../../../../core/providers/storage.provider';
import { FakeBackendProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-backend.provider';
import { FakeDatabaseProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-database.provider';
import { FakeStorageProvider } from '../../../../core/utils/unit-test-utils/mocks/fake-storage.provider';
import { DocumentsService } from './documents.service';

const DOCUMENTS = 'ci_cabinets/c1/ci_dossiers/d1/ci_documents';

describe('DocumentsService', () => {
  let database: FakeDatabaseProvider;
  let backend: FakeBackendProvider;
  let storage: FakeStorageProvider;
  let service: DocumentsService;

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
    service = TestBed.inject(DocumentsService);
  });

  it('doit lire les documents dans la sous-collection du dossier', async () => {
    // étant donné
    database.givenDocuments(DOCUMENTS, [{ id: 'doc1', type: 'permis' }]);

    // quand
    const documents = await firstValueFrom(service.watchDocuments('c1', 'd1'));

    // alors
    expect(documents.map((d) => d.id)).toEqual(['doc1']);
    expect(database.calls).toEqual([{ method: 'watchCollection', path: DOCUMENTS, query: undefined }]);
  });

  it('doit envoyer le fichier dans Storage et rendre son URL, puis lire une URL de téléchargement', async () => {
    // étant donné
    const file = new Blob(['x']);

    // alors
    expect(await firstValueFrom(service.upload('a/b.pdf', file))).toBe('https://storage.test/a/b.pdf');
    expect(await firstValueFrom(service.downloadUrl('a/b.pdf'))).toBe('https://storage.test/a/b.pdf');
    expect(storage.calls.map((c) => [c.method, c.path])).toEqual([
      ['upload', 'a/b.pdf'],
      ['getUrl', 'a/b.pdf'],
    ]);
  });

  it("doit enregistrer le document envoyé via la function d'enregistrement", async () => {
    // étant donné
    backend.givenResponse('documents-enregistrer', { documentId: 'doc1' });

    // alors
    expect(await firstValueFrom(service.register('d1', 'permis', 'a/b.pdf', 'b.pdf'))).toEqual({ documentId: 'doc1' });
    expect(backend.calls[0]).toEqual({
      name: 'documents-enregistrer',
      data: { dossierId: 'd1', type: 'permis', storagePath: 'a/b.pdf', fileName: 'b.pdf' },
    });
  });

  it("doit demander la reconnaissance du type à l'IA seulement quand on la réclame", async () => {
    // quand
    await firstValueFrom(service.analyze('d1', 'doc1'));
    await firstValueFrom(service.analyze('d1', 'doc2', true));

    // alors
    expect(backend.calls.map((c) => c.data)).toEqual([
      { dossierId: 'd1', documentId: 'doc1' },
      { dossierId: 'd1', documentId: 'doc2', detectType: true },
    ]);
  });

  it('doit reprendre les pièces du client dans le dossier', async () => {
    // étant donné
    backend.givenResponse('documents-reprendrePiecesClient', { documents: [{ documentId: 'doc1', type: 'permis' }] });

    // quand
    const result = await firstValueFrom(service.takeClientPieces('d1'));

    // alors
    expect(result.documents).toHaveLength(1);
    expect(backend.calls[0]).toEqual({ name: 'documents-reprendrePiecesClient', data: { dossierId: 'd1' } });
  });
});
