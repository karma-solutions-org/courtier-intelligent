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
    it('doit n’en avoir aucune tant que le dossier n’a pas de décision', () => {
      // alors
      expect(store.chosenOffer()).toBeNull();
      expect(store.chosenOfferStale()).toBe(false);
    });

    it("doit rendre l'offre actuelle de l'assureur retenu à défaut de copie figée", () => {
      // étant donné
      decided();

      // alors
      expect(store.chosenOffer()).toEqual(offer('alpha'));
    });

    it('doit préférer la copie de la décision à l’offre vivante', () => {
      // étant donné
      decided({ decision: { insurerId: 'alpha', offerSnapshot: snapshot('alpha', 300) } } as unknown as Partial<Dossier>);

      // alors
      expect(store.chosenOffer()).toEqual(snapshot('alpha', 300));
    });

    it('doit préférer la copie de la proposition à celle de la décision', () => {
      // étant donné
      decided({
        decision: { insurerId: 'alpha', offerSnapshot: snapshot('alpha', 300) },
        proposal: { offerSnapshot: snapshot('alpha', 280) },
      } as unknown as Partial<Dossier>);

      // alors
      expect(store.chosenOffer()).toEqual(snapshot('alpha', 280));
    });

    it("doit ignorer une copie d'un autre assureur (choix changé depuis)", () => {
      // étant donné
      decided({ decision: { insurerId: 'beta', offerSnapshot: snapshot('alpha', 300) } } as unknown as Partial<Dossier>);

      // alors
      expect(store.chosenOffer()).toEqual(offer('beta'));
    });

    it("doit signaler l'offre retenue à refaire quand elle devient périmée", () => {
      // étant donné
      decided();

      // quand
      offers$.next([offer('alpha', { stale: true })]);

      // alors
      expect(store.chosenOfferStale()).toBe(true);
    });
  });

  describe('écoute des offres', () => {
    it('doit suivre les offres du dossier sélectionné', () => {
      // alors
      expect(pricing.watchOffers).toHaveBeenCalledWith('c1', 'd1');
      expect(store.offers()).toHaveLength(2);
      expect(store.loaded()).toBe(true);
    });

    it("doit afficher l'erreur quand l'écoute est refusée", () => {
      // étant donné
      pricing.watchOffers.mockReturnValueOnce(throwError(() => ({ code: 'unavailable', message: 'Failed to get document.' })));

      // quand
      dossierStore.selectedId.set('d2');
      TestBed.tick();

      // alors
      expect(store.offers()).toEqual([]);
      expect(store.error()).toContain('Connexion au serveur impossible');
      expect(store.loaded()).toBe(true);
    });
  });

  describe('envoi et réponse', () => {
    it("doit envoyer la proposition et confirmer", () => {
      // quand
      store.send({ to: 'client@test.fr', message: 'Bonjour' });

      // alors
      expect(service.send).toHaveBeenCalledExactlyOnceWith('d1', 'client@test.fr', 'Bonjour');
      expect(store.successMessage()).toBe(PROPOSAL_STRUCTURE.sentMessage);
      expect(store.busy()).toBe(false);
    });

    it("doit enregistrer la réponse de l'assuré", () => {
      // quand
      store.recordAnswer({ result: 'souscrit', contractNumber: 'C-1' });

      // alors
      expect(service.recordAnswer).toHaveBeenCalledExactlyOnceWith('d1', { result: 'souscrit', contractNumber: 'C-1' });
      expect(store.successMessage()).toBe(PROPOSAL_STRUCTURE.answerSaved);
    });

    it('doit ignorer un second envoi pendant le premier', () => {
      // étant donné
      service.send.mockReturnValueOnce(new Subject());

      // quand
      store.send({ to: 'a@test.fr', message: '' });
      store.send({ to: 'b@test.fr', message: '' });

      // alors
      expect(store.busy()).toBe(true);
      expect(service.send).toHaveBeenCalledOnce();
    });

    it('doit afficher le refus du serveur, puis l’effacer avec les messages', () => {
      // étant donné
      service.send.mockReturnValueOnce(throwError(() => ({ code: 'functions/invalid-argument', message: 'Adresse invalide.' })));

      // quand
      store.send({ to: 'x', message: '' });

      // alors
      expect(store.error()).toBe('Adresse invalide.');
      expect(store.busy()).toBe(false);

      // quand
      store.clearMessages();
      // alors
      expect(store.error()).toBeNull();
    });

    it("doit ne rien envoyer quand aucun dossier n'est sélectionné", () => {
      // étant donné
      dossierStore.selectedId.set(null);

      // quand
      store.send({ to: 'a@test.fr', message: '' });

      // alors
      expect(service.send).not.toHaveBeenCalled();
      expect(store.busy()).toBe(false);
    });
  });
});
