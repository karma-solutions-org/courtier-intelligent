import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Assure, Cabinet, Dossier, Member, Product } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { CabinetStatusStore } from '../../../commons/main-module/store/cabinet-status.store';
import { AssuresService } from '../../assures-module/services/assures.service';
import { DossiersService } from '../services/dossiers.service';
import { DossiersStore, PAGE_SIZE } from './dossiers.store';

const dossier = (id: string, extra: Partial<Dossier> = {}) =>
  ({ id, reference: `2026-${id}`, assureId: 'a1', productId: 'auto', assignedTo: 'u1', status: 'brouillon', ...extra }) as Dossier;
const assure = (id: string, firstName: string, lastName: string) => ({ id, type: 'particulier', firstName, lastName }) as Assure;
const member = (id: string, extra: Partial<Member> = {}) => ({ id, displayName: `Membre ${id}`, email: `${id}@test.fr`, status: 'active', ...extra }) as Member;
const product = (id: string, active = true) => ({ id, name: id, active }) as Product;

describe('DossiersStore', () => {
  let page$: BehaviorSubject<{ dossiers: Dossier[]; hasMore: boolean }>;
  let service: {
    watchDossiersPage: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    watchDossiersByIds: ReturnType<typeof vi.fn>;
    watchMembers: ReturnType<typeof vi.fn>;
    watchProducts: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let assures: Assure[];
  let cabinet: ReturnType<typeof signal<Cabinet | null>>;
  let cabinetId: ReturnType<typeof signal<string | null>>;
  let store: InstanceType<typeof DossiersStore>;

  /** Laisse passer le délai de la recherche (300 ms après le dernier changement). */
  const searchDelay = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(300);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    page$ = new BehaviorSubject<{ dossiers: Dossier[]; hasMore: boolean }>({ dossiers: [dossier('d1'), dossier('d2', { assignedTo: 'u2', assureId: 'a2' })], hasMore: true });
    assures = [assure('a1', 'Jean', 'Dupont'), assure('a2', 'Marie', 'Curie')];
    service = {
      watchDossiersPage: vi.fn(() => page$),
      search: vi.fn(() => of(['d9'])),
      watchDossiersByIds: vi.fn((_c: string, ids: string[]) => of(ids.map((id) => dossier(id)))),
      watchMembers: vi.fn(() => of([member('u1'), member('u2', { status: 'disabled' }), member('u3', { displayName: '', email: '' })])),
      watchProducts: vi.fn(() => of([product('auto'), product('mrh'), product('ancien', false)])),
      create: vi.fn(() => of({ dossierId: 'new', reference: '2026-new' })),
    };
    cabinet = signal<Cabinet | null>(null);
    cabinetId = signal<string | null>('c1');
    TestBed.configureTestingModule({
      providers: [
        DossiersStore,
        { provide: DossiersService, useValue: service },
        { provide: AssuresService, useValue: { watchAssures: () => of(assures) } },
        { provide: AuthStore, useValue: { cabinetId, user: signal({ uid: 'u1' }) } },
        { provide: CabinetStatusStore, useValue: { cabinet } },
      ],
    });
    store = TestBed.inject(DossiersStore);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  describe('chargement', () => {
    it('lit la première tranche de dossiers, les assurés, les membres et les produits du cabinet', () => {
      expect(service.watchDossiersPage).toHaveBeenCalledExactlyOnceWith('c1', PAGE_SIZE);
      expect(store.dossiers()).toHaveLength(2);
      expect(store.hasMore()).toBe(true);
      expect(store.loaded()).toBe(true);
      expect(store.assures()).toHaveLength(2);
      expect(store.members()).toHaveLength(3);
      expect(store.products()).toHaveLength(3);
    });

    it("une tranche refusée affiche l'erreur et marque le chargement terminé", () => {
      page$.error({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });

      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });

    it("sans cabinet, n'écoute rien", () => {
      service.watchDossiersPage.mockClear();
      cabinetId.set(null);
      TestBed.tick();

      expect(service.watchDossiersPage).not.toHaveBeenCalled();
    });
  });

  describe('défilement infini (Firestore)', () => {
    beforeEach(async () => {
      // Aucun filtre : pas de recherche, la liste affiche la tranche Firestore.
      store.setFilter({ mine: false });
      await searchDelay();
    });

    it('demande une tranche de plus à la fin du défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      const next$ = new Subject<{ dossiers: Dossier[]; hasMore: boolean }>();
      service.watchDossiersPage.mockReturnValueOnce(next$);
      store.loadMore();
      store.loadMore();
      TestBed.tick();

      expect(store.limit()).toBe(2 * PAGE_SIZE);
      expect(store.loadingMore()).toBe(true);
      expect(service.watchDossiersPage).toHaveBeenLastCalledWith('c1', 2 * PAGE_SIZE);

      next$.next({ dossiers: [dossier('d1')], hasMore: false });
      expect(store.loadingMore()).toBe(false);
      expect(store.canLoadMore()).toBe(false);
    });

    it('ne demande rien quand Firestore n’a plus de dossiers', () => {
      page$.next({ dossiers: [dossier('d1')], hasMore: false });
      store.loadMore();

      expect(store.limit()).toBe(PAGE_SIZE);
    });
  });

  describe('recherche (Elasticsearch)', () => {
    it('cherche « Mes dossiers » au démarrage : résultats en direct, puis les dossiers chargés pas encore indexés', async () => {
      await searchDelay();

      expect(service.search).toHaveBeenCalledExactlyOnceWith({
        q: '',
        size: PAGE_SIZE,
        status: '',
        productId: '',
        assignedTo: 'u1',
      });
      expect(service.watchDossiersByIds).toHaveBeenCalledWith('c1', ['d9']);
      expect(store.filtered().map((d) => d.id)).toEqual(['d9', 'd1']);
      expect(store.total()).toBe(2);
      expect(store.searching()).toBe(false);
    });

    it('attend la fin de la frappe : une seule recherche pour plusieurs changements rapprochés', async () => {
      await searchDelay();
      service.search.mockClear();

      store.setFilter({ query: 'Dup' });
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(100);
      store.setFilter({ query: 'Dupont' });
      await searchDelay();

      expect(service.search).toHaveBeenCalledOnce();
      expect(service.search.mock.calls[0][0].q).toBe('Dupont');
    });

    it('des espaces ajoutés autour du texte ne relancent pas la recherche', async () => {
      store.setFilter({ query: 'Dupont' });
      await searchDelay();
      service.search.mockClear();

      store.setFilter({ query: ' Dupont ' });
      await searchDelay();

      expect(service.search).not.toHaveBeenCalled();
    });

    it('filtre par courtier quand « Mes dossiers » est décoché', async () => {
      store.setFilter({ mine: false, assignedTo: 'u2', status: 'complet' });
      await searchDelay();

      expect(service.search).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: 'u2', status: 'complet' }));
    });

    it('service indisponible : repli sur les dossiers chargés, filtrés localement (nom du client compris)', async () => {
      service.search.mockReturnValue(throwError(() => new Error('down')));
      store.setFilter({ mine: false, query: 'curie' });
      await searchDelay();

      expect(store.searchUnavailable()).toBe(true);
      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((d) => d.id)).toEqual(['d2']);
    });

    it('pagine les résultats : une page pleine laisse supposer une suite, demandée à la fin du défilement', async () => {
      service.search.mockReturnValue(of(Array.from({ length: PAGE_SIZE }, (_, i) => `r${i}`)));
      await searchDelay();

      expect(store.canLoadMore()).toBe(true);

      store.loadMore();
      expect(store.searchLimit()).toBe(2 * PAGE_SIZE);
      expect(store.loadingMore()).toBe(true);

      await searchDelay();
      expect(service.search).toHaveBeenLastCalledWith(expect.objectContaining({ size: 2 * PAGE_SIZE }));
      expect(store.loadingMore()).toBe(false);
    });

    it('un nouveau filtre repart de la première page de résultats', async () => {
      service.search.mockReturnValue(of(Array.from({ length: PAGE_SIZE }, (_, i) => `r${i}`)));
      await searchDelay();
      store.loadMore();

      store.setFilter({ productId: 'mrh' });
      expect(store.searchLimit()).toBe(PAGE_SIZE);

      store.loadMore();
      store.resetFilter();
      expect(store.filter().mine).toBe(true);
      expect(store.searchLimit()).toBe(PAGE_SIZE);
    });

    it('sans filtre, la recherche est abandonnée et la liste revient à la tranche Firestore', async () => {
      await searchDelay();
      store.setFilter({ mine: false });
      await searchDelay();

      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((d) => d.id)).toEqual(['d1', 'd2']);
    });
  });

  describe('données de référence', () => {
    it('nomme les membres (nom, sinon email, sinon identifiant) et ne propose que les actifs', () => {
      expect(store.memberNames().get('u1')).toBe('Membre u1');
      expect(store.memberNames().get('u3')).toBe('u3');
      expect(store.activeMembers().map((m) => m.id)).toEqual(['u1', 'u3']);
    });

    it('produits proposés : actifs au catalogue, puis restreints à ceux activés par le cabinet', () => {
      expect(store.availableProducts().map((p) => p.id)).toEqual(['auto', 'mrh']);

      cabinet.set({ enabledProducts: ['mrh'] } as Cabinet);
      expect(store.availableProducts().map((p) => p.id)).toEqual(['mrh']);
    });

    it("nomme l'assuré d'un dossier, « — » s'il est inconnu", () => {
      expect(store.assureName('a1')).toBe('Jean Dupont');
      expect(store.assureName('inconnu')).toBe('—');
    });

    it("propose au plus 8 assurés à l'étape 1, filtrés par la recherche", () => {
      assures.push(...Array.from({ length: 10 }, (_, i) => assure(`x${i}`, 'Paul', `Martin${i}`)));
      cabinetId.set('c2');
      TestBed.tick();

      expect(store.assureResults()).toHaveLength(8);

      store.setAssureQuery('curie');
      expect(store.assureResults().map((a) => a.id)).toEqual(['a2']);
    });
  });

  describe('création', () => {
    it('crée le dossier et retient son identifiant pour y naviguer', () => {
      store.create({ assureId: 'a1', productId: 'auto' });

      expect(service.create).toHaveBeenCalledExactlyOnceWith('a1', 'auto');
      expect(store.createdId()).toBe('new');
      expect(store.isFulfilled()).toBe(true);

      store.resetStatus();
      expect(store.createdId()).toBeNull();
      expect(store.requestStatus()).toBe('idle');
    });

    it('ignore un double clic pendant la création', () => {
      service.create.mockReturnValueOnce(new Subject());
      store.create({ assureId: 'a1', productId: 'auto' });
      store.create({ assureId: 'a1', productId: 'auto' });

      expect(service.create).toHaveBeenCalledOnce();
      expect(store.isPending()).toBe(true);
    });

    it('affiche le refus du serveur', () => {
      service.create.mockReturnValueOnce(throwError(() => ({ code: 'functions/resource-exhausted', message: 'Quota atteint.' })));
      store.create({ assureId: 'a1', productId: 'auto' });

      expect(store.error()).toBeTruthy();
      expect(store.createdId()).toBeNull();
    });
  });
});
