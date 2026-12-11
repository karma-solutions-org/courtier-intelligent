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
    it('affiche les clients et les dossiers supprimés ; un dossier est nommé par son client', () => {
      expect(service.watchDeletedAssures).toHaveBeenCalledWith('c1', TRASH_PAGE_SIZE);
      expect(service.watchDeletedDossiers).toHaveBeenCalledWith('c1', TRASH_PAGE_SIZE);
      expect(rows('assure')).toEqual(['a1']);
      expect(rows('dossier')).toEqual(['d1']);
      expect(group('dossier').rows[0].detail).toBe('Jean Curie');
      expect(store.hasFilters()).toBe(false);
    });

    it('une lecture refusée affiche un bandeau et un groupe vide', () => {
      service.watchDeletedAssures.mockReturnValue(throwError(() => ({ code: 'permission-denied', message: 'x' })));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [TrashStore, { provide: TrashService, useValue: service }, { provide: AuthStore, useValue: { cabinetId: signal('c1') } }],
      });
      store = TestBed.inject(TrashStore);
      TestBed.tick();

      expect(store.loadError()).toMatch(/^Impossible de charger la corbeille : .*droits/);
      expect(rows('assure')).toEqual([]);
    });

    it('demande une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      const next$ = new Subject<{ items: Assure[]; hasMore: boolean }>();
      service.watchDeletedAssures.mockReturnValue(next$);
      store.loadMore('assure');
      store.loadMore('assure');
      TestBed.tick();

      expect(service.watchDeletedAssures).toHaveBeenLastCalledWith('c1', 2 * TRASH_PAGE_SIZE);
      expect(service.watchDeletedAssures).toHaveBeenCalledTimes(2);
      expect(group('assure').loadingMore).toBe(true);

      next$.next({ items: [assure('a1', 'Dupont'), assure('a3', 'Martin')], hasMore: false });
      expect(group('assure').loadingMore).toBe(false);
      expect(rows('assure')).toEqual(['a1', 'a3']);
    });

    it('ne demande rien quand le groupe est complet', () => {
      store.loadMore('dossier');
      TestBed.tick();

      expect(service.watchDeletedDossiers).toHaveBeenCalledOnce();
    });
  });

  describe('recherche', () => {
    it('cherche clients et dossiers dans toute la corbeille après la frappe', async () => {
      store.setQuery('dupont');
      TestBed.tick();
      expect(group('assure').loading).toBe(true);

      await searchDelay();

      expect(service.search).toHaveBeenCalledWith({ q: 'dupont', kind: 'client', from: undefined, size: TRASH_PAGE_SIZE });
      expect(service.search).toHaveBeenCalledWith({ q: 'dupont', kind: 'dossier', from: undefined, size: TRASH_PAGE_SIZE });
      expect(rows('assure')).toEqual(['a9']);
      expect(rows('dossier')).toEqual(['d9']);
      expect(group('assure').loading).toBe(false);
      expect(store.hasFilters()).toBe(true);
    });

    it('un type choisi ne cherche que ce type et n’affiche que son groupe', async () => {
      store.setKind('dossier');
      await searchDelay();

      expect(service.search).toHaveBeenCalledOnce();
      expect(store.visibleGroups().map((g) => g.kind)).toEqual(['dossier']);
    });

    it('une période limite la recherche aux suppressions récentes', async () => {
      store.setPeriod(7);
      await searchDelay();

      expect(service.search.mock.calls[0][0].from).toEqual(expect.any(Number));
    });

    it('service indisponible : filtre localement les tranches chargées et le signale', async () => {
      service.search.mockReturnValue(throwError(() => new Error('down')));
      store.setQuery('dupont');
      await searchDelay();

      expect(store.searchUnavailable()).toBe(true);
      expect(rows('assure')).toEqual(['a1']);
      expect(rows('dossier')).toEqual([]);
    });

    it('demande plus de résultats en fin de défilement quand la page de recherche est pleine', async () => {
      service.search.mockImplementation(({ kind, size }: { kind: string; size: number }) =>
        of(Array.from({ length: kind === 'client' ? size : 1 }, (_, i) => ({ kind, id: `${kind}-${i}` }))),
      );
      store.setQuery('jean');
      await searchDelay();
      service.search.mockClear();

      store.loadMore('assure');
      store.loadMore('assure');
      await searchDelay();

      expect(service.search).toHaveBeenCalledWith(expect.objectContaining({ kind: 'client', size: 2 * TRASH_PAGE_SIZE }));
      expect(group('assure').loadingMore).toBe(false);

      // Les dossiers trouvés tiennent sur une page : rien de plus à demander.
      service.search.mockClear();
      store.loadMore('dossier');
      await searchDelay();
      expect(service.search).not.toHaveBeenCalled();
    });

    it('effacer les filtres revient aux tranches Firestore', async () => {
      store.setQuery('dupont');
      await searchDelay();
      store.clearFilters();
      await searchDelay();

      expect(store.hasFilters()).toBe(false);
      expect(rows('assure')).toEqual(['a1']);
    });
  });

  describe('actions', () => {
    it('restaure un client, puis referme la confirmation et confirme', () => {
      store.setConfirming('a1');
      store.restore(row('assure', 'a1'));

      expect(service.restore).toHaveBeenCalledExactlyOnceWith('assure', 'a1');
      expect(store.notice()?.text).toBe('Client restauré.');
      expect(store.confirming()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('restaure un dossier', () => {
      store.restore(row('dossier', 'd1'));

      expect(store.notice()?.text).toBe('Dossier restauré.');
    });

    it('supprime définitivement', () => {
      store.deleteForever(row('dossier', 'd1'));

      expect(service.deleteForever).toHaveBeenCalledExactlyOnceWith('dossier', 'd1');
      expect(store.notice()?.text).toBe('Supprimé définitivement.');
    });

    it('affiche le refus du serveur', () => {
      service.deleteForever.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Dossier protégé.' })));
      store.setConfirming('d1');
      store.deleteForever(row('dossier', 'd1'));

      expect(store.notice()?.text).toBe('Dossier protégé.');
      expect(store.confirming()).toBeNull();
      expect(store.busy()).toBe(false);
    });

    it('ignore une seconde action pendant la première', () => {
      service.restore.mockReturnValueOnce(new Subject());
      store.restore(row('assure', 'a1'));
      store.deleteForever(row('assure', 'a1'));

      expect(store.busy()).toBe(true);
      expect(service.deleteForever).toHaveBeenCalledOnce(); // l'Observable est créé, mais jamais souscrit
      expect(store.notice()).toBeNull();
    });
  });
});
