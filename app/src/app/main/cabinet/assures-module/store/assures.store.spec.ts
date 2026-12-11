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
    it('lit la première tranche, triée par nom', () => {
      expect(service.watchAssuresPage).toHaveBeenCalledExactlyOnceWith('c1', PAGE_SIZE, 'name');
      expect(store.total()).toBe(2);
      expect(store.loaded()).toBe(true);
      expect(store.hasFilters()).toBe(false);
    });

    it('filtre par type de client', () => {
      store.setFilters({ type: 'pro' });

      expect(store.filtered().map((a) => a.id)).toEqual(['a2']);
      expect(store.hasFilters()).toBe(true);
    });

    it("changer d'ordre relit depuis la première tranche ; effacer les filtres revient au tri par nom", () => {
      store.loadMore();
      store.setFilters({ sort: 'recent' });
      TestBed.tick();

      expect(store.limit()).toBe(PAGE_SIZE);
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', PAGE_SIZE, 'recent');

      store.setQuery('x');
      store.clearFilters();
      TestBed.tick();

      expect(store.query()).toBe('');
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', PAGE_SIZE, 'name');
    });

    it('changer seulement le type ne relit pas la liste', () => {
      store.setFilters({ type: 'pro' });
      store.clearFilters();
      TestBed.tick();

      expect(service.watchAssuresPage).toHaveBeenCalledOnce();
    });

    it('demande une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      store.loadMore();
      store.loadMore();
      TestBed.tick();

      expect(store.limit()).toBe(2 * PAGE_SIZE);
      expect(service.watchAssuresPage).toHaveBeenLastCalledWith('c1', 2 * PAGE_SIZE, 'name');
      expect(store.loadingMore()).toBe(false);
    });

    it("une tranche refusée affiche l'erreur", () => {
      page$.error({ code: 'permission-denied', message: 'Missing permissions.' });

      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });
  });

  describe('recherche', () => {
    it("cherche dans tout le portefeuille après la frappe, puis ajoute les clients chargés qu'il n'a pas renvoyés", async () => {
      store.setQuery('dupont');
      await wait(300);

      expect(service.search).toHaveBeenCalledExactlyOnceWith('dupont');
      expect(service.watchAssuresByIds).toHaveBeenCalledWith('c1', ['a9', 'a1']);
      expect(store.filtered().map((a) => a.id)).toEqual(['a9', 'a1', 'a2']);
      expect(store.searching()).toBe(false);
    });

    it('pas de recherche serveur sous 2 caractères', async () => {
      store.setQuery('d');
      await wait(300);

      expect(service.search).not.toHaveBeenCalled();
      expect(store.searchResults()).toBeNull();
    });

    it('pas de tranche supplémentaire pendant une recherche (elle couvre déjà tout)', async () => {
      store.setQuery('dupont');
      await wait(300);
      store.loadMore();

      expect(store.limit()).toBe(PAGE_SIZE);
    });

    it('service indisponible : recherche dans les clients chargés', async () => {
      service.search.mockReturnValue(throwError(() => new Error('down')));
      store.setQuery('acme');
      await wait(300);

      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((a) => a.id)).toEqual(['a2']);
    });
  });

  describe('fiche ouverte', () => {
    it('lit le client et ses dossiers', () => {
      store.select('a1');
      TestBed.tick();

      expect(service.watchAssure).toHaveBeenCalledWith('c1', 'a1');
      expect(store.selected()?.id).toBe('a1');
      expect(store.dossiers()).toHaveLength(1);
    });

    it('un client dans la corbeille ne s’affiche pas', () => {
      service.watchAssure.mockReturnValueOnce(of(assure('a1', { deletedAt: { toMillis: () => 1 } } as Partial<Assure>)));
      store.select('a1');
      TestBed.tick();

      expect(store.selected()).toBeNull();
    });

    it('resélectionner le même client garde ses dossiers', () => {
      store.select('a1');
      TestBed.tick();
      store.select('a1');

      expect(store.dossiers()).toHaveLength(1);
    });

    it("une lecture refusée affiche l'erreur", () => {
      service.watchAssure.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));
      service.watchDossiersOf.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'x' })));
      store.select('a1');
      TestBed.tick();

      expect(store.error()).toContain('droits');
    });

    it('écoute les pièces du client, les vide sans client', () => {
      const selection = signal<{ cabinetId: string | null; assureId: string | null }>({ cabinetId: 'c1', assureId: 'a1' });
      store.listenDocuments(selection);
      TestBed.tick();
      expect(store.documents()).toHaveLength(1);

      selection.set({ cabinetId: 'c1', assureId: null });
      TestBed.tick();
      expect(store.documents()).toEqual([]);
    });

    it('ouvre une pièce dans un nouvel onglet', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      store.openDocument({ id: 'p1', storagePath: 'p/cin.pdf' } as AssureDocument);

      expect(open).toHaveBeenCalledExactlyOnceWith('https://storage.test/p/cin.pdf', '_blank', 'noopener');
      open.mockRestore();
    });
  });

  describe('création et modification', () => {
    it('crée le client avec les données nettoyées du formulaire', () => {
      store.create(FORM);

      expect(service.create).toHaveBeenCalledOnce();
      expect(service.create.mock.calls[0][0]).toMatchObject({ firstName: 'Jean', email: 'jean@test.fr', companyName: null });
      expect(store.createdId()).toBe('a9');
      expect(store.successMessage()).toBe('Client créé.');
    });

    it('refuse la création sans cabinet actif', () => {
      cabinetId.set(null);
      store.create(FORM);

      expect(service.create).not.toHaveBeenCalled();
      expect(store.error()).toContain('Aucun cabinet actif');
    });

    it('ignore un double clic pendant la création', () => {
      service.create.mockReturnValueOnce(new Subject());
      store.create(FORM);
      store.create(FORM);

      expect(service.create).toHaveBeenCalledOnce();
    });

    it('affiche le refus du serveur (doublon bloquant)', () => {
      service.create.mockReturnValueOnce(throwError(() => ({ code: 'functions/already-exists', message: 'Ce client existe déjà.' })));
      store.create(FORM);

      expect(store.error()).toBeTruthy();
      expect(store.createdId()).toBeNull();
    });

    it('enregistre la fiche modifiée', () => {
      store.update({ id: 'a1', form: FORM });

      expect(service.update).toHaveBeenCalledWith('a1', expect.objectContaining({ lastName: 'Dupont' }));
      expect(store.successMessage()).toBe('Fiche enregistrée.');

      store.clearMessage();
      expect(store.successMessage()).toBeNull();
    });

    it('refuse la modification sans cabinet actif, affiche le refus du serveur', () => {
      cabinetId.set(null);
      store.update({ id: 'a1', form: FORM });
      expect(store.error()).toContain('Aucun cabinet actif');

      cabinetId.set('c1');
      service.update.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Email invalide.' })));
      store.update({ id: 'a1', form: FORM });
      expect(store.error()).toBe('Email invalide.');
    });

    it('met le client à la corbeille', () => {
      store.remove('a1');

      expect(service.remove).toHaveBeenCalledExactlyOnceWith('a1');
      expect(store.deleted()).toBe(true);
      expect(store.successMessage()).toBe('Client placé dans la corbeille.');

      store.resetStatus();
      expect(store.deleted()).toBe(false);
      expect(store.requestStatus()).toBe('idle');
    });

    it("affiche l'échec de la mise à la corbeille", () => {
      service.remove.mockReturnValueOnce(throwError(() => ({ code: 'functions/permission-denied', message: 'Réservé.' })));
      store.remove('a1');

      expect(store.deleted()).toBe(false);
      expect(store.error()).toBe('Réservé.');
    });
  });

  describe('pièces lues à la création', () => {
    const piece = (fileName: string) => ({ type: 'cin' as const, storagePath: `imports/${fileName}`, fileName, values: {} });

    it('range toutes les pièces avec le nouveau client', () => {
      store.attachPieces({ assureId: 'a9', pieces: [piece('cin.pdf'), piece('kbis.pdf')] });

      expect(service.attachPiece).toHaveBeenCalledTimes(2);
      expect(service.attachPiece).toHaveBeenCalledWith({ assureId: 'a9', ...piece('cin.pdf') });
      expect(store.piecesAttachResult()).toBe('ok');
    });

    it("un échec n'empêche pas les autres pièces, et le résultat le signale", () => {
      service.attachPiece.mockReturnValueOnce(throwError(() => new Error('refus')));
      store.attachPieces({ assureId: 'a9', pieces: [piece('cin.pdf'), piece('kbis.pdf')] });

      expect(service.attachPiece).toHaveBeenCalledTimes(2);
      expect(store.piecesAttachResult()).toBe('partial');
    });
  });

  describe('doublons', () => {
    it('vérifie côté serveur 400 ms après la frappe, avec le nom du client déjà chargé ou lu une fois', async () => {
      service.verifyDuplicates.mockReturnValue(
        of([
          { id: 'a1', reasons: ['email'], deleted: false },
          { id: 'a7', reasons: ['nom_naissance'], deleted: true },
        ]),
      );
      store.checkDuplicates({ candidate: { lastName: ' Dupont ', email: '', firstName: 'Jean' }, excludeId: 'a3' });
      await wait(400);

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

      store.clearDuplicates();
      expect(store.duplicates()).toEqual([]);
    });

    it('sans critère de comparaison, ne demande rien', async () => {
      store.checkDuplicates({ candidate: { firstName: 'Jean' } });
      await wait(400);

      expect(service.verifyDuplicates).not.toHaveBeenCalled();
      expect(store.duplicates()).toEqual([]);
    });

    it('serveur injoignable : compare avec les clients chargés', async () => {
      service.verifyDuplicates.mockReturnValue(throwError(() => new Error('down')));
      store.checkDuplicates({ candidate: { email: 'a1@test.fr' } });
      await wait(400);

      expect(store.duplicates().map((d) => d.id)).toEqual(['a1']);
    });

    it('aucun doublon trouvé : liste vide', async () => {
      store.checkDuplicates({ candidate: { email: 'nouveau@test.fr' } });
      await wait(400);

      expect(store.duplicates()).toEqual([]);
    });
  });
});
