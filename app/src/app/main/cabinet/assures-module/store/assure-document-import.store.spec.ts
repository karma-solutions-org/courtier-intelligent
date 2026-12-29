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
    it("doit envoyer chaque fichier dans le dépôt provisoire du courtier et pré-sélectionner le type reconnu par l'IA", () => {
      // quand
      store.pick(fileList(pdf('Carte identité.pdf')));

      // alors
      const [path, file] = service.uploadImport.mock.calls[0];
      expect(path).toMatch(/^cabinets\/c1\/imports\/u1\/\d+-0-Carte-identite\.pdf$/);
      expect(file.name).toBe('Carte identité.pdf');
      expect(service.recognizePiece).toHaveBeenCalledWith(path);
      expect(store.files().map((f) => [f.type, f.status])).toEqual([['cin', 'ready']]);
      expect(store.canImport()).toBe(true);
    });

    it('doit choisir « Autre » quand le type n’est pas reconnu', () => {
      // étant donné
      service.recognizePiece.mockReturnValueOnce(of({ type: null }));

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.files()[0].type).toBe('autre');
    });

    it("doit garder le fichier envoyé, laisser le courtier choisir le type et lui montrer la raison quand l'IA est indisponible", () => {
      // étant donné
      service.recognizePiece.mockReturnValueOnce(throwError(() => ({ code: 'functions/resource-exhausted', message: 'Quota de lecture atteint.' })));

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.files()[0]).toMatchObject({ type: 'autre', status: 'ready' });
      expect(store.error()).toBeTruthy();
    });

    it("doit marquer le fichier et bloquer l'import quand l'envoi échoue", () => {
      // étant donné
      service.uploadImport.mockReturnValueOnce(throwError(() => ({ code: 'storage/unknown' })));

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.files()[0].status).toBe('failed');
      expect(store.canImport()).toBe(false);
      expect(store.failed()).toBe(true);
      expect(store.pending()).toBe(false);
    });

    it("doit faire attendre l'import jusqu'à la fin de la reconnaissance", () => {
      // étant donné
      service.recognizePiece.mockReturnValueOnce(new Subject());

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.files()[0].status).toBe('recognizing');
      expect(store.canImport()).toBe(false);
      expect(store.recognizing()).toBe(true);
      expect(store.pending()).toBe(false);
    });

    it('doit signaler les pièces prêtes pas encore importées', () => {
      // alors
      expect(store.pending()).toBe(false);

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.pending()).toBe(true);
      expect(store.recognizing()).toBe(false);
      expect(store.failed()).toBe(false);

      // quand
      store.read();

      // alors
      expect(store.pending()).toBe(false);
    });

    it('doit écarter les fichiers refusés (format, plus de 10 Mo) avec un message', () => {
      // étant donné
      const word = new File(['x'], 'cv.docx', { type: 'application/msword' });

      // quand
      store.pick(fileList(word, pdf('gros.pdf', 10 * 1024 * 1024 + 1), pdf('ok.pdf')));

      // alors
      expect(store.files().map((f) => f.file.name)).toEqual(['ok.pdf']);
      expect(store.error()).toBe(TEXT.badFile);
    });

    it('doit ne rien ajouter sans cabinet actif', () => {
      // étant donné
      cabinetId.set(null);

      // quand
      store.pick(fileList(pdf('a.pdf')));

      // alors
      expect(store.files()).toEqual([]);
      expect(service.uploadImport).not.toHaveBeenCalled();
    });

    it('doit changer le type d’un fichier et en retirer un autre', () => {
      // étant donné
      store.pick(fileList(pdf('a.pdf'), pdf('b.pdf')));
      const [a, b] = store.files();

      // quand
      store.setType(a.id, 'kbis');
      store.remove(b.id);

      // alors
      expect(store.files().map((f) => [f.file.name, f.type])).toEqual([['a.pdf', 'kbis']]);
    });
  });

  describe('lecture', () => {
    it('doit lire les pièces lisibles, les transmettre au formulaire une fois, et résumer le résultat', () => {
      // étant donné
      store.pick(fileList(pdf('cin.pdf')));

      // quand
      store.read();

      // alors
      expect(service.readPiece).toHaveBeenCalledExactlyOnceWith('cin', expect.stringContaining('cin.pdf'));
      expect(store.files()).toEqual([]);
      expect(store.busy()).toBe(false);
      expect(store.done()).toBe(`2 ${TEXT.filled} 1 ${TEXT.kept}`);

      // quand
      const pieces = store.takeReadPieces();

      // alors
      expect(pieces).toEqual([
        { type: 'cin', storagePath: expect.stringContaining('cin.pdf'), fileName: 'cin.pdf', values: { lastName: 'Dupont', firstName: 'Jean' } },
      ]);
      expect(store.takeReadPieces()).toEqual([]);
    });

    it("doit seulement garder une pièce non lisible par l'IA (relevé, autre)", () => {
      // étant donné
      service.recognizePiece.mockReturnValueOnce(of({ type: 'releve_information' }));
      store.pick(fileList(pdf('releve.pdf')));

      // quand
      store.read();

      // alors
      expect(service.readPiece).not.toHaveBeenCalled();
      expect(store.done()).toBe(`1 ${TEXT.kept}`);
      expect(store.takeReadPieces()[0].values).toEqual({});
    });

    it('doit inviter à remplir le formulaire à la main quand aucune information n’est lisible', () => {
      // étant donné
      service.readPiece.mockReturnValueOnce(of({ values: {}, readable: false }));
      store.pick(fileList(pdf('verso.pdf')));

      // quand
      store.read();

      // alors
      expect(store.notice()).toBe(TEXT.unreadable);
    });

    it('doit donner une simple information sur la seconde pièce quand une pièce est lue et l’autre sans information', () => {
      // étant donné
      service.readPiece
        .mockReturnValueOnce(of({ values: { lastName: 'Dupont' }, readable: true }))
        .mockReturnValueOnce(of({ values: {}, readable: true }));
      store.pick(fileList(pdf('recto.pdf'), pdf('verso.pdf')));

      // quand
      store.read();

      // alors
      expect(store.notice()).toBe(`${TEXT.notRead} verso.pdf`);
      expect(store.done()).toBe(`1 ${TEXT.filled} 2 ${TEXT.kept}`);
    });

    it('doit laisser le fichier dans la liste avec la raison quand la lecture échoue', () => {
      // étant donné
      service.readPiece.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Fichier illisible.' })));
      store.pick(fileList(pdf('cin.pdf')));

      // quand
      store.read();

      // alors
      expect(store.files().map((f) => f.file.name)).toEqual(['cin.pdf']);
      expect(store.error()).toBe('Fichier illisible. (cin.pdf)');
      expect(store.done()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('doit ne rien faire sans fichier', () => {
      // quand
      store.read();

      // alors
      expect(store.busy()).toBe(false);
      expect(store.done()).toBeNull();
    });
  });
});
