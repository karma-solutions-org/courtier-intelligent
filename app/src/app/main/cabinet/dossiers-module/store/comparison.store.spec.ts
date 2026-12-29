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
    it('doit suivre les offres du dossier sélectionné', () => {
      // alors
      expect(pricing.watchOffers).toHaveBeenCalledWith('c1', 'd1');
      expect(store.loaded()).toBe(true);
    });

    it('doit classer les colonnes par score décroissant, une offre sans score en dernier, avec le nom de l’assureur', () => {
      // quand
      offers$.next([offer('gamma', { score: undefined }), offer('alpha', { score: 40 }), offer('beta', { score: 90 })]);

      // alors
      expect(store.columns().map((c) => [c.insurerId, c.insurerName])).toEqual([
        ['beta', 'Beta'],
        ['alpha', 'Alpha Assurances'],
        ['gamma', 'gamma'],
      ]);
    });

    it("doit écarter du comparatif les tarifs lus par l'extension pas encore vérifiés, et les lister à part", () => {
      // quand
      offers$.next([offer('alpha', { source: 'auto', review: 'pending' }), offer('beta', { source: 'auto', review: 'validated' })]);

      // alors
      expect(store.columns().map((c) => c.insurerId)).toEqual(['beta']);
      expect(store.toReviewNames()).toEqual(['Alpha Assurances']);
    });

    it('doit lister les offres à refaire', () => {
      // quand
      offers$.next([offer('alpha', { stale: true }), offer('beta')]);

      // alors
      expect(store.staleNames()).toEqual(['Alpha Assurances']);
    });

    it('doit vider les offres et repartir en chargement quand un autre dossier est sélectionné', () => {
      // étant donné
      offers$.next([offer('alpha')]);
      const next$ = new Subject<Offer[]>();
      pricing.watchOffers.mockReturnValueOnce(next$);

      // quand
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      // alors
      expect(store.offers()).toEqual([]);
      expect(store.loaded()).toBe(false);
      expect(pricing.watchOffers).toHaveBeenLastCalledWith('c1', 'd2');
    });

    it("doit afficher l'erreur et marquer le chargement terminé quand l'écoute est refusée", () => {
      // étant donné
      pricing.watchOffers.mockReturnValueOnce(throwError(() => ({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })));

      // quand
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      // alors
      expect(store.error()).toContain('droits');
      expect(store.loaded()).toBe(true);
    });

    it("doit ne rien écouter quand aucun dossier n'est sélectionné", () => {
      // étant donné
      pricing.watchOffers.mockClear();

      // quand
      dossierStore.selectedId.set(null);
      TestBed.tick();

      // alors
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
    ])('doit rendre une offre retenable au statut %s : %s', (status, expected) => {
      // étant donné
      withStatus(status);

      // alors
      expect(store.canDecide()).toBe(expected);
    });

    it("doit interdire de revenir au comparatif hors « Décision »", () => {
      // alors
      expect(store.canReopen()).toBe(false);
    });

    it("doit permettre de revenir au comparatif en « Décision »", () => {
      // étant donné
      withStatus('decision');

      // alors
      expect(store.canReopen()).toBe(true);
    });

    it("doit retenir l'offre et confirmer quand le courtier décide", () => {
      // quand
      store.decide({ insurerId: 'alpha', justification: 'Meilleur prix' });

      // alors
      expect(service.decide).toHaveBeenCalledExactlyOnceWith('d1', 'alpha', 'Meilleur prix');
      expect(store.successMessage()).toBe(COMPARISON_STRUCTURE.decisionSaved);
      expect(store.busy()).toBe(false);
    });

    it('doit ignorer un second clic pendant la décision en cours', () => {
      // étant donné
      const pending = new Subject<{ status: DossierStatus }>();
      service.decide.mockReturnValueOnce(pending);

      // quand
      store.decide({ insurerId: 'alpha', justification: 'x' });
      store.decide({ insurerId: 'beta', justification: 'y' });

      // alors
      expect(store.busy()).toBe(true);
      expect(service.decide).toHaveBeenCalledOnce();
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.decide.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Offre périmée.' })));

      // quand
      store.decide({ insurerId: 'alpha', justification: 'x' });

      // alors
      expect(store.error()).toBe('Offre périmée.');
      expect(store.busy()).toBe(false);
    });

    it("doit ne rien décider quand aucun dossier n'est sélectionné", () => {
      // étant donné
      dossierStore.selectedId.set(null);

      // quand
      store.decide({ insurerId: 'alpha', justification: 'x' });

      // alors
      expect(service.decide).not.toHaveBeenCalled();
    });

    it('doit ramener le dossier en « Comparaison » quand le courtier annule son choix', () => {
      // quand
      store.reopen();

      // alors
      expect(dossiers.changeStatus).toHaveBeenCalledExactlyOnceWith('d1', 'comparaison');
      expect(store.successMessage()).toContain('Retour au comparatif');
    });

    it("doit afficher l'échec du retour au comparatif", () => {
      // étant donné
      dossiers.changeStatus.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Refusé.' })));

      // quand
      store.reopen();

      // alors
      expect(store.error()).toBe('Refusé.');
      expect(store.busy()).toBe(false);
    });
  });

  it("doit n'effacer que la confirmation avec clearSuccess, et aussi l'erreur avec clearMessages", () => {
    // quand
    store.decide({ insurerId: 'alpha', justification: 'x' });
    store.clearSuccess();
    // alors
    expect(store.successMessage()).toBeNull();

    // quand
    service.decide.mockReturnValueOnce(throwError(() => ({ code: 'functions/aborted', message: 'Erreur.' })));
    store.decide({ insurerId: 'alpha', justification: 'x' });
    store.clearSuccess();
    // alors
    expect(store.error()).toBe('Erreur.');

    // quand
    store.clearMessages();
    // alors
    expect(store.error()).toBeNull();
  });
});
