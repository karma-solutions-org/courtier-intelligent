import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { ASSURES_STRUCTURE } from '../components/assures.structure';
import { AssuresService } from '../services/assures.service';
import { AssureDocumentImportStore } from './assure-document-import.store';

const TEXT = ASSURES_STRUCTURE.piece;
const pdf = (name: string, size = 10) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });
const fileList = (...files: File[]) => {
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  return transfer.files;
};

describe('AssureDocumentImportStore', () => {
  let service: {
    uploadImport: ReturnType<typeof vi.fn>;
    recognizePiece: ReturnType<typeof vi.fn>;
    readPiece: ReturnType<typeof vi.fn>;
  };
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let store: InstanceType<typeof AssureDocumentImportStore>;

  beforeEach(() => {
    service = {
      uploadImport: vi.fn(() => of('https://storage.test/x')),
      recognizePiece: vi.fn(() => of({ type: 'cin' })),
      readPiece: vi.fn(() => of({ values: { lastName: 'Dupont', firstName: 'Jean' }, readable: true })),
    };
    cabinetId = signal<string | null>('c1');
    TestBed.configureTestingModule({
      providers: [
        AssureDocumentImportStore,
        { provide: AssuresService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId, user: signal({ uid: 'u1' }) } },
      ],
    });
    store = TestBed.inject(AssureDocumentImportStore);
  });

  describe('choix des fichiers', () => {
    it("envoie chaque fichier dans le dépôt provisoire du courtier et pré-sélectionne le type reconnu par l'IA", () => {
      store.pick(fileList(pdf('Carte identité.pdf')));

      const [path, file] = service.uploadImport.mock.calls[0];
      expect(path).toMatch(/^cabinets\/c1\/imports\/u1\/\d+-0-Carte-identite\.pdf$/);
      expect(file.name).toBe('Carte identité.pdf');
      expect(service.recognizePiece).toHaveBeenCalledWith(path);
      expect(store.files().map((f) => [f.type, f.status])).toEqual([['cin', 'ready']]);
      expect(store.canImport()).toBe(true);
    });

    it('type non reconnu : « Autre »', () => {
      service.recognizePiece.mockReturnValueOnce(of({ type: null }));
      store.pick(fileList(pdf('a.pdf')));

      expect(store.files()[0].type).toBe('autre');
    });

    it("IA indisponible : le fichier reste envoyé, le courtier choisit le type et voit la raison", () => {
      service.recognizePiece.mockReturnValueOnce(throwError(() => ({ code: 'functions/resource-exhausted', message: 'Quota de lecture atteint.' })));
      store.pick(fileList(pdf('a.pdf')));

      expect(store.files()[0]).toMatchObject({ type: 'autre', status: 'ready' });
      expect(store.error()).toBeTruthy();
    });

    it("un envoi en échec marque le fichier et bloque l'import", () => {
      service.uploadImport.mockReturnValueOnce(throwError(() => ({ code: 'storage/unknown' })));
      store.pick(fileList(pdf('a.pdf')));

      expect(store.files()[0].status).toBe('failed');
      expect(store.canImport()).toBe(false);
      expect(store.failed()).toBe(true);
      expect(store.pending()).toBe(false);
    });

    it("l'import attend la fin de la reconnaissance", () => {
      service.recognizePiece.mockReturnValueOnce(new Subject());
      store.pick(fileList(pdf('a.pdf')));

      expect(store.files()[0].status).toBe('recognizing');
      expect(store.canImport()).toBe(false);
      expect(store.recognizing()).toBe(true);
      expect(store.pending()).toBe(false);
    });

    it('signale les pièces prêtes pas encore importées', () => {
      expect(store.pending()).toBe(false);
      store.pick(fileList(pdf('a.pdf')));

      expect(store.pending()).toBe(true);
      expect(store.recognizing()).toBe(false);
      expect(store.failed()).toBe(false);
      store.read();
      expect(store.pending()).toBe(false);
    });

    it('écarte les fichiers refusés (format, plus de 10 Mo) avec un message', () => {
      const word = new File(['x'], 'cv.docx', { type: 'application/msword' });
      store.pick(fileList(word, pdf('gros.pdf', 10 * 1024 * 1024 + 1), pdf('ok.pdf')));

      expect(store.files().map((f) => f.file.name)).toEqual(['ok.pdf']);
      expect(store.error()).toBe(TEXT.badFile);
    });

    it('sans cabinet actif, rien n’est ajouté', () => {
      cabinetId.set(null);
      store.pick(fileList(pdf('a.pdf')));

      expect(store.files()).toEqual([]);
      expect(service.uploadImport).not.toHaveBeenCalled();
    });

    it('change le type, retire un fichier', () => {
      store.pick(fileList(pdf('a.pdf'), pdf('b.pdf')));
      const [a, b] = store.files();
      store.setType(a.id, 'kbis');
      store.remove(b.id);

      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([['a.pdf', 'kbis']]);
    });
  });

  describe('lecture', () => {
    it('lit les pièces lisibles, les transmet au formulaire une fois, et résume le résultat', () => {
      store.pick(fileList(pdf('cin.pdf')));
      store.read();

      expect(service.readPiece).toHaveBeenCalledExactlyOnceWith('cin', expect.stringContaining('cin.pdf'));
      expect(store.files()).toEqual([]);
      expect(store.busy()).toBe(false);
      expect(store.done()).toBe(`2 ${TEXT.filled} 1 ${TEXT.kept}`);

      const pieces = store.takeReadPieces();
      expect(pieces).toEqual([
        { type: 'cin', storagePath: expect.stringContaining('cin.pdf'), fileName: 'cin.pdf', values: { lastName: 'Dupont', firstName: 'Jean' } },
      ]);
      expect(store.takeReadPieces()).toEqual([]);
    });

    it("une pièce non lisible par l'IA (relevé, autre) est seulement gardée", () => {
      service.recognizePiece.mockReturnValueOnce(of({ type: 'releve_information' }));
      store.pick(fileList(pdf('releve.pdf')));
      store.read();

      expect(service.readPiece).not.toHaveBeenCalled();
      expect(store.done()).toBe(`1 ${TEXT.kept}`);
      expect(store.takeReadPieces()[0].values).toEqual({});
    });

    it("aucune information lisible : invite à remplir le formulaire à la main", () => {
      service.readPiece.mockReturnValueOnce(of({ values: {}, readable: false }));
      store.pick(fileList(pdf('verso.pdf')));
      store.read();

      expect(store.notice()).toBe(TEXT.unreadable);
    });

    it('une pièce lue, une autre sans information : simple information sur la seconde', () => {
      service.readPiece
        .mockReturnValueOnce(of({ values: { lastName: 'Dupont' }, readable: true }))
        .mockReturnValueOnce(of({ values: {}, readable: true }));
      store.pick(fileList(pdf('recto.pdf'), pdf('verso.pdf')));
      store.read();

      expect(store.notice()).toBe(`${TEXT.notRead} verso.pdf`);
      expect(store.done()).toBe(`1 ${TEXT.filled} 2 ${TEXT.kept}`);
    });

    it('une lecture en échec laisse le fichier dans la liste avec la raison', () => {
      service.readPiece.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Fichier illisible.' })));
      store.pick(fileList(pdf('cin.pdf')));
      store.read();

      expect(store.files().map((f) => f.file.name)).toEqual(['cin.pdf']);
      expect(store.error()).toBe('Fichier illisible. (cin.pdf)');
      expect(store.done()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('sans fichier, ne fait rien', () => {
      store.read();

      expect(store.busy()).toBe(false);
      expect(store.done()).toBeNull();
    });
  });
});
