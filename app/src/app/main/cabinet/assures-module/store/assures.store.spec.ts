import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Assure, AssureDocument, Dossier } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { AssureFormModel } from '../models/assure-form.model';
import { AssuresService } from '../services/assures.service';
import { AssuresStore, PAGE_SIZE } from './assures.store';

const assure = (id: string, extra: Partial<Assure> = {}) =>
  ({ id, type: 'particulier', firstName: 'Jean', lastName: `Dupont-${id}`, email: `${id}@test.fr`, ...extra }) as Assure;

const FORM: AssureFormModel = {
  type: 'particulier',
  civilite: 'M.',
  firstName: ' Jean ',
  lastName: 'Dupont',
  companyName: '',
  siret: '',
  birthDate: '1980-05-01',
  email: 'JEAN@TEST.FR',
  phone: '',
  street: '',
  postalCode: '',
  city: 'Lyon',
};

describe('AssuresStore', () => {
  let page$: BehaviorSubject<{ assures: Assure[]; hasMore: boolean }>;
  let service: {
    watchAssuresPage: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    watchAssuresByIds: ReturnType<typeof vi.fn>;
    watchAssure: ReturnType<typeof vi.fn>;
    watchDossiersOf: ReturnType<typeof vi.fn>;
    watchDocuments: ReturnType<typeof vi.fn>;
    downloadUrl: ReturnType<typeof vi.fn>;
    attachPiece: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    verifyDuplicates: ReturnType<typeof vi.fn>;
  };
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let user: ReturnType<typeof signal<{ uid: string } | null>>;
  let store: InstanceType<typeof AssuresStore>;

  /** Laisse passer un délai de frappe (300 ms pour la recherche, 400 ms pour les doublons). */
  const wait = async (ms: number) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(ms);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    page$ = new BehaviorSubject<{ assures: Assure[]; hasMore: boolean }>({ assures: [assure('a1'), assure('a2', { type: 'pro', companyName: 'Acme' })], hasMore: true });
    service = {
      watchAssuresPage: vi.fn(() => page$),
      search: vi.fn(() => of(['a9', 'a1'])),
      watchAssuresByIds: vi.fn((_c: string, ids: string[]) => of(ids.map((id) => assure(id)))),
      watchAssure: vi.fn((_c: string, id: string) => of(assure(id))),
      watchDossiersOf: vi.fn(() => of([{ id: 'd1' } as Dossier])),
      watchDocuments: vi.fn(() => of([{ id: 'p1', storagePath: 'p/cin.pdf' } as AssureDocument])),
      downloadUrl: vi.fn(() => of('https://storage.test/p/cin.pdf')),
      attachPiece: vi.fn(() => of({ documentId: 'doc' })),
      remove: vi.fn(() => of({ ok: true })),
      create: vi.fn(() => of('a9')),
      update: vi.fn(() => of(undefined)),
      verifyDuplicates: vi.fn(() => of([])),
    };
    cabinetId = signal<string | null>('c1');
    user = signal<{ uid: string } | null>({ uid: 'u1' });
    TestBed.configureTestingModule({
      providers: [
        AssuresStore,
        { provide: AssuresService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId, user } },
      ],
    });
    store = TestBed.inject(AssuresStore);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  describe('liste', () => {
    it('doit lire la première tranche, triée par nom', () => {
      // alors
      expect(service.watchAssuresPage).toHaveBeenCalledExactlyOnceWith('c1', PAGE_SIZE, 'name');
      expect(store.total()).toBe(2);
      expect(store.loaded()).toBe(true);
      expect(store.hasFilters()).toBe(false);
    });

    it('doit filtrer par type de client', () => {
      // quand
      store.setFilters({ type: 'pro' });

      // alors
      expect(store.filtered().map((a) => a.id)).toEqual(['a2']);
      expect(store.hasFilters()).toBe(true);
    });

    it("doit relire depuis la première tranche quand l'ordre change, puis revenir au tri par nom quand les filtres sont effacés", () => {
      // quand
      store.loadMore();
      store.setFilters({ sort: 'recent' });
      TestBed.tick();

      // alors
      expect(store.limit()).toBe(PAGE_SIZE);
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', PAGE_SIZE, 'recent');

      // quand
      store.setQuery('x');
      store.clearFilters();
      TestBed.tick();

      // alors
      expect(store.query()).toBe('');
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', PAGE_SIZE, 'name');
    });

    it('doit ne pas relire la liste quand seul le type change', () => {
      // quand
      store.setFilters({ type: 'pro' });
      store.clearFilters();
      TestBed.tick();

      // alors
      expect(service.watchAssuresPage).toHaveBeenCalledOnce();
    });

    it('doit demander une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      // quand
      store.loadMore();
      store.loadMore();
      TestBed.tick();

      // alors
      expect(store.limit()).toBe(2 * PAGE_SIZE);
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', 2 * PAGE_SIZE, 'name');
      expect(store.loadingMore()).toBe(false);
    });

    it("doit afficher l'erreur quand une tranche est refusée", () => {
      // quand
      page$.error({ code: 'permission-denied', message: 'Missing permissions.' });

      // alors
      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });
  });

  describe('recherche', () => {
    it("doit chercher dans tout le portefeuille après la frappe, puis ajouter les clients chargés qu'il n'a pas renvoyés", async () => {
      // quand
      store.setQuery('dupont');
      await wait(300);

      // alors
      expect(service.search).toHaveBeenCalledExactlyOnceWith('dupont');
      expect(service.watchAssuresByIds).toHaveBeenCalledWith('c1', ['a9', 'a1']);
      expect(store.filtered().map((a) => a.id)).toEqual(['a9', 'a1', 'a2']);
      expect(store.searching()).toBe(false);
    });

    it('doit ne pas chercher côté serveur sous 2 caractères', async () => {
      // quand
      store.setQuery('d');
      await wait(300);

      // alors
      expect(service.search).not.toHaveBeenCalled();
      expect(store.searchResults()).toBeNull();
    });

    it('doit ne pas demander de tranche supplémentaire pendant une recherche (elle couvre déjà tout)', async () => {
      // étant donné
      store.setQuery('dupont');
      await wait(300);

      // quand
      store.loadMore();

      // alors
      expect(store.limit()).toBe(PAGE_SIZE);
    });

    it('doit chercher dans les clients chargés quand le service est indisponible', async () => {
      // étant donné
      service.search.mockReturnValue(throwError(() => new Error('down')));

      // quand
      store.setQuery('acme');
      await wait(300);

      // alors
      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((a) => a.id)).toEqual(['a2']);
    });
  });

  describe('fiche ouverte', () => {
    it('doit lire le client et ses dossiers', () => {
      // quand
      store.select('a1');
      TestBed.tick();

      // alors
      expect(service.watchAssure).toHaveBeenCalledWith('c1', 'a1');
      expect(store.selected()?.id).toBe('a1');
      expect(store.dossiers()).toHaveLength(1);
    });

    it('doit ne pas afficher un client qui est dans la corbeille', () => {
      // étant donné
      service.watchAssure.mockReturnValueOnce(of(assure('a1', { deletedAt: { toMillis: () => 1 } } as Partial<Assure>)));

      // quand
      store.select('a1');
      TestBed.tick();

      // alors
      expect(store.selected()).toBeNull();
    });

    it('doit garder les dossiers quand le même client est resélectionné', () => {
      // étant donné
      store.select('a1');
      TestBed.tick();

      // quand
      store.select('a1');

      // alors
      expect(store.dossiers()).toHaveLength(1);
    });

    it("doit afficher l'erreur quand la lecture est refusée", () => {
      // étant donné
      service.watchAssure.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));
      service.watchDossiersOf.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));

      // quand
      store.select('a1');
      TestBed.tick();

      // alors
      expect(store.error()).toContain('droits');
    });

    it('doit écouter les pièces du client, et les vider sans client', () => {
      // étant donné
      const selection = signal<{ cabinetId: string | null; assureId: string | null }>({ cabinetId: 'c1', assureId: 'a1' });

      // quand
      store.listenDocuments(selection);
      TestBed.tick();

      // alors
      expect(store.documents()).toHaveLength(1);

      // quand
      selection.set({ cabinetId: 'c1', assureId: null });
      TestBed.tick();

      // alors
      expect(store.documents()).toEqual([]);
    });

    it('doit ouvrir une pièce dans un nouvel onglet', () => {
      // étant donné
      const open = vi.spyOn(window, 'open').mockReturnValue(null);

      // quand
      store.openDocument({ id: 'p1', storagePath: 'p/cin.pdf' } as AssureDocument);

      // alors
      expect(open).toHaveBeenCalledExactlyOnceWith('https://storage.test/p/cin.pdf', '_blank', 'noopener');
      open.mockRestore();
    });
  });

  describe('création et modification', () => {
    it('doit créer le client avec les données nettoyées du formulaire', () => {
      // quand
      store.create(FORM);

      // alors
      expect(service.create).toHaveBeenCalledOnce();
      expect(service.create.mock.calls[0][0]).toMatchObject({ firstName: 'Jean', email: 'jean@test.fr', companyName: null });
      expect(store.createdId()).toBe('a9');
      expect(store.successMessage()).toBe('Client créé.');
    });

    it('doit refuser la création sans cabinet actif', () => {
      // étant donné
      cabinetId.set(null);

      // quand
      store.create(FORM);

      // alors
      expect(service.create).not.toHaveBeenCalled();
      expect(store.error()).toContain('Aucun cabinet actif');
    });

    it('doit ignorer un double clic pendant la création', () => {
      // étant donné
      service.create.mockReturnValueOnce(new Subject());

      // quand
      store.create(FORM);
      store.create(FORM);

      // alors
      expect(service.create).toHaveBeenCalledOnce();
    });

    it('doit afficher le refus du serveur (doublon bloquant)', () => {
      // étant donné
      service.create.mockReturnValueOnce(throwError(() => ({ code: 'functions/already-exists', message: 'Ce client existe déjà.' })));

      // quand
      store.create(FORM);

      // alors
      expect(store.error()).toBeTruthy();
      expect(store.createdId()).toBeNull();
    });

    it('doit enregistrer la fiche modifiée, puis effacer le message', () => {
      // quand
      store.update({ id: 'a1', form: FORM });

      // alors
      expect(service.update).toHaveBeenCalledWith('a1', expect.objectContaining({ lastName: 'Dupont' }));
      expect(store.successMessage()).toBe('Fiche enregistrée.');

      // quand
      store.clearMessage();

      // alors
      expect(store.successMessage()).toBeNull();
    });

    it('doit refuser la modification sans cabinet actif', () => {
      // étant donné
      cabinetId.set(null);

      // quand
      store.update({ id: 'a1', form: FORM });

      // alors
      expect(store.error()).toContain('Aucun cabinet actif');
    });

    it('doit afficher le refus du serveur à la modification', () => {
      // étant donné
      service.update.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Email invalide.' })));

      // quand
      store.update({ id: 'a1', form: FORM });

      // alors
      expect(store.error()).toBe('Email invalide.');
    });

    it('doit mettre le client à la corbeille, puis repartir d’un état propre', () => {
      // quand
      store.remove('a1');

      // alors
      expect(service.remove).toHaveBeenCalledExactlyOnceWith('a1');
      expect(store.deleted()).toBe(true);
      expect(store.successMessage()).toBe('Client placé dans la corbeille.');

      // quand
      store.resetStatus();

      // alors
      expect(store.deleted()).toBe(false);
      expect(store.requestStatus()).toBe('idle');
    });

    it("doit afficher l'échec de la mise à la corbeille", () => {
      // étant donné
      service.remove.mockReturnValueOnce(throwError(() => ({ code: 'functions/permission-denied', message: 'Réservé.' })));

      // quand
      store.remove('a1');

      // alors
      expect(store.deleted()).toBe(false);
      expect(store.error()).toBe('Réservé.');
    });
  });

  describe('pièces lues à la création', () => {
    const piece = (fileName: string) => ({ type: 'cin' as const, storagePath: `imports/${fileName}`, fileName, values: {} });

    it('doit ranger toutes les pièces avec le nouveau client', () => {
      // quand
      store.attachPieces({ assureId: 'a9', pieces: [piece('cin.pdf'), piece('kbis.pdf')] });

      // alors
      expect(service.attachPiece).toHaveBeenCalledTimes(2);
      expect(service.attachPiece).toHaveBeenCalledWith({ assureId: 'a9', ...piece('cin.pdf') });
      expect(store.piecesAttachResult()).toBe('ok');
    });

    it('doit ranger les autres pièces malgré un échec, et le signaler dans le résultat', () => {
      // étant donné
      service.attachPiece.mockReturnValueOnce(throwError(() => new Error('refus')));

      // quand
      store.attachPieces({ assureId: 'a9', pieces: [piece('cin.pdf'), piece('kbis.pdf')] });

      // alors
      expect(service.attachPiece).toHaveBeenCalledTimes(2);
      expect(store.piecesAttachResult()).toBe('partial');
    });
  });

  describe('doublons', () => {
    it('doit vérifier côté serveur 400 ms après la frappe, avec le nom du client déjà chargé ou lu une fois', async () => {
      // étant donné
      service.verifyDuplicates.mockReturnValue(
        of([
          { id: 'a1', reasons: ['email'], deleted: false },
          { id: 'a7', reasons: ['nom_naissance'], deleted: true },
        ]),
      );

      // quand
      store.checkDuplicates({ candidate: { lastName: ' Dupont ', email: '', firstName: 'Jean' }, excludeId: 'a3' });
      await wait(400);

      // alors
      expect(service.verifyDuplicates).toHaveBeenCalledExactlyOnceWith({
        firstName: 'Jean',
        lastName: 'Dupont',
        birthDate: undefined,
        email: undefined,
        siret: undefined,
        companyName: undefined,
        excludeId: 'a3',
      });
      expect(service.watchAssure).toHaveBeenCalledExactlyOnceWith('c1', 'a7');
      expect(store.duplicates()).toEqual([
        { id: 'a1', reasons: ['email'], deleted: false, name: 'Jean Dupont-a1' },
        { id: 'a7', reasons: ['nom_naissance'], deleted: true, name: 'Jean Dupont-a7' },
      ]);

      // quand
      store.clearDuplicates();

      // alors
      expect(store.duplicates()).toEqual([]);
    });

    it('doit ne rien demander sans critère de comparaison', async () => {
      // quand
      store.checkDuplicates({ candidate: { firstName: 'Jean' } });
      await wait(400);

      // alors
      expect(service.verifyDuplicates).not.toHaveBeenCalled();
      expect(store.duplicates()).toEqual([]);
    });

    it('doit comparer avec les clients chargés quand le serveur est injoignable', async () => {
      // étant donné
      service.verifyDuplicates.mockReturnValue(throwError(() => new Error('down')));

      // quand
      store.checkDuplicates({ candidate: { email: 'a1@test.fr' } });
      await wait(400);

      // alors
      expect(store.duplicates().map((d) => d.id)).toEqual(['a1']);
    });

    it('doit rendre une liste vide quand aucun doublon n’est trouvé', async () => {
      // quand
      store.checkDuplicates({ candidate: { email: 'nouveau@test.fr' } });
      await wait(400);

      // alors
      expect(store.duplicates()).toEqual([]);
    });
  });
});
