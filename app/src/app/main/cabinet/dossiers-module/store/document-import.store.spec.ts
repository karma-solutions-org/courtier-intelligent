import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanonicalData, DossierDocument, OcrField, QuestionnaireSection } from '@shared';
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
  let dossierStore: {
    selectedId: ReturnType<typeof signal<string | null>>;
    answers: ReturnType<typeof signal<CanonicalData>>;
    frozenSchema: ReturnType<typeof signal<QuestionnaireSection[]>>;
    toConfirm: ReturnType<typeof signal<OcrField[]>>;
    clearReadToConfirm: ReturnType<typeof vi.fn>;
    edit: ReturnType<typeof vi.fn>;
    saveNow: ReturnType<typeof vi.fn>;
  };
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
    dossierStore = {
      selectedId: signal<string | null>('d1'),
      answers: signal<CanonicalData>({}),
      frozenSchema: signal([
        { title: 'Dossier', questions: ['vehicle.brand', 'vehicle.model', 'driver.lastName'].map((canonicalPath) => ({ canonicalPath })) },
      ] as unknown as QuestionnaireSection[]),
      toConfirm: signal<OcrField[]>([]),
      clearReadToConfirm: vi.fn(),
      edit: vi.fn(),
      saveNow: vi.fn(),
    };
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
    it('doit ajouter les fichiers avec le type du menu au moment du choix', () => {
      // quand
      store.pickFiles(fileList(pdf('a.pdf')));
      store.setType('permis');
      store.pickFiles(fileList(pdf('b.pdf')));

      // alors
      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([
        ['a.pdf', 'auto'],
        ['b.pdf', 'permis'],
      ]);
      expect(store.error()).toBeNull();
    });

    it('doit écarter les fichiers refusés (format, plus de 10 Mo) avec un message, et garder les autres', () => {
      // étant donné
      const word = new File(['x'], 'cv.docx', { type: 'application/msword' });

      // quand
      store.pickFiles(fileList(word, pdf('gros.pdf', 10 * 1024 * 1024 + 1), pdf('ok.pdf')));

      // alors
      expect(store.files().map((f) => f.file.name)).toEqual(['ok.pdf']);
      expect(store.error()).toBe(DOCUMENT_IMPORT_STRUCTURE.badFile);
    });

    it('doit changer le type d’un fichier et en retirer un de la liste', () => {
      // étant donné
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));
      const [a, b] = store.files();

      // quand
      store.setFileType(a.id, 'carte_grise');
      store.removeFile(b.id);

      // alors
      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([['a.pdf', 'carte_grise']]);
    });

    it('doit dire (anyAnalyzable) si au moins un fichier sera lu par l’IA', () => {
      // quand
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf')));
      // alors
      expect(store.anyAnalyzable()).toBe(false);
      // quand
      store.setType('auto');
      store.pickFiles(fileList(pdf('b.pdf')));
      // alors
      expect(store.anyAnalyzable()).toBe(true);
    });
  });

  describe('envoi', () => {
    it("doit envoyer dans le dossier Storage du dossier, enregistrer, lire par l'IA (type à reconnaître) et proposer les valeurs", () => {
      // étant donné
      service.analyze.mockReturnValue(
        of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95), field('vehicle.model', '208', 0.5)], remaining: 9 }),
      );
      store.pickFiles(fileList(pdf('Carte grise.pdf')));

      // quand
      store.importFiles();

      // alors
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

    it("doit seulement enregistrer un type qui ne se lit pas (« autre »), sans appel à l'IA", () => {
      // étant donné
      store.setType('autre');
      store.pickFiles(fileList(pdf('facture.pdf')));

      // quand
      store.importFiles();

      // alors
      expect(service.register).toHaveBeenCalledWith('d1', 'autre', expect.any(String), 'facture.pdf');
      expect(service.analyze).not.toHaveBeenCalled();
      expect(store.proposal()).toBeNull();
    });

    it('doit faire une seule proposition, avec la lecture la plus sûre de chaque champ, quand plusieurs fichiers sont envoyés', () => {
      // étant donné
      service.analyze
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('driver.lastName', 'MARTN', 0.6)], remaining: 9 }))
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('driver.lastName', 'MARTIN', 0.97)], remaining: 8 }));
      store.setType('permis');
      store.pickFiles(fileList(pdf('recto.pdf'), pdf('verso.pdf')));

      // quand
      store.importFiles();

      // alors
      expect(service.analyze).toHaveBeenNthCalledWith(1, 'd1', 'doc-1', false);
      expect(store.proposal()).toEqual({ documentId: 'doc-2', fields: [field('driver.lastName', 'MARTIN', 0.97)] });
    });

    it("doit continuer avec les suivants quand un fichier échoue, le garder dans la liste et le signaler", () => {
      // étant donné
      service.upload.mockReturnValueOnce(throwError(() => new Error('réseau'))).mockReturnValue(of('ok'));
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));

      // quand
      store.importFiles();

      // alors
      expect(service.register).toHaveBeenCalledTimes(1);
      expect(store.files().map((f) => f.file.name)).toEqual(['a.pdf']);
      expect(store.error()).toBe(`${DOCUMENT_IMPORT_STRUCTURE.someFailed} a.pdf`);
    });

    it("doit enregistrer le document, le signaler et ne rien proposer quand la lecture échoue côté IA", () => {
      // étant donné
      service.analyze.mockReturnValue(of({ status: 'failed', ocrFields: [], remaining: 9 }));
      store.pickFiles(fileList(pdf('flou.jpg')));

      // quand
      store.importFiles();

      // alors
      expect(store.files()).toEqual([]);
      expect(store.error()).toContain('flou.jpg');
      expect(store.proposal()).toBeNull();
    });

    it('doit afficher la progression « n / total » pendant un envoi de plusieurs fichiers', () => {
      // étant donné
      const uploads = [new Subject<string>(), new Subject<string>()];
      service.upload.mockReturnValueOnce(uploads[0]).mockReturnValueOnce(uploads[1]);
      store.setType('autre');
      store.pickFiles(fileList(pdf('a.pdf'), pdf('b.pdf')));

      // quand
      store.importFiles();

      // alors
      expect(store.busy()).toBe('upload');
      expect(store.progress()).toEqual({ done: 0, total: 2 });
      // quand
      uploads[0].next('ok');
      uploads[0].complete();
      // alors
      expect(store.progress()).toEqual({ done: 1, total: 2 });
      // quand
      uploads[1].next('ok');
      uploads[1].complete();
      // alors
      expect(store.progress()).toBeNull();
      expect(store.busy()).toBeNull();
    });

    it('doit ne rien envoyer quand aucun fichier n’est choisi', () => {
      // quand
      store.importFiles();

      // alors
      expect(service.upload).not.toHaveBeenCalled();
    });

    it('doit ne rien envoyer quand aucun dossier n’est ouvert', () => {
      // étant donné
      dossierStore.selectedId.set(null);
      store.pickFiles(fileList(pdf('a.pdf')));

      // quand
      store.importFiles();

      // alors
      expect(service.upload).not.toHaveBeenCalled();
    });
  });

  describe('étant donné une proposition de valeurs lues', () => {
    beforeEach(() => {
      store.review({ id: 'doc-9', ocrFields: [field('vehicle.brand', 'Renault', 0.9), field('vehicle.model', 'Clio', 0.3)] } as unknown as DossierDocument);
    });

    it("doit n'écrire que les valeurs cochées, par la sauvegarde habituelle du dossier", () => {
      // quand
      store.toggle('vehicle.model', true);
      store.toggle('vehicle.brand', false);
      store.apply();

      // alors
      expect(dossierStore.edit).toHaveBeenCalledTimes(1);
      expect(dossierStore.edit).toHaveBeenCalledWith('vehicle.model', 'Clio');
      expect(dossierStore.saveNow).toHaveBeenCalledWith({ event: true });
      expect(store.proposal()).toBeNull();
      expect(store.message()).toBe(DOCUMENT_IMPORT_STRUCTURE.applied);
    });

    it('doit laisser le dossier intact quand le courtier ferme la proposition', () => {
      // quand
      store.dismissProposal();
      // alors
      expect(store.proposal()).toBeNull();
      expect(dossierStore.edit).not.toHaveBeenCalled();
    });
  });

  it("doit ne pas proposer une valeur sans question dans ce dossier : elle ferait refuser tout l'enregistrement", () => {
    // quand
    store.review({ id: 'doc-9', ocrFields: [field('vehicle.brand', 'Renault', 0.9), field('extra.numero_permis', '123', 0.99)] } as unknown as DossierDocument);

    // alors
    expect(store.proposal()?.fields).toEqual([field('vehicle.brand', 'Renault', 0.9)]);
    expect(store.selectedCount()).toBe(1);
  });

  describe('étant donné des valeurs incertaines lues dans les pièces du client', () => {
    let opened: InstanceType<typeof DocumentImportStore>;

    beforeEach(() => {
      dossierStore.toConfirm.set([field('vehicle.model', 'Clio', 0.6)]);
      opened = TestBed.runInInjectionContext(() => new DocumentImportStore());
    });

    it("doit les montrer décochées à l'ouverture des documents", () => {
      // alors
      expect(opened.proposal()?.fields).toEqual([field('vehicle.model', 'Clio', 0.6)]);
      expect(opened.selection()).toEqual({ 'vehicle.model': false });
    });

    it('doit ne plus les montrer une fois appliquées ou écartées', () => {
      // quand
      opened.toggle('vehicle.model', true);
      opened.apply();

      // alors
      expect(dossierStore.edit).toHaveBeenCalledWith('vehicle.model', 'Clio');
      expect(dossierStore.clearReadToConfirm).toHaveBeenCalledOnce();
    });

    it("doit les garder quand le courtier écarte la proposition d'un autre document", () => {
      // étant donné
      opened.review({ id: 'doc-9', ocrFields: [field('vehicle.brand', 'Renault', 0.9)] } as unknown as DossierDocument);

      // quand
      opened.dismissProposal();

      // alors
      expect(dossierStore.clearReadToConfirm).not.toHaveBeenCalled();
    });
  });

  describe('relecture d’un document', () => {
    it('doit proposer les nouvelles valeurs lues', () => {
      // étant donné
      service.analyze.mockReturnValue(of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Kia', 0.99)], remaining: 3 }));

      // quand
      store.analyze('doc-5');

      // alors
      expect(service.analyze).toHaveBeenCalledWith('d1', 'doc-5');
      expect(store.proposal()).toEqual({ documentId: 'doc-5', fields: [field('vehicle.brand', 'Kia', 0.99)] });
      expect(store.busy()).toBeNull();
    });

    it('doit afficher un message quand la lecture échoue', () => {
      // étant donné
      service.analyze.mockReturnValueOnce(of({ status: 'failed', ocrFields: [], remaining: 3 }));

      // quand
      store.analyze('doc-5');

      // alors
      expect(store.error()).toBe(DOCUMENT_IMPORT_STRUCTURE.failed);
    });

    it('doit afficher un message et ne rien proposer quand le serveur renvoie une erreur', () => {
      // étant donné
      service.analyze.mockReturnValueOnce(throwError(() => new Error('boom')));

      // quand
      store.analyze('doc-5');

      // alors
      expect(store.error()).toBeTruthy();
      expect(store.proposal()).toBeNull();
      expect(store.busy()).toBeNull();
    });
  });

  it('doit lister les documents du dossier, du plus récent au plus ancien', () => {
    // étant donné : les documents du dossier sont écoutés
    expect(service.watchDocuments).toHaveBeenCalledWith('c1', 'd1');
    // quand
    documents.next([doc('ancien', 1), doc('recent', 3), doc('milieu', 2)]);
    // alors
    expect(store.documents().map((d) => d.id)).toEqual(['recent', 'milieu', 'ancien']);
  });

  describe('téléchargement', () => {
    it("doit ouvrir l'onglet au clic, puis le diriger vers le lien (sans lien vers l'application)", () => {
      // étant donné
      const target = { opener: {}, location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window);

      // quand
      store.download(doc('d', 1));

      // alors
      expect(open).toHaveBeenCalledWith('', '_blank');
      expect(target.opener).toBeNull();
      expect(service.downloadUrl).toHaveBeenCalledWith('p/d');
      expect(target.location.href).toBe('https://storage.example/f.pdf');
      open.mockRestore();
    });

    it("doit refermer l'onglet et afficher l'erreur quand le lien est impossible à obtenir", () => {
      // étant donné
      const target = { opener: {}, location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(target as unknown as Window);
      service.downloadUrl.mockReturnValue(throwError(() => new Error('refusé')));

      // quand
      store.download(doc('d', 1));

      // alors
      expect(target.close).toHaveBeenCalled();
      expect(store.error()).toBeTruthy();
      open.mockRestore();
    });
  });
});
