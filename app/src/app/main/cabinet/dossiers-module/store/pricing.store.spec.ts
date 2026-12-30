import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Cabinet, Dossier, Insurer, Offer, QuoteJob } from '@shared';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { ExtensionService } from '../../../commons/extension-module/services/extension.service';
import { CabinetStatusStore } from '../../../commons/main-module/store/cabinet-status.store';
import { PricingService } from '../services/pricing.service';
import { DossierStore } from './dossier.store';
import { PRICING_CANCELLED_TEXT, pricingSummary, PricingStore } from './pricing.store';

const insurer = (id: string, productsSupported = ['auto']): Insurer => ({
  id,
  name: id,
  extranetUrl: `https://${id}.example`,
  extranetDomains: [`${id}.example`],
  productsSupported,
});

const validated = { validatedAt: { toMillis: () => 1 } } as Dossier['needAnalysis'];

describe('PricingStore', () => {
  let dossier: ReturnType<typeof signal<Partial<Dossier> | null>>;
  let cabinet: ReturnType<typeof signal<Partial<Cabinet> | null>>;
  let missing: ReturnType<typeof signal<string[]>>;
  let service: {
    watchJobs: ReturnType<typeof vi.fn>;
    watchOffers: ReturnType<typeof vi.fn>;
    launch: ReturnType<typeof vi.fn>;
    complete: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    saveManualOffer: ReturnType<typeof vi.fn>;
    validateOffer: ReturnType<typeof vi.fn>;
    uploadQuoteDocument: ReturnType<typeof vi.fn>;
  };
  let extension: { openExtranets: ReturnType<typeof vi.fn> };
  let store: InstanceType<typeof PricingStore>;
  let jobs$: BehaviorSubject<QuoteJob[]>;

  const fakeWindow = () =>
    ({ location: { href: '' }, close: vi.fn() }) as unknown as Window & {
      close: ReturnType<typeof vi.fn>;
    };

  beforeEach(() => {
    dossier = signal<Partial<Dossier> | null>({
      id: 'd1',
      productId: 'auto',
      status: 'besoin_valide',
      needAnalysis: validated,
    });
    cabinet = signal<Partial<Cabinet> | null>({ insurersByProduct: { auto: ['a', 'b', 'habitation-seulement'] } });
    missing = signal<string[]>([]);
    jobs$ = new BehaviorSubject([{ id: 'a', status: 'failed' } as QuoteJob]);
    service = {
      watchJobs: vi.fn(() => jobs$),
      watchOffers: vi.fn(() => of([])),
      launch: vi.fn(() =>
        of({
          dossierStatus: 'tarification',
          attempts: 1,
          extranetUrl: 'https://a.example/connexion',
        }),
      ),
      complete: vi.fn(() => of({ success: true })),
      cancel: vi.fn(() => of({ status: 'cancelled' })),
      saveManualOffer: vi.fn(() => of({})),
      validateOffer: vi.fn(() => of(undefined)),
      uploadQuoteDocument: vi.fn(() => of('ok')),
    };
    extension = { openExtranets: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        PricingStore,
        { provide: PricingService, useValue: service },
        { provide: ExtensionService, useValue: extension },
        { provide: AuthStore, useValue: { cabinetId: signal('c1'), user: signal({ uid: 'u1' }) } },
        { provide: CabinetStatusStore, useValue: { cabinet } },
        {
          provide: DossierStore,
          useValue: {
            selectedId: signal('d1'),
            dossier,
            missing,
            labels: signal(new Map([['vehicle.parkingPostalCode', 'Code postal du lieu de stationnement']])),
            product: signal(null),
            insurers: signal([
              insurer('a'),
              insurer('b'),
              insurer('habitation-seulement', ['habitation']),
            ]),
          },
        },
      ],
    });
    store = TestBed.inject(PricingStore);
    TestBed.tick();
  });

  it('doit montrer une carte par assureur du produit, avec son job', () => {
    // alors
    expect(store.cards().map((c) => c.insurer.id)).toEqual(['a', 'b']);
    expect(store.cards()[0].job?.status).toBe('failed');
  });

  it('doit limiter les cartes aux assureurs cochés par le cabinet pour le produit', () => {
    // quand
    cabinet.set({ insurersByProduct: { auto: ['b'], habitation: ['a'] } });

    // alors
    expect(store.cards().map((c) => c.insurer.id)).toEqual(['b']);
  });

  it("doit garder la carte d'un assureur décoché quand sa tarification est en cours", () => {
    // étant donné
    jobs$.next([{ id: 'a', status: 'filling' } as QuoteJob]);

    // quand
    cabinet.set({ insurersByProduct: { auto: ['b'] } });

    // alors
    expect(store.cards().map((c) => c.insurer.id)).toEqual(['a', 'b']);
  });

  it("doit ne pas pouvoir lancer un extranet choisi pour le dossier puis décoché par le cabinet", () => {
    // étant donné
    dossier.update((d) => ({ ...d, insurerIds: ['a', 'b'] }));

    // quand
    cabinet.set({ insurersByProduct: { auto: ['b'] } });

    // alors
    expect(store.cards().map((c) => [c.insurer.id, c.enabled])).toEqual([['a', false], ['b', true]]);
    expect(store.launchable().map((c) => c.insurer.id)).toEqual(['b']);
  });

  it("doit proposer à la saisie manuelle les assureurs non cochés qui traitent le produit, et eux seuls", () => {
    // quand
    cabinet.set({ insurersByProduct: { auto: ['b'] } });

    // alors
    expect(store.manualInsurers().map((i) => i.id)).toEqual(['a']);
  });

  it('doit permettre la tarification quand le besoin est validé', () => {
    // alors
    expect(store.canPrice()).toBe(true);
  });

  it("doit bloquer la tarification tant que le besoin n'est pas validé", () => {
    // quand
    dossier.set({ id: 'd1', productId: 'auto', status: 'complet', needAnalysis: null });

    // alors
    expect(store.canPrice()).toBe(false);
  });

  it("doit lancer le job puis diriger l'onglet ouvert vers l'extranet", () => {
    // étant donné
    const target = fakeWindow();

    // quand
    store.launch('a', target);

    // alors
    expect(service.launch).toHaveBeenCalledWith('d1', 'a');
    expect(target.location.href).toBe('https://a.example/connexion');
    expect(store.busy()).toEqual([]);
    expect(store.successMessage()).toContain('Tarification lancée');
  });

  it("doit fermer l'onglet ouvert et afficher le message quand le serveur refuse", () => {
    // étant donné
    service.launch.mockReturnValue(
      throwError(() => ({ code: 'functions/failed-precondition', message: 'Validez le besoin.' })),
    );
    const target = fakeWindow();

    // quand
    store.launch('a', target);

    // alors
    expect(target.close).toHaveBeenCalled();
    expect(store.error()).toBe('Validez le besoin.');
  });

  it('doit refuser de lancer tant qu’une question obligatoire est sans réponse', () => {
    // étant donné
    missing.set(['vehicle.parkingPostalCode']);
    const target = fakeWindow();

    // quand
    store.launch('a', target);

    // alors
    expect(service.launch).not.toHaveBeenCalled();
    expect(target.close).toHaveBeenCalled();
    expect(store.error()).toContain('Code postal du lieu de stationnement');
  });

  it('doit ignorer un second lancement pour un assureur déjà en cours (double clic)', () => {
    // étant donné
    const pending = new Subject<{ dossierStatus: string; attempts: number; extranetUrl: string }>();
    service.launch.mockReturnValue(pending);

    // quand
    store.launch('a', fakeWindow());
    store.launch('a', fakeWindow());

    // alors
    expect(service.launch).toHaveBeenCalledOnce();
    expect(store.busy()).toEqual(['a']);

    // quand
    pending.next({ dossierStatus: 'tarification', attempts: 1, extranetUrl: 'https://a.example' });
    pending.complete();
    // alors
    expect(store.busy()).toEqual([]);
  });

  describe('étant donné un dossier sans job, à tarifer sur tous les extranets', () => {
    beforeEach(() => {
      // Aucun job : les deux assureurs du produit sont à lancer.
      service.watchJobs.mockReturnValue(of([]));
      (TestBed.inject(DossierStore).selectedId as ReturnType<typeof signal<string>>).set('d1-bis');
      TestBed.tick();
      service.launch.mockImplementation((_dossierId: string, insurerId: string) =>
        of({ dossierStatus: 'tarification', attempts: 1, extranetUrl: `https://${insurerId}.example/connexion` }),
      );
    });

    it("doit écrire un job par assureur à lancer, l'un après l'autre, puis l'extension ouvre leurs extranets", () => {
      // étant donné
      expect(store.launchable().map((card) => card.insurer.id)).toEqual(['a', 'b']);
      extension.openExtranets.mockReturnValue(of({ ok: true, opened: ['a', 'b'], refused: [] }));

      // quand
      store.launchAll();

      // alors
      expect(service.launch.mock.calls).toEqual([
        ['d1-bis', 'a'],
        ['d1-bis', 'b'],
      ]);
      expect(extension.openExtranets).toHaveBeenCalledWith('d1-bis', [
        { insurerId: 'a', url: 'https://a.example/connexion' },
        { insurerId: 'b', url: 'https://b.example/connexion' },
      ]);
      expect(store.successMessage()).toBe("Tarification lancée chez 2 assureurs : l'extension remplit leurs extranets.");
      expect(store.error()).toBeNull();
      expect(store.launchingAll()).toBe(false);
      expect(store.busy()).toEqual([]);
    });

    it("doit lancer les autres assureurs quand le serveur en refuse un", () => {
      // étant donné
      service.launch.mockImplementation((_dossierId: string, insurerId: string) =>
        insurerId === 'a'
          ? throwError(() => ({ code: 'functions/failed-precondition', message: 'Déjà en cours.' }))
          : of({ dossierStatus: 'tarification', attempts: 1, extranetUrl: 'https://b.example' }),
      );
      extension.openExtranets.mockReturnValue(of({ ok: true, opened: ['b'], refused: [] }));

      // quand
      store.launchAll();

      // alors
      expect(extension.openExtranets).toHaveBeenCalledWith('d1-bis', [{ insurerId: 'b', url: 'https://b.example' }]);
      expect(store.error()).toBe('a : Déjà en cours.');
      expect(store.successMessage()).toContain('chez 1 assureur :');
    });

    it("doit l'expliquer par un message, les jobs restant lancés, quand l'extension n'ouvre pas les extranets", () => {
      // étant donné
      extension.openExtranets.mockReturnValue(of({ ok: false, message: "Connectez l'extension." }));

      // quand
      store.launchAll();

      // alors
      expect(service.launch).toHaveBeenCalledTimes(2);
      expect(store.error()).toBe("Connectez l'extension.");
    });

    it('doit refuser de lancer tant qu’une question obligatoire est sans réponse', () => {
      // étant donné
      missing.set(['vehicle.parkingPostalCode']);

      // quand
      store.launchAll();

      // alors
      expect(service.launch).not.toHaveBeenCalled();
      expect(store.error()).toContain('Code postal du lieu de stationnement');
    });
  });

  describe('pricingSummary', () => {
    const offer = (extra: Partial<Offer> = {}) => ({ id: 'x', source: 'auto', review: 'validated', ...extra }) as Offer;
    const job = (status: QuoteJob['status']) => ({ id: 'x', status }) as QuoteJob;

    it("doit ne rendre aucun résumé quand rien n'est lancé", () => {
      // alors
      expect(pricingSummary([{ job: null, offer: null }])).toBeNull();
    });

    it('doit compter les tarifs obtenus (à vérifier compris), en cours, en attente du courtier et en échec', () => {
      // alors
      expect(
        pricingSummary([
          { job: job('captured'), offer: offer() },
          { job: job('captured'), offer: offer({ review: 'pending' }) },
          { job: job('filling'), offer: null },
          { job: job('awaiting_submit'), offer: null },
          { job: job('failed'), offer: null },
          { job: null, offer: null },
        ]),
      ).toEqual({ total: 6, obtained: 2, toReview: 1, inProgress: 1, needsAction: 1, failed: 1 });
    });

    it("doit compter un tarif périmé comme non obtenu, et en cours quand il est relancé", () => {
      // alors
      expect(
        pricingSummary([
          { job: job('captured'), offer: offer({ stale: true }) },
          { job: job('requested'), offer: offer({ stale: true }) },
        ]),
      ).toMatchObject({ obtained: 0, inProgress: 1 });
    });
  });

  it("doit afficher une erreur d'écoute et terminer le chargement", () => {
    // étant donné : le premier chargement s'est terminé sans erreur
    expect(store.loaded()).toBe(true);
    expect(store.error()).toBeNull();

    // quand
    service.watchJobs.mockReturnValue(throwError(() => ({ message: 'Accès refusé.' })));
    const other = TestBed.inject(DossierStore).selectedId as ReturnType<typeof signal<string>>;
    other.set('d2');
    TestBed.tick();

    // alors
    expect(store.error()).toBe('Accès refusé.');
    expect(store.loaded()).toBe(true);
  });

  describe('actions sur une carte', () => {
    it('doit annuler une tarification en cours', () => {
      // quand
      store.cancel('a');
      // alors
      expect(service.cancel).toHaveBeenCalledWith('d1', 'a');
      expect(store.successMessage()).toBe(PRICING_CANCELLED_TEXT);
      expect(store.busy()).toEqual([]);
    });

    it("doit envoyer les champs manquants à l'extension", () => {
      // quand
      store.complete('a', { 'driver.profession': 'Infirmière' });
      // alors
      expect(service.complete).toHaveBeenCalledWith('d1', 'a', { 'driver.profession': 'Infirmière' });
      expect(store.successMessage()).toContain("l'extension reprend le remplissage");
    });

    it('doit valider un tarif lu par l’extension, au nom du courtier connecté', () => {
      // quand
      store.validateOffer('a');
      // alors
      expect(service.validateOffer).toHaveBeenCalledWith('c1', 'd1', 'a', 'u1');
      expect(store.successMessage()).toBe('Tarif validé.');
    });

    describe('étant donné une offre saisie à la main', () => {
      const offer = { quoteNumber: 'D-1', premiumAnnual: 500, premiumMonthly: null, deductibles: {}, guarantees: [], exclusions: [] };

      it('doit enregistrer seulement l’offre quand aucun devis n’est joint', () => {
        // quand
        store.saveManualOffer('a', { offer, file: null });
        // alors
        expect(service.uploadQuoteDocument).not.toHaveBeenCalled();
        expect(service.saveManualOffer).toHaveBeenCalledWith('d1', 'a', offer, null);
        expect(store.successMessage()).toBe('Offre enregistrée.');
      });

      it("doit ranger le devis joint dans les devis du dossier, nommé d'après l'assureur, avant l'enregistrement", () => {
        // étant donné
        const file = new File(['%PDF'], 'Devis Allianz.PDF', { type: 'application/pdf' });

        // quand
        store.saveManualOffer('a', { offer, file });

        // alors
        const [path, sent] = service.uploadQuoteDocument.mock.calls[0];
        expect(path).toMatch(/^cabinets\/c1\/dossiers\/d1\/devis\/a-\d+\.pdf$/);
        expect(sent).toBe(file);
        expect(service.saveManualOffer).toHaveBeenCalledWith('d1', 'a', offer, { storagePath: path, fileName: 'Devis Allianz.PDF' });
      });

      it("doit ne pas enregistrer l'offre et afficher le message quand l'envoi du devis est refusé", () => {
        // étant donné
        service.uploadQuoteDocument.mockReturnValue(throwError(() => ({ code: 'storage/unauthorized', message: 'x' })));

        // quand
        store.saveManualOffer('a', { offer, file: new File(['x'], 'd.pdf', { type: 'application/pdf' }) });

        // alors
        expect(service.saveManualOffer).not.toHaveBeenCalled();
        expect(store.error()).toContain("L'envoi du fichier a été refusé");
        expect(store.busy()).toEqual([]);
      });
    });

    it('doit faire avancer en parallèle des assureurs différents', () => {
      // étant donné
      const pending = new Subject<{ status: 'cancelled' }>();
      service.cancel.mockReturnValue(pending);
      // quand
      store.cancel('a');
      store.cancel('b');
      // alors
      expect(service.cancel).toHaveBeenCalledTimes(2);
      expect(store.busy()).toEqual(['a', 'b']);
    });
  });
});
