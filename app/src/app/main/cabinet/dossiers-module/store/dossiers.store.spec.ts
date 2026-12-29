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
    it('doit lire la première tranche de dossiers, les assurés, les membres et les produits du cabinet', () => {
      // alors
      expect(service.watchDossiersPage).toHaveBeenCalledExactlyOnceWith('c1', PAGE_SIZE);
      expect(store.dossiers()).toHaveLength(2);
      expect(store.hasMore()).toBe(true);
      expect(store.loaded()).toBe(true);
      expect(store.assures()).toHaveLength(2);
      expect(store.members()).toHaveLength(3);
      expect(store.products()).toHaveLength(3);
    });

    it("doit afficher l'erreur et marquer le chargement terminé quand une tranche est refusée", () => {
      // quand
      page$.error({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });

      // alors
      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });

    it("doit ne rien écouter quand il n'y a pas de cabinet", () => {
      // étant donné
      service.watchDossiersPage.mockClear();

      // quand
      cabinetId.set(null);
      TestBed.tick();

      // alors
      expect(service.watchDossiersPage).not.toHaveBeenCalled();
    });
  });

  describe('étant donné une liste sans filtre (défilement infini sur la tranche Firestore)', () => {
    beforeEach(async () => {
      // Aucun filtre : pas de recherche, la liste affiche la tranche Firestore.
      store.setFilter({ mine: false });
      await searchDelay();
    });

    it('doit demander une tranche de plus à la fin du défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      // étant donné
      const next$ = new Subject<{ dossiers: Dossier[]; hasMore: boolean }>();
      service.watchDossiersPage.mockReturnValueOnce(next$);

      // quand
      store.loadMore();
      store.loadMore();
      TestBed.tick();

      // alors
      expect(store.limit()).toBe(2 * PAGE_SIZE);
      expect(store.loadingMore()).toBe(true);
      expect(service.watchDossiersPage).toHaveBeenLastCalledWith('c1', 2 * PAGE_SIZE);

      // quand
      next$.next({ dossiers: [dossier('d1')], hasMore: false });
      // alors
      expect(store.loadingMore()).toBe(false);
      expect(store.canLoadMore()).toBe(false);
    });

    it('doit ne rien demander quand Firestore n’a plus de dossiers', () => {
      // étant donné
      page$.next({ dossiers: [dossier('d1')], hasMore: false });

      // quand
      store.loadMore();

      // alors
      expect(store.limit()).toBe(PAGE_SIZE);
    });
  });

  describe('recherche (Elasticsearch)', () => {
    it('doit chercher « Mes dossiers » au démarrage : résultats en direct, puis les dossiers chargés pas encore indexés', async () => {
      // quand
      await searchDelay();

      // alors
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

    it('doit attendre la fin de la frappe : une seule recherche pour plusieurs changements rapprochés', async () => {
      // étant donné
      await searchDelay();
      service.search.mockClear();

      // quand
      store.setFilter({ query: 'Dup' });
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(100);
      store.setFilter({ query: 'Dupont' });
      await searchDelay();

      // alors
      expect(service.search).toHaveBeenCalledOnce();
      expect(service.search.mock.calls[0][0].q).toBe('Dupont');
    });

    it('doit ne pas relancer la recherche quand des espaces sont ajoutés autour du texte', async () => {
      // étant donné
      store.setFilter({ query: 'Dupont' });
      await searchDelay();
      service.search.mockClear();

      // quand
      store.setFilter({ query: ' Dupont ' });
      await searchDelay();

      // alors
      expect(service.search).not.toHaveBeenCalled();
    });

    it('doit filtrer par courtier quand « Mes dossiers » est décoché', async () => {
      // quand
      store.setFilter({ mine: false, assignedTo: 'u2', status: 'complet' });
      await searchDelay();

      // alors
      expect(service.search).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: 'u2', status: 'complet' }));
    });

    it('doit se replier sur les dossiers chargés, filtrés localement (nom du client compris), quand le service est indisponible', async () => {
      // étant donné
      service.search.mockReturnValue(throwError(() => new Error('down')));

      // quand
      store.setFilter({ mine: false, query: 'curie' });
      await searchDelay();

      // alors
      expect(store.searchUnavailable()).toBe(true);
      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((d) => d.id)).toEqual(['d2']);
    });

    it('doit paginer les résultats : une page pleine laisse supposer une suite, demandée à la fin du défilement', async () => {
      // étant donné
      service.search.mockReturnValue(of(Array.from({ length: PAGE_SIZE }, (_, i) => `r${i}`)));
      await searchDelay();

      // alors
      expect(store.canLoadMore()).toBe(true);

      // quand
      store.loadMore();
      // alors
      expect(store.searchLimit()).toBe(2 * PAGE_SIZE);
      expect(store.loadingMore()).toBe(true);

      // quand
      await searchDelay();
      // alors
      expect(service.search).toHaveBeenLastCalledWith(expect.objectContaining({ size: 2 * PAGE_SIZE }));
      expect(store.loadingMore()).toBe(false);
    });

    it('doit repartir de la première page de résultats quand le filtre change', async () => {
      // étant donné
      service.search.mockReturnValue(of(Array.from({ length: PAGE_SIZE }, (_, i) => `r${i}`)));
      await searchDelay();
      store.loadMore();

      // quand
      store.setFilter({ productId: 'mrh' });
      // alors
      expect(store.searchLimit()).toBe(PAGE_SIZE);

      // quand
      store.loadMore();
      store.resetFilter();
      // alors
      expect(store.filter().mine).toBe(true);
      expect(store.searchLimit()).toBe(PAGE_SIZE);
    });

    it('doit abandonner la recherche et revenir à la tranche Firestore quand il n’y a plus de filtre', async () => {
      // étant donné
      await searchDelay();

      // quand
      store.setFilter({ mine: false });
      await searchDelay();

      // alors
      expect(store.searchResults()).toBeNull();
      expect(store.filtered().map((d) => d.id)).toEqual(['d1', 'd2']);
    });
  });

  describe('données de référence', () => {
    it('doit nommer les membres (nom, sinon email, sinon identifiant) et ne proposer que les actifs', () => {
      // alors
      expect(store.memberNames().get('u1')).toBe('Membre u1');
      expect(store.memberNames().get('u3')).toBe('u3');
      expect(store.activeMembers().map((m) => m.id)).toEqual(['u1', 'u3']);
    });

    it('doit proposer les produits actifs au catalogue', () => {
      // alors
      expect(store.availableProducts().map((p) => p.id)).toEqual(['auto', 'mrh']);
    });

    it('doit restreindre les produits proposés à ceux activés par le cabinet', () => {
      // quand
      cabinet.set({ enabledProducts: ['mrh'] } as Cabinet);

      // alors
      expect(store.availableProducts().map((p) => p.id)).toEqual(['mrh']);
    });

    it("doit nommer l'assuré d'un dossier, « — » s'il est inconnu", () => {
      // alors
      expect(store.assureName('a1')).toBe('Jean Dupont');
      expect(store.assureName('inconnu')).toBe('—');
    });

    it("doit proposer au plus 8 assurés à l'étape 1, filtrés par la recherche", () => {
      // étant donné
      assures.push(...Array.from({ length: 10 }, (_, i) => assure(`x${i}`, 'Paul', `Martin${i}`)));
      cabinetId.set('c2');
      TestBed.tick();

      // alors
      expect(store.assureResults()).toHaveLength(8);

      // quand
      store.setAssureQuery('curie');
      // alors
      expect(store.assureResults().map((a) => a.id)).toEqual(['a2']);
    });
  });

  describe('création', () => {
    it('doit créer le dossier et retenir son identifiant pour y naviguer', () => {
      // quand
      store.create({ assureId: 'a1', productId: 'auto' });

      // alors
      expect(service.create).toHaveBeenCalledExactlyOnceWith('a1', 'auto');
      expect(store.createdId()).toBe('new');
      expect(store.isFulfilled()).toBe(true);

      // quand
      store.resetStatus();
      // alors
      expect(store.createdId()).toBeNull();
      expect(store.requestStatus()).toBe('idle');
    });

    it('doit ignorer un double clic pendant la création', () => {
      // étant donné
      service.create.mockReturnValueOnce(new Subject());

      // quand
      store.create({ assureId: 'a1', productId: 'auto' });
      store.create({ assureId: 'a1', productId: 'auto' });

      // alors
      expect(service.create).toHaveBeenCalledOnce();
      expect(store.isPending()).toBe(true);
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.create.mockReturnValueOnce(throwError(() => ({ code: 'functions/resource-exhausted', message: 'Quota atteint.' })));

      // quand
      store.create({ assureId: 'a1', productId: 'auto' });

      // alors
      expect(store.error()).toBeTruthy();
      expect(store.createdId()).toBeNull();
    });
  });
});
