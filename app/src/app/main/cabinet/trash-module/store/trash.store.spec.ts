import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Assure, Dossier } from '@shared';
import { of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { TrashRow } from '../models/trash.model';
import { TrashService } from '../services/trash.service';
import { TRASH_PAGE_SIZE } from '../util/trash.utils';
import { TrashStore } from './trash.store';

const DELETED = { deletedAt: { toMillis: () => Date.now() } };
const assure = (id: string, lastName: string, extra: object = DELETED) =>
  ({ id, type: 'particulier', firstName: 'Jean', lastName, ...extra }) as unknown as Assure;
const dossier = (id: string, assureId: string) => ({ id, reference: `REF-${id}`, assureId, status: 'brouillon', ...DELETED }) as unknown as Dossier;
const row = (kind: TrashRow['kind'], id: string) => ({ kind, id }) as TrashRow;

describe('TrashStore', () => {
  let service: {
    watchDeletedAssures: ReturnType<typeof vi.fn>;
    watchDeletedDossiers: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    watchDeletedDossiersByIds: ReturnType<typeof vi.fn>;
    watchAssuresByIds: ReturnType<typeof vi.fn>;
    restore: ReturnType<typeof vi.fn>;
    deleteForever: ReturnType<typeof vi.fn>;
  };
  let store: InstanceType<typeof TrashStore>;

  const rows = (kind: TrashRow['kind']) => store.visibleGroups().find((group) => group.kind === kind)?.rows.map((r) => r.id);
  const group = (kind: TrashRow['kind']) => store.visibleGroups().find((g) => g.kind === kind)!;
  /** Laisse passer le délai de la recherche (300 ms après la dernière frappe). */
  const searchDelay = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(300);
    TestBed.tick();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    service = {
      watchDeletedAssures: vi.fn(() => of({ items: [assure('a1', 'Dupont')], hasMore: true })),
      watchDeletedDossiers: vi.fn(() => of({ items: [dossier('d1', 'a2')], hasMore: false })),
      search: vi.fn(({ kind }: { kind: string }) => of(kind === 'client' ? [{ kind, id: 'a9' }] : [{ kind, id: 'd9' }])),
      watchDeletedDossiersByIds: vi.fn((_c: string, ids: string[]) => of(ids.map((id) => dossier(id, 'a2')))),
      watchAssuresByIds: vi.fn((_c: string, ids: string[]) =>
        of(ids.map((id) => (id === 'a2' ? assure('a2', 'Curie', {}) : assure(id, `Nom-${id}`)))),
      ),
      restore: vi.fn(() => of({ ok: true })),
      deleteForever: vi.fn(() => of({ ok: true })),
    };
    TestBed.configureTestingModule({
      providers: [
        TrashStore,
        { provide: TrashService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId: signal('c1') } },
      ],
    });
    store = TestBed.inject(TrashStore);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  describe('lecture', () => {
    it('doit afficher les clients et les dossiers supprimés, chaque dossier nommé par son client', () => {
      // alors
      expect(service.watchDeletedAssures).toHaveBeenCalledWith('c1', TRASH_PAGE_SIZE);
      expect(service.watchDeletedDossiers).toHaveBeenCalledWith('c1', TRASH_PAGE_SIZE);
      expect(rows('assure')).toEqual(['a1']);
      expect(rows('dossier')).toEqual(['d1']);
      expect(group('dossier').rows[0].detail).toBe('Jean Curie');
      expect(store.hasFilters()).toBe(false);
    });

    it('doit afficher un bandeau et un groupe vide quand la lecture est refusée', () => {
      // étant donné
      service.watchDeletedAssures.mockReturnValue(throwError(() => ({ code: 'permission-denied', message: 'x' })));

      // quand
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [TrashStore, { provide: TrashService, useValue: service }, { provide: AuthStore, useValue: { cabinetId: signal('c1') } }],
      });
      store = TestBed.inject(TrashStore);
      TestBed.tick();

      // alors
      expect(store.loadError()).toMatch(/^Impossible de charger la corbeille : .*droits/);
      expect(rows('assure')).toEqual([]);
    });

    it('doit demander une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      // étant donné
      const next$ = new Subject<{ items: Assure[]; hasMore: boolean }>();
      service.watchDeletedAssures.mockReturnValue(next$);

      // quand
      store.loadMore('assure');
      store.loadMore('assure');
      TestBed.tick();

      // alors
      expect(service.watchDeletedAssures).toHaveBeenLastCalledWith('c1', 2 * TRASH_PAGE_SIZE);
      expect(service.watchDeletedAssures).toHaveBeenCalledTimes(2);
      expect(group('assure').loadingMore).toBe(true);

      // quand
      next$.next({ items: [assure('a1', 'Dupont'), assure('a3', 'Martin')], hasMore: false });

      // alors
      expect(group('assure').loadingMore).toBe(false);
      expect(rows('assure')).toEqual(['a1', 'a3']);
    });

    it('doit ne rien demander quand le groupe est complet', () => {
      // quand
      store.loadMore('dossier');
      TestBed.tick();

      // alors
      expect(service.watchDeletedDossiers).toHaveBeenCalledOnce();
    });
  });

  describe('recherche', () => {
    it('doit chercher clients et dossiers dans toute la corbeille après la frappe', async () => {
      // quand
      store.setQuery('dupont');
      TestBed.tick();

      // alors
      expect(group('assure').loading).toBe(true);

      // quand
      await searchDelay();

      // alors
      expect(service.search).toHaveBeenCalledWith({ q: 'dupont', kind: 'client', from: undefined, size: TRASH_PAGE_SIZE });
      expect(service.search).toHaveBeenCalledWith({ q: 'dupont', kind: 'dossier', from: undefined, size: TRASH_PAGE_SIZE });
      expect(rows('assure')).toEqual(['a9']);
      expect(rows('dossier')).toEqual(['d9']);
      expect(group('assure').loading).toBe(false);
      expect(store.hasFilters()).toBe(true);
    });

    it('doit ne chercher que le type choisi et n’afficher que son groupe', async () => {
      // quand
      store.setKind('dossier');
      await searchDelay();

      // alors
      expect(service.search).toHaveBeenCalledOnce();
      expect(store.visibleGroups().map((g) => g.kind)).toEqual(['dossier']);
    });

    it('doit limiter la recherche aux suppressions récentes quand une période est choisie', async () => {
      // quand
      store.setPeriod(7);
      await searchDelay();

      // alors
      expect(service.search.mock.calls[0][0].from).toEqual(expect.any(Number));
    });

    it('doit filtrer localement les tranches chargées et le signaler quand le service est indisponible', async () => {
      // étant donné
      service.search.mockReturnValue(throwError(() => new Error('down')));

      // quand
      store.setQuery('dupont');
      await searchDelay();

      // alors
      expect(store.searchUnavailable()).toBe(true);
      expect(rows('assure')).toEqual(['a1']);
      expect(rows('dossier')).toEqual([]);
    });

    it('doit demander plus de résultats en fin de défilement quand la page de recherche est pleine', async () => {
      // étant donné
      service.search.mockImplementation(({ kind, size }: { kind: string; size: number }) =>
        of(Array.from({ length: kind === 'client' ? size : 1 }, (_, i) => ({ kind, id: `${kind}-${i}` }))),
      );
      store.setQuery('jean');
      await searchDelay();
      service.search.mockClear();

      // quand
      store.loadMore('assure');
      store.loadMore('assure');
      await searchDelay();

      // alors
      expect(service.search).toHaveBeenCalledWith(expect.objectContaining({ kind: 'client', size: 2 * TRASH_PAGE_SIZE }));
      expect(group('assure').loadingMore).toBe(false);

      // quand
      // Les dossiers trouvés tiennent sur une page : rien de plus à demander.
      service.search.mockClear();
      store.loadMore('dossier');
      await searchDelay();

      // alors
      expect(service.search).not.toHaveBeenCalled();
    });

    it('doit revenir aux tranches Firestore quand les filtres sont effacés', async () => {
      // étant donné
      store.setQuery('dupont');
      await searchDelay();

      // quand
      store.clearFilters();
      await searchDelay();

      // alors
      expect(store.hasFilters()).toBe(false);
      expect(rows('assure')).toEqual(['a1']);
    });
  });

  describe('actions', () => {
    it('doit restaurer un client, puis refermer la confirmation et confirmer', () => {
      // étant donné
      store.setConfirming('a1');

      // quand
      store.restore(row('assure', 'a1'));

      // alors
      expect(service.restore).toHaveBeenCalledExactlyOnceWith('assure', 'a1');
      expect(store.notice()?.text).toBe('Client restauré.');
      expect(store.confirming()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('doit restaurer un dossier', () => {
      // quand
      store.restore(row('dossier', 'd1'));

      // alors
      expect(store.notice()?.text).toBe('Dossier restauré.');
    });

    it('doit supprimer définitivement', () => {
      // quand
      store.deleteForever(row('dossier', 'd1'));

      // alors
      expect(service.deleteForever).toHaveBeenCalledExactlyOnceWith('dossier', 'd1');
      expect(store.notice()?.text).toBe('Supprimé définitivement.');
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.deleteForever.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Dossier protégé.' })));
      store.setConfirming('d1');

      // quand
      store.deleteForever(row('dossier', 'd1'));

      // alors
      expect(store.notice()?.text).toBe('Dossier protégé.');
      expect(store.confirming()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('doit ignorer une seconde action pendant la première', () => {
      // étant donné
      service.restore.mockReturnValueOnce(new Subject());

      // quand
      store.restore(row('assure', 'a1'));
      store.deleteForever(row('assure', 'a1'));

      // alors
      expect(store.busy()).toBe(true);
      expect(service.deleteForever).toHaveBeenCalledOnce(); // l'Observable est créé, mais jamais souscrit
      expect(store.notice()).toBeNull();
    });
  });
});
