import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dossier, DossierStatus, Offer } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { COMPARISON_STRUCTURE } from '../components/comparison-tab/comparison-tab.structure';
import { ComparisonService } from '../services/comparison.service';
import { DossiersService } from '../services/dossiers.service';
import { PricingService } from '../services/pricing.service';
import { ComparisonStore } from './comparison.store';
import { DossierStore } from './dossier.store';

const offer = (id: string, extra: Partial<Offer> = {}) => ({ id, source: 'manual', score: 50, ...extra }) as Offer;

describe('ComparisonStore', () => {
  let offers$: BehaviorSubject<Offer[]>;
  let pricing: { watchOffers: ReturnType<typeof vi.fn> };
  let service: { decide: ReturnType<typeof vi.fn> };
  let dossiers: { changeStatus: ReturnType<typeof vi.fn> };
  let dossierStore: {
    selectedId: ReturnType<typeof signal<string | null>>;
    dossier: ReturnType<typeof signal<Dossier | null>>;
    insurerNames: ReturnType<typeof signal<Map<string, string>>>;
  };
  let store: InstanceType<typeof ComparisonStore>;

  const withStatus = (status: DossierStatus) => dossierStore.dossier.set({ id: 'd1', status } as Dossier);

  beforeEach(() => {
    offers$ = new BehaviorSubject<Offer[]>([]);
    pricing = { watchOffers: vi.fn(() => offers$) };
    service = { decide: vi.fn(() => of({ status: 'decision' })) };
    dossiers = { changeStatus: vi.fn(() => of({ status: 'comparaison' })) };
    dossierStore = {
      selectedId: signal<string | null>('d1'),
      dossier: signal<Dossier | null>({ id: 'd1', status: 'comparaison' } as Dossier),
      insurerNames: signal(new Map([['alpha', 'Alpha Assurances'], ['beta', 'Beta']])),
    };
    TestBed.configureTestingModule({
      providers: [
        ComparisonStore,
        { provide: PricingService, useValue: pricing },
        { provide: ComparisonService, useValue: service },
        { provide: DossiersService, useValue: dossiers },
        { provide: AuthStore, useValue: { cabinetId: signal('c1') } },
        { provide: DossierStore, useValue: dossierStore },
      ],
    });
    store = TestBed.inject(ComparisonStore);
    TestBed.tick();
  });

  describe('offres', () => {
    it('suit les offres du dossier sélectionné', () => {
      expect(pricing.watchOffers).toHaveBeenCalledWith('c1', 'd1');
      expect(store.loaded()).toBe(true);
    });

    it('classe les colonnes par score décroissant, une offre sans score en dernier, avec le nom de l’assureur', () => {
      offers$.next([offer('gamma', { score: undefined }), offer('alpha', { score: 40 }), offer('beta', { score: 90 })]);

      expect(store.columns().map((c) => [c.insurerId, c.insurerName])).toEqual([
        ['beta', 'Beta'],
        ['alpha', 'Alpha Assurances'],
        ['gamma', 'gamma'],
      ]);
    });

    it("écarte du comparatif les tarifs lus par l'extension pas encore vérifiés, et les liste à part", () => {
      offers$.next([offer('alpha', { source: 'auto', review: 'pending' }), offer('beta', { source: 'auto', review: 'validated' })]);

      expect(store.columns().map((c) => c.insurerId)).toEqual(['beta']);
      expect(store.toReviewNames()).toEqual(['Alpha Assurances']);
    });

    it('liste les offres à refaire', () => {
      offers$.next([offer('alpha', { stale: true }), offer('beta')]);

      expect(store.staleNames()).toEqual(['Alpha Assurances']);
    });

    it('vide les offres et repart en chargement quand un autre dossier est sélectionné', () => {
      offers$.next([offer('alpha')]);
      const next$ = new Subject<Offer[]>();
      pricing.watchOffers.mockReturnValueOnce(next$);
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      expect(store.offers()).toEqual([]);
      expect(store.loaded()).toBe(false);
      expect(pricing.watchOffers).toHaveBeenLastCalledWith('c1', 'd2');
    });

    it("une écoute refusée affiche l'erreur et marque le chargement terminé", () => {
      pricing.watchOffers.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })));
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });

    it("sans dossier sélectionné, n'écoute rien", () => {
      pricing.watchOffers.mockClear();
      dossierStore.selectedId.set(null);
      TestBed.tick();

      expect(pricing.watchOffers).not.toHaveBeenCalled();
    });
  });

  describe('décision', () => {
    it.each<[DossierStatus, boolean]>([
      ['besoin_valide', false],
      ['tarification', true],
      ['comparaison', true],
      ['decision', true],
      ['proposition_envoyee', false],
    ])('statut %s : offre retenable = %s', (status, expected) => {
      withStatus(status);

      expect(store.canDecide()).toBe(expected);
    });

    it("on ne peut revenir au comparatif qu'en « Décision »", () => {
      expect(store.canReopen()).toBe(false);
      withStatus('decision');
      expect(store.canReopen()).toBe(true);
    });

    it("retient l'offre et confirme", () => {
      store.decide({ insurerId: 'alpha', justification: 'Meilleur prix' });

      expect(service.decide).toHaveBeenCalledExactlyOnceWith('d1', 'alpha', 'Meilleur prix');
      expect(store.successMessage()).toBe(COMPARISON_STRUCTURE.decisionSaved);
      expect(store.busy()).toBe(false);
    });

    it('ignore un second clic pendant la décision en cours', () => {
      const pending = new Subject<{ status: DossierStatus }>();
      service.decide.mockReturnValueOnce(pending);
      store.decide({ insurerId: 'alpha', justification: 'x' });
      store.decide({ insurerId: 'beta', justification: 'y' });

      expect(store.busy()).toBe(true);
      expect(service.decide).toHaveBeenCalledOnce();
    });

    it('affiche le refus du serveur', () => {
      service.decide.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Offre périmée.' })));
      store.decide({ insurerId: 'alpha', justification: 'x' });

      expect(store.error()).toBe('Offre périmée.');
      expect(store.busy()).toBe(false);
    });

    it('sans dossier sélectionné, ne décide rien', () => {
      dossierStore.selectedId.set(null);
      store.decide({ insurerId: 'alpha', justification: 'x' });

      expect(service.decide).not.toHaveBeenCalled();
    });

    it('annule le choix : le dossier revient en « Comparaison »', () => {
      store.reopen();

      expect(dossiers.changeStatus).toHaveBeenCalledExactlyOnceWith('d1', 'comparaison');
      expect(store.successMessage()).toContain('Retour au comparatif');
    });

    it("affiche l'échec du retour au comparatif", () => {
      dossiers.changeStatus.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Refusé.' })));
      store.reopen();

      expect(store.error()).toBe('Refusé.');
      expect(store.busy()).toBe(false);
    });
  });

  it("clearSuccess n'efface que la confirmation, clearMessages efface aussi l'erreur", () => {
    store.decide({ insurerId: 'alpha', justification: 'x' });
    store.clearSuccess();
    expect(store.successMessage()).toBeNull();

    service.decide.mockReturnValueOnce(throwError(() => ({ code: 'functions/aborted', message: 'Erreur.' })));
    store.decide({ insurerId: 'alpha', justification: 'x' });
    store.clearSuccess();
    expect(store.error()).toBe('Erreur.');

    store.clearMessages();
    expect(store.error()).toBeNull();
  });
});
