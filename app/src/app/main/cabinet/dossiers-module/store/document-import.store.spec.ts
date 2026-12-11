import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DossierDocument, OcrField } from '@shared';
import { of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { DOCUMENT_IMPORT_STRUCTURE } from '../components/document-import/document-import.structure';
import { DocumentsService } from '../services/documents.service';
import { DocumentImportStore } from './document-import.store';
import { DossierStore } from './dossier.store';

const pdf = (name: string, size = 10) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });
const fileList = (...files: File[]) => {
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  return transfer.files;
};
const field = (canonicalPath: string, value: string, confidence: number) => ({ canonicalPath, value, confidence }) as OcrField;
const doc = (id: string, millis: number) =>
  ({ id, storagePath: `p/${id}`, createdAt: { toMillis: () => millis } }) as unknown as DossierDocument;

describe('DocumentImportStore', () => {
  let service: {
    watchDocuments: ReturnType<typeof vi.fn>;
    upload: ReturnType<typeof vi.fn>;
    register: ReturnType<typeof vi.fn>;
    analyze: ReturnType<typeof vi.fn>;
    downloadUrl: ReturnType<typeof vi.fn>;
  };
  let dossierStore: { selectedId: ReturnType<typeof signal<string | null>>; edit: ReturnType<typeof vi.fn>; saveNow: ReturnType<typeof vi.fn> };
  let documents: Subject<DossierDocument[]>;
  let store: InstanceType<typeof DocumentImportStore>;

  beforeEach(() => {
    documents = new Subject();
    let n = 0;
    service = {
      watchDocuments: vi.fn(() => documents),
      upload: vi.fn(() => of('ok')),
      register: vi.fn(() => of({ documentId: `doc-${++n}` })),
      analyze: vi.fn(() => of({ status: 'analyzed', ocrFields: [], remaining: 10 })),
      downloadUrl: vi.fn(() => of('https://storage.example/f.pdf')),
    };
    dossierStore = { selectedId: signal<string | null>('d1'), edit: vi.fn(), saveNow: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        DocumentImportStore,
        { provide: DocumentsService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId: signal('c1') } },
        { provide: DossierStore, useValue: dossierStore },
      ],
    });
    store = TestBed.inject(DocumentImportStore);
    TestBed.tick();
  });

  describe('choix des fichiers', () => {
    it('ajoute les fichiers avec le type du menu au moment du choix', () => {
      store.pickFiles(fileList(pdf('a.pdf')));
      store.setType('permis');
      store.pickFiles(fileList(pdf('b.pdf')));

      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([
        ['a.pdf', 'auto'],
        ['b.pdf', 'permis'],
      ]);
      expect(store.error()).toBeNull();
    });

    it('écarte les fichiers refusés (format, plus de 10 Mo) avec un message, garde les autres', () => {
      const word = new File(['x'], 'cv.docx', { type: 'application/msword' });
      store.pickFiles(fileList(word, pdf('gros.pdf', 10 * 1024 * 1024 + 1), pdf('ok.pdf')));

      expect(store.files().map((f) => f.file.name)).toEqual(['ok.pdf']);
      expect(store.error()).toBe(DOCUMENT_IMPORT_STRUCTURE.badFile);
    });

    it('change le type d’un fichier, le retire de la liste', () => {
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));
      const [a, b] = store.files();
      store.setFileType(a.id, 'carte_grise');
      store.removeFile(b.id);

      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([['a.pdf', 'carte_grise']]);
    });

    it('anyAnalyzable : vrai si au moins un fichier sera lu par l’IA', () => {
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf')));
      expect(store.anyAnalyzable()).toBe(false);
      store.setType('auto');
      store.pickFiles(fileList(pdf('b.pdf')));
      expect(store.anyAnalyzable()).toBe(true);
    });
  });

  describe('envoi', () => {
    it("envoie dans le dossier Storage du dossier, enregistre, lit par l'IA (type à reconnaître) et propose les valeurs", () => {
      service.analyze.mockReturnValue(
        of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95), field('vehicle.model', '208', 0.5)], remaining: 9 }),
      );
      store.pickFiles(fileList(pdf('Carte grise.pdf')));
      store.importFiles();

      const [path, file] = service.upload.mock.calls[0];
      expect(path).toMatch(/^cabinets\/c1\/dossiers\/d1\/documents\/autre-\d+-Carte-grise\.pdf$/);
      expect(file.name).toBe('Carte grise.pdf');
      expect(service.register).toHaveBeenCalledWith('d1', 'autre', path, 'Carte grise.pdf');
      expect(service.analyze).toHaveBeenCalledWith('d1', 'doc-1', true);

      expect(store.files()).toEqual([]);
      expect(store.busy()).toBeNull();
      expect(store.proposal()?.documentId).toBe('doc-1');
      // Lecture incertaine : décochée, à confirmer.
      expect(store.selection()).toEqual({ 'vehicle.brand': true, 'vehicle.model': false });
      expect(store.selectedCount()).toBe(1);
    });

    it("un type qui ne se lit pas (« autre ») est seulement enregistré, sans appel à l'IA", () => {
      store.setType('autre');
      store.pickFiles(fileList(pdf('facture.pdf')));
      store.importFiles();

      expect(service.register).toHaveBeenCalledWith('d1', 'autre', expect.any(String), 'facture.pdf');
      expect(service.analyze).not.toHaveBeenCalled();
      expect(store.proposal()).toBeNull();
    });

    it('plusieurs fichiers : une seule proposition, la lecture la plus sûre de chaque champ', () => {
      service.analyze
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('driver.lastName', 'MARTN', 0.6)], remaining: 9 }))
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('driver.lastName', 'MARTIN', 0.97)], remaining: 8 }));
      store.setType('permis');
      store.pickFiles(fileList(pdf('recto.pdf'), pdf('verso.pdf')));
      store.importFiles();

      expect(service.analyze).toHaveBeenNthCalledWith(1, 'd1', 'doc-1', false);
      expect(store.proposal()).toEqual({ documentId: 'doc-2', fields: [field('driver.lastName', 'MARTIN', 0.97)] });
    });

    it("un fichier en échec n'arrête pas les suivants ; il reste dans la liste et est signalé", () => {
      service.upload.mockReturnValueOnce(throwError(() => new Error('réseau'))).mockReturnValue(of('ok'));
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));
      store.importFiles();

      expect(service.register).toHaveBeenCalledTimes(1);
      expect(store.files().map((f) => f.file.name)).toEqual(['a.pdf']);
      expect(store.error()).toBe(`${DOCUMENT_IMPORT_STRUCTURE.someFailed} a.pdf`);
    });

    it("lecture en échec côté IA : document enregistré, signalé, aucune proposition", () => {
      service.analyze.mockReturnValue(of({ status: 'failed', ocrFields: [], remaining: 9 }));
      store.pickFiles(fileList(pdf('flou.jpg')));
      store.importFiles();

      expect(store.files()).toEqual([]);
      expect(store.error()).toContain('flou.jpg');
      expect(store.proposal()).toBeNull();
    });

    it('affiche la progression « n / total » pendant un envoi de plusieurs fichiers', () => {
      const uploads = [new Subject<string>(), new Subject<string>()];
      service.upload.mockReturnValueOnce(uploads[0]).mockReturnValueOnce(uploads[1]);
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));
      store.importFiles();

      expect(store.busy()).toBe('upload');
      expect(store.progress()).toEqual({ done: 0, total: 2 });
      uploads[0].next('ok');
      uploads[0].complete();
      expect(store.progress()).toEqual({ done: 1, total: 2 });
      uploads[1].next('ok');
      uploads[1].complete();
      expect(store.progress()).toBeNull();
      expect(store.busy()).toBeNull();
    });

    it('sans dossier ouvert ou sans fichier : rien ne part', () => {
      store.importFiles();
      dossierStore.selectedId.set(null);
      store.pickFiles(fileList(pdf('a.pdf')));
      store.importFiles();

      expect(service.upload).not.toHaveBeenCalled();
    });
  });

  describe('proposition', () => {
    beforeEach(() => {
      store.review({ id: 'doc-9', ocrFields: [field('vehicle.brand', 'Renault', 0.9), field('vehicle.model', 'Clio', 0.3)] } as unknown as DossierDocument);
    });

    it("n'écrit que les valeurs cochées, par la sauvegarde habituelle du dossier", () => {
      store.toggle('vehicle.model', true);
      store.toggle('vehicle.brand', false);
      store.apply();

      expect(dossierStore.edit).toHaveBeenCalledTimes(1);
      expect(dossierStore.edit).toHaveBeenCalledWith('vehicle.model', 'Clio');
      expect(dossierStore.saveNow).toHaveBeenCalledWith({ event: true });
      expect(store.proposal()).toBeNull();
      expect(store.message()).toBe(DOCUMENT_IMPORT_STRUCTURE.applied);
    });

    it('fermer la proposition ne touche pas au dossier', () => {
      store.dismissProposal();
      expect(store.proposal()).toBeNull();
      expect(dossierStore.edit).not.toHaveBeenCalled();
    });
  });

  describe('relecture d’un document', () => {
    it('propose les nouvelles valeurs lues', () => {
      service.analyze.mockReturnValue(of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Kia', 0.99)], remaining: 3 }));
      store.analyze('doc-5');

      expect(service.analyze).toHaveBeenCalledWith('d1', 'doc-5');
      expect(store.proposal()).toEqual({ documentId: 'doc-5', fields: [field('vehicle.brand', 'Kia', 0.99)] });
      expect(store.busy()).toBeNull();
    });

    it('échec de lecture ou erreur du serveur : message, pas de proposition', () => {
      service.analyze.mockReturnValueOnce(of({ status: 'failed', ocrFields: [], remaining: 3 }));
      store.analyze('doc-5');
      expect(store.error()).toBe(DOCUMENT_IMPORT_STRUCTURE.failed);

      service.analyze.mockReturnValueOnce(throwError(() => new Error('boom')));
      store.analyze('doc-5');
      expect(store.error()).toBeTruthy();
      expect(store.proposal()).toBeNull();
      expect(store.busy()).toBeNull();
    });
  });

  it('liste les documents du dossier, du plus récent au plus ancien', () => {
    expect(service.watchDocuments).toHaveBeenCalledWith('c1', 'd1');
    documents.next([doc('ancien', 1), doc('recent', 3), doc('milieu', 2)]);
    expect(store.documents().map((d) => d.id)).toEqual(['recent', 'milieu', 'ancien']);
  });

  describe('téléchargement', () => {
    it("ouvre l'onglet au clic, puis le dirige vers le lien (sans lien vers l'application)", () => {
      const target = { opener: {}, location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window);
      store.download(doc('d', 1));

      expect(open).toHaveBeenCalledWith('', '_blank');
      expect(target.opener).toBeNull();
      expect(service.downloadUrl).toHaveBeenCalledWith('p/d');
      expect(target.location.href).toBe('https://storage.example/f.pdf');
      open.mockRestore();
    });

    it("lien impossible à obtenir : l'onglet est refermé et l'erreur affichée", () => {
      const target = { opener: {}, location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window);
      service.downloadUrl.mockReturnValue(throwError(() => new Error('refusé')));
      store.download(doc('d', 1));

      expect(target.close).toHaveBeenCalled();
      expect(store.error()).toBeTruthy();
      open.mockRestore();
    });
  });
});
