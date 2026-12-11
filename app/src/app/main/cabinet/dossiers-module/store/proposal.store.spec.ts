import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dossier, Offer } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { PROPOSAL_STRUCTURE } from '../components/proposal-tab/proposal-tab.structure';
import { PricingService } from '../services/pricing.service';
import { ProposalService } from '../services/proposal.service';
import { DossierStore } from './dossier.store';
import { ProposalStore } from './proposal.store';

const offer = (id: string, extra: Partial<Offer> = {}) => ({ id, premiumAnnual: 100, ...extra }) as unknown as Offer;
const snapshot = (insurerId: string, premiumAnnual: number) => ({ insurerId, premiumAnnual }) as unknown as Offer;

describe('ProposalStore', () => {
  let offers$: BehaviorSubject<Offer[]>;
  let pricing: { watchOffers: ReturnType<typeof vi.fn> };
  let service: { send: ReturnType<typeof vi.fn>; recordAnswer: ReturnType<typeof vi.fn> };
  let dossierStore: { selectedId: ReturnType<typeof signal<string | null>>; dossier: ReturnType<typeof signal<Dossier | null>> };
  let store: InstanceType<typeof ProposalStore>;

  const decided = (extra: Partial<Dossier> = {}) =>
    dossierStore.dossier.set({ id: 'd1', status: 'decision', decision: { insurerId: 'alpha' }, ...extra } as unknown as Dossier);

  beforeEach(() => {
    offers$ = new BehaviorSubject<Offer[]>([offer('alpha'), offer('beta')]);
    pricing = { watchOffers: vi.fn(() => offers$) };
    service = {
      send: vi.fn(() => of({ status: 'proposition_envoyee' })),
      recordAnswer: vi.fn(() => of({ status: 'souscrit' })),
    };
    dossierStore = { selectedId: signal<string | null>('d1'), dossier: signal<Dossier | null>(null) };
    TestBed.configureTestingModule({
      providers: [
        ProposalStore,
        { provide: PricingService, useValue: pricing },
        { provide: ProposalService, useValue: service },
        { provide: AuthStore, useValue: { cabinetId: signal('c1') } },
        { provide: DossierStore, useValue: dossierStore },
      ],
    });
    store = TestBed.inject(ProposalStore);
    TestBed.tick();
  });

  describe('offre retenue', () => {
    it('aucune tant que le dossier n’a pas de décision', () => {
      expect(store.chosenOffer()).toBeNull();
      expect(store.chosenOfferStale()).toBe(false);
    });

    it("à défaut de copie figée, l'offre actuelle de l'assureur retenu", () => {
      decided();

      expect(store.chosenOffer()).toEqual(offer('alpha'));
    });

    it('la copie de la décision prime sur l’offre vivante, celle de la proposition sur celle de la décision', () => {
      decided({ decision: { insurerId: 'alpha', offerSnapshot: snapshot('alpha', 300) } } as unknown as Partial<Dossier>);
      expect(store.chosenOffer()).toEqual(snapshot('alpha', 300));

      decided({
        decision: { insurerId: 'alpha', offerSnapshot: snapshot('alpha', 300) },
        proposal: { offerSnapshot: snapshot('alpha', 280) },
      } as unknown as Partial<Dossier>);
      expect(store.chosenOffer()).toEqual(snapshot('alpha', 280));
    });

    it("ignore une copie d'un autre assureur (choix changé depuis)", () => {
      decided({ decision: { insurerId: 'beta', offerSnapshot: snapshot('alpha', 300) } } as unknown as Partial<Dossier>);

      expect(store.chosenOffer()).toEqual(offer('beta'));
    });

    it("signale quand l'offre retenue est à refaire", () => {
      decided();
      offers$.next([offer('alpha', { stale: true })]);

      expect(store.chosenOfferStale()).toBe(true);
    });
  });

  describe('écoute des offres', () => {
    it('suit les offres du dossier sélectionné', () => {
      expect(pricing.watchOffers).toHaveBeenCalledWith('c1', 'd1');
      expect(store.offers()).toHaveLength(2);
      expect(store.loaded()).toBe(true);
    });

    it("une écoute refusée affiche l'erreur", () => {
      pricing.watchOffers.mockReturnValueOnce(throwError(() => ({ code: 'unavailable', message: 'Failed to get document.' })));
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      expect(store.offers()).toEqual([]);
      expect(store.error()).toContain('Connexion au serveur impossible');
      expect(store.loaded()).toBe(true);
    });
  });

  describe('envoi et réponse', () => {
    it("envoie la proposition et confirme", () => {
      store.send({ to: 'client@test.fr', message: 'Bonjour' });

      expect(service.send).toHaveBeenCalledExactlyOnceWith('d1', 'client@test.fr', 'Bonjour');
      expect(store.successMessage()).toBe(PROPOSAL_STRUCTURE.sentMessage);
      expect(store.busy()).toBe(false);
    });

    it("enregistre la réponse de l'assuré", () => {
      store.recordAnswer({ result: 'souscrit', contractNumber: 'C-1' });

      expect(service.recordAnswer).toHaveBeenCalledExactlyOnceWith('d1', { result: 'souscrit', contractNumber: 'C-1' });
      expect(store.successMessage()).toBe(PROPOSAL_STRUCTURE.answerSaved);
    });

    it('ignore un second envoi pendant le premier', () => {
      service.send.mockReturnValueOnce(new Subject());
      store.send({ to: 'a@test.fr', message: '' });
      store.send({ to: 'b@test.fr', message: '' });

      expect(store.busy()).toBe(true);
      expect(service.send).toHaveBeenCalledOnce();
    });

    it('affiche le refus du serveur', () => {
      service.send.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Adresse invalide.' })));
      store.send({ to: 'x', message: '' });

      expect(store.error()).toBe('Adresse invalide.');
      expect(store.busy()).toBe(false);

      store.clearMessages();
      expect(store.error()).toBeNull();
    });

    it("sans dossier sélectionné, n'envoie rien", () => {
      dossierStore.selectedId.set(null);
      store.send({ to: 'a@test.fr', message: '' });

      expect(service.send).not.toHaveBeenCalled();
      expect(store.busy()).toBe(false);
    });
  });
});
