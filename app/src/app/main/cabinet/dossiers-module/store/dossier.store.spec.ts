import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Cabinet, Dossier, DossierDocument, DossierEvent, Insurer, Member, OcrField, Product } from '@shared';
import { CabinetStatusStore } from '../../../commons/main-module/store/cabinet-status.store';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AuthStore } from '../../../commons/authentication-module/store/auth.store';
import { DocumentsService } from '../services/documents.service';
import { DossiersService } from '../services/dossiers.service';
import { DossierStore } from './dossier.store';

const PRODUCT = {
  id: 'auto',
  name: 'Auto',
  active: true,
  guaranteeCatalog: [],
  questionnaireSchema: [
    {
      title: 'Véhicule',
      questions: [
        {
          canonicalPath: 'vehicle.registration',
          label: 'Immatriculation',
          type: 'text',
          required: true,
        },
        {
          canonicalPath: 'vehicle.fiscalPower',
          label: 'Puissance fiscale',
          type: 'number',
          required: true,
        },
        { canonicalPath: 'vehicle.brand', label: 'Marque', type: 'text', required: false },
        { canonicalPath: 'vehicle.model', label: 'Modèle', type: 'text', required: false },
        {
          canonicalPath: 'vehicle.energyType',
          label: 'Énergie',
          type: 'choice',
          required: false,
          // Copie du cabinet : l'électrique n'est pas proposé, la recherche ne doit pas l'imposer.
          choices: [
            { value: 'essence', label: 'Essence' },
            { value: 'diesel', label: 'Diesel' },
          ],
        },
      ],
    },
    {
      title: 'Historique',
      questions: [
        {
          canonicalPath: 'insuranceHistory.claimsCount',
          label: 'Sinistres',
          type: 'number',
          required: false,
          withKnowledge: true,
        },
      ],
    },
  ],
} as Product;

const dossier = (overrides: Partial<Dossier> = {}): Dossier =>
  ({
    id: 'd1',
    reference: '2026-000001',
    assureId: 'a1',
    productId: 'auto',
    assignedTo: 'u1',
    status: 'brouillon',
    data: { 'vehicle.registration': 'AB-123-CD' },
    completeness: { ok: false, missing: ['vehicle.fiscalPower'] },
    draft: { sectionIndex: 1 },
    ...overrides,
  }) as Dossier;

const SAVE_RESULT = { status: 'brouillon', completeness: { ok: false, missing: [] } };

describe('DossierStore', () => {
  let dossier$: BehaviorSubject<Dossier | null>;
  let service: {
    save: ReturnType<typeof vi.fn>;
    changeStatus: ReturnType<typeof vi.fn>;
    assign: ReturnType<typeof vi.fn>;
    saveNeed: ReturnType<typeof vi.fn>;
    validateNeed: ReturnType<typeof vi.fn>;
    classerSansSuite: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    watchEvents: ReturnType<typeof vi.fn>;
  };
  let documents: {
    takeClientPieces: ReturnType<typeof vi.fn>;
    watchDocuments: ReturnType<typeof vi.fn>;
    analyze: ReturnType<typeof vi.fn>;
  };
  let insurers$: BehaviorSubject<Insurer[]>;
  let members$: BehaviorSubject<Member[]>;
  let cabinet: ReturnType<typeof signal<Cabinet | null>>;
  let store: InstanceType<typeof DossierStore>;

  /** Laisse passer le délai de sauvegarde automatique. */
  const typingStops = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(1000);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    dossier$ = new BehaviorSubject<Dossier | null>(dossier());
    service = {
      save: vi.fn(() => of(SAVE_RESULT)),
      changeStatus: vi.fn(() => of({ status: 'complet' })),
      assign: vi.fn(() => of({ success: true })),
      saveNeed: vi.fn(() => of({ status: 'complet', changed: ['budgetMax'] })),
      validateNeed: vi.fn(() => of({ status: 'besoin_valide' })),
      classerSansSuite: vi.fn(() => of({ status: 'sans_suite', cancelledJobs: 0 })),
      remove: vi.fn(() => of(undefined)),
      watchEvents: vi.fn(() => of({ events: [], hasMore: false })),
    };
    documents = {
      takeClientPieces: vi.fn(() => of({ documents: [] })),
      watchDocuments: vi.fn(() => of([])),
      analyze: vi.fn(() => of({ status: 'analyzed', ocrFields: [], remaining: 10 })),
    };
    insurers$ = new BehaviorSubject<Insurer[]>([]);
    members$ = new BehaviorSubject<Member[]>([]);
    cabinet = signal<Cabinet | null>(null);
    TestBed.configureTestingModule({
      providers: [
        DossierStore,
        { provide: CabinetStatusStore, useValue: { cabinet } },
        {
          provide: DossiersService,
          useValue: {
            ...service,
            watchDossier: () => dossier$,
            watchProducts: () => of([PRODUCT]),
            watchInsurers: () => insurers$,
            watchMembers: () => members$,
            watchAssure: () => of(null),
          },
        },
        { provide: AuthStore, useValue: { cabinetId: signal('c1'), user: signal({ uid: 'u1' }) } },
        { provide: DocumentsService, useValue: documents },
      ],
    });
    store = TestBed.inject(DossierStore);
    store.select('d1');
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  describe('Sélection', () => {
    it("resélectionner le même dossier conserve l'état (l'écoute ne réémettrait pas)", () => {
      store.edit('vehicle.fiscalPower', 5);
      store.select('d1');

      expect(store.dossier()?.id).toBe('d1');
      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
      expect(store.saveStatus()).toBe('dirty');
    });

    it("sélectionner un autre dossier repart d'un état vide", () => {
      store.edit('vehicle.fiscalPower', 5);
      dossier$.next(null);
      store.select('d2');

      expect(store.selectedId()).toBe('d2');
      expect(store.answers()).toEqual({});
      expect(store.pending()).toEqual({});
      expect(store.saveStatus()).toBe('idle');
      expect(store.hasPendingEdits()).toBe(false);
    });

    it("une erreur d'écoute est affichée, marque le chargement terminé et n'arrête pas l'écoute suivante", () => {
      dossier$.error({ code: 'permission-denied', message: 'Accès refusé.' });
      TestBed.tick();

      expect(store.error()).toBeTruthy();
      expect(store.loaded()).toBe(true);

      dossier$ = new BehaviorSubject<Dossier | null>(dossier({ id: 'd2' }));
      store.select('d2');
      TestBed.tick();

      expect(store.dossier()?.id).toBe('d2');
      expect(store.error()).toBeNull();
    });

    it('un enregistrement mis en file part vers le dossier sélectionné à ce moment-là', () => {
      store.edit('vehicle.fiscalPower', 5);
      store.saveNow();
      store.select('d2');

      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', { 'vehicle.fiscalPower': 5 }, {});
    });
  });

  describe('Reprise du brouillon', () => {
    it("restaure les réponses et la section où le courtier s'était arrêté", () => {
      expect(store.answers()).toEqual({ 'vehicle.registration': 'AB-123-CD' });
      expect(store.sectionIndex()).toBe(1);
      expect(store.schema()).toHaveLength(2);
    });

    it('un dossier sans reprise enregistrée démarre à la première section', () => {
      dossier$.next(null);
      store.select('d2');
      dossier$.next(dossier({ id: 'd2', draft: null }));
      TestBed.tick();

      expect(store.sectionIndex()).toBe(0);
    });

    it("les mises à jour du serveur n'écrasent pas la saisie en cours", () => {
      store.edit('vehicle.fiscalPower', 5);
      dossier$.next(
        dossier({ status: 'brouillon', data: { 'vehicle.registration': 'AB-123-CD' } }),
      );

      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
    });
  });

  describe('Sauvegarde automatique', () => {
    it("affiche la réponse aussitôt et l'enregistre quand la frappe s'arrête", async () => {
      store.edit('vehicle.fiscalPower', 5);

      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
      expect(store.saveStatus()).toBe('dirty');
      expect(service.save).not.toHaveBeenCalled();

      await typingStops();

      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', { 'vehicle.fiscalPower': 5 }, {});
      expect(store.saveStatus()).toBe('saved');
    });

    it('regroupe plusieurs frappes rapprochées en un seul enregistrement', async () => {
      store.edit('vehicle.registration', 'A');
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(300);
      store.edit('vehicle.registration', 'AB');
      store.edit('vehicle.fiscalPower', 7);
      await typingStops();

      expect(service.save).toHaveBeenCalledOnce();
      expect(service.save.mock.calls[0][1]).toEqual({
        'vehicle.registration': 'AB',
        'vehicle.fiscalPower': 7,
      });
    });

    it('conserve null et 0 (effacer ≠ répondre zéro)', async () => {
      store.edit('vehicle.registration', null);
      store.edit('vehicle.fiscalPower', 0);
      await typingStops();

      expect(service.save.mock.calls[0][1]).toEqual({
        'vehicle.registration': null,
        'vehicle.fiscalPower': 0,
      });
    });

    it("en cas d'échec, garde les réponses et les renvoie à l'enregistrement suivant", async () => {
      service.save.mockReturnValueOnce(throwError(() => ({ code: 'functions/unavailable' })));
      store.edit('vehicle.fiscalPower', 5);
      await typingStops();

      expect(store.saveStatus()).toBe('error');
      expect(store.error()).toBeTruthy();

      store.edit('vehicle.registration', 'ZZ');
      await typingStops();

      expect(service.save).toHaveBeenCalledTimes(2);
      expect(service.save.mock.calls[1][1]).toEqual({
        'vehicle.fiscalPower': 5,
        'vehicle.registration': 'ZZ',
      });
      expect(store.saveStatus()).toBe('saved');
    });

    it("n'enregistre pas à la frappe quand la sauvegarde automatique est désactivée (fiche du dossier)", async () => {
      store.setAutosave(false);
      store.edit('vehicle.fiscalPower', 5);
      await typingStops();

      expect(service.save).not.toHaveBeenCalled();

      store.saveNow({ event: true });
      expect(service.save).toHaveBeenCalledExactlyOnceWith(
        'd1',
        { 'vehicle.fiscalPower': 5 },
        { event: true },
      );
    });

    it('mémorise la section quand le courtier change de page, même sans nouvelle réponse', () => {
      store.goToSection(0);

      expect(store.sectionIndex()).toBe(0);
      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', {}, { sectionIndex: 0 });
    });
  });

  describe('Complétude', () => {
    it('liste les champs obligatoires manquants, à chaque frappe', () => {
      expect(store.missing()).toEqual(['vehicle.fiscalPower']);
      expect(store.isComplete()).toBe(false);

      store.edit('vehicle.fiscalPower', 0);

      expect(store.missing()).toEqual([]);
      expect(store.isComplete()).toBe(true);
    });

    it('un champ effacé redevient manquant', () => {
      store.edit('vehicle.registration', null);

      expect(store.missing()).toContain('vehicle.registration');
    });
  });

  describe('Statut', () => {
    it('enregistre les réponses en attente avant de changer le statut', () => {
      store.edit('vehicle.fiscalPower', 5);
      store.changeStatus('complet');

      expect(service.save).toHaveBeenCalledOnce();
      expect(service.changeStatus).toHaveBeenCalledExactlyOnceWith('d1', 'complet');
      expect(service.save.mock.invocationCallOrder[0]).toBeLessThan(
        service.changeStatus.mock.invocationCallOrder[0],
      );
    });

    it("ne change pas le statut si l'enregistrement des réponses a échoué", () => {
      service.save.mockReturnValueOnce(throwError(() => ({ message: 'Hors ligne' })));
      store.edit('vehicle.fiscalPower', 5);
      store.changeStatus('complet');

      expect(service.changeStatus).not.toHaveBeenCalled();
      expect(store.error()).toBe('Hors ligne');
    });

    it('affiche le refus du serveur (ex. dossier incomplet)', () => {
      service.changeStatus.mockReturnValueOnce(
        throwError(() => ({
          message: 'Le dossier est incomplet : 1 champ(s) obligatoire(s) manquant(s).',
        })),
      );
      store.changeStatus('complet');

      expect(store.error()).toContain('incomplet');
    });

    it('propose les transitions manuelles autorisées par la machine à états', () => {
      expect(store.transitions()).toEqual(['complet']);
      dossier$.next(dossier({ status: 'souscrit' }));

      expect(store.transitions()).toEqual([]);
      expect(store.editable()).toBe(false);
    });
  });

  describe('Assignation', () => {
    it('réassigne le dossier à un membre', () => {
      store.assign('u2');

      expect(service.assign).toHaveBeenCalledExactlyOnceWith('d1', 'u2');
      expect(store.successMessage()).toBeTruthy();
    });

    it('affiche le refus du serveur', () => {
      service.assign.mockReturnValueOnce(
        throwError(() => ({ message: "Ce membre n'est pas actif dans le cabinet." })),
      );
      store.assign('u2');

      expect(store.error()).toBe("Ce membre n'est pas actif dans le cabinet.");
    });
  });

  describe('quoteData', () => {
    it('est construit depuis les réponses locales, avec null et niveau de connaissance respectés', () => {
      store.edit('vehicle.fiscalPower', 0);
      store.edit('insuranceHistory.claimsCount', { value: null, knowledge: 'DECLARED_UNKNOWN' });

      expect(store.quoteData()).toEqual({
        'vehicle.registration': 'AB-123-CD',
        'vehicle.fiscalPower': 0,
        'vehicle.brand': null,
        'vehicle.model': null,
        'vehicle.energyType': null,
        'insuranceHistory.claimsCount': { value: null, knowledge: 'DECLARED_UNKNOWN' },
      });
    });

    it('un champ jamais renseigné vaut null, pas une valeur inventée', () => {
      expect(store.quoteData()['vehicle.fiscalPower']).toBeNull();
      expect(store.quoteData()['insuranceHistory.claimsCount']).toEqual({
        value: null,
        knowledge: 'UNKNOWN',
      });
    });
  });

  describe('Analyse du besoin', () => {
    const need = {
      coverageLevel: 'tiers',
      budgetMax: 0,
      maxDeductible: null,
      mandatoryGuarantees: ['RC'],
      niceToHave: [],
      notes: null,
    } as const;

    it("n'est ouverte qu'à un dossier complet ou au besoin validé", () => {
      expect(store.needEditable()).toBe(false);
      dossier$.next(dossier({ status: 'complet' }));
      expect(store.needEditable()).toBe(true);
      dossier$.next(dossier({ status: 'besoin_valide' }));
      expect(store.needEditable()).toBe(true);
      dossier$.next(dossier({ status: 'tarification' }));
      expect(store.needEditable()).toBe(false);
    });

    it('enregistre le besoin, après avoir enregistré les réponses en attente', () => {
      store.edit('vehicle.fiscalPower', 5);
      store.saveNeed({ ...need, mandatoryGuarantees: ['RC'], niceToHave: [] });

      expect(service.saveNeed).toHaveBeenCalledOnce();
      expect(service.save.mock.invocationCallOrder[0]).toBeLessThan(
        service.saveNeed.mock.invocationCallOrder[0],
      );
      expect(store.successMessage()).toBe('Couverture enregistrée.');
    });

    it("n'enregistre pas le besoin si les réponses en attente n'ont pas pu l'être", () => {
      service.save.mockReturnValueOnce(throwError(() => ({ message: 'Hors ligne' })));
      store.edit('vehicle.fiscalPower', 5);
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      expect(service.saveNeed).not.toHaveBeenCalled();
      expect(store.error()).toBe('Hors ligne');
    });

    it("signale quand rien n'a changé", () => {
      service.saveNeed.mockReturnValueOnce(of({ status: 'complet', changed: [] }));
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      expect(store.successMessage()).toBe('Aucune modification.');
    });

    it('affiche le refus du serveur', () => {
      service.saveNeed.mockReturnValueOnce(
        throwError(() => ({ message: 'Niveau de couverture invalide.' })),
      );
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      expect(store.error()).toBe('Niveau de couverture invalide.');
    });

    it('valide le besoin', () => {
      store.validateNeed();

      expect(service.validateNeed).toHaveBeenCalledExactlyOnceWith('d1');
      expect(store.successMessage()).toBe('Couverture validée.');
    });

    it('affiche le refus de validation du serveur', () => {
      service.validateNeed.mockReturnValueOnce(
        throwError(() => ({
          message: 'Choisissez et enregistrez un niveau de couverture avant de valider le besoin.',
        })),
      );
      store.validateNeed();

      expect(store.error()).toContain('niveau de couverture');
    });

    it("suggère un besoin d'après les réponses du questionnaire, sans budget ni franchise", () => {
      store.edit('vehicle.firstRegistrationDate', `${new Date().getFullYear() - 1}-01-01`);
      const suggestion = store.needSuggestion();

      expect(suggestion.coverageLevel).toBe('tous_risques');
      expect(suggestion.mandatoryGuarantees).toEqual([]); // le produit de test n'a pas de référentiel de garanties
      expect(suggestion).not.toHaveProperty('budgetMax');
    });
  });

  describe('Ajout d’un assureur pendant la tarification', () => {
    const input = { insurerIds: ['alpha', 'beta'], patch: { 'vehicle.fiscalPower': 7 } };

    beforeEach(() => {
      dossier$.next(dossier({ status: 'tarification', insurerIds: ['alpha'] }));
      TestBed.tick();
    });

    it('envoie assureurs et réponses en un seul enregistrement, puis invite à tarifer le nouvel assureur', () => {
      store.addInsurers(input);

      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', input.patch, { insurerIds: ['alpha', 'beta'] });
      expect(store.notice()?.text).toBe('Assureur ajouté : lancez sa tarification.');
      expect(store.selectedInsurers()).toEqual(['alpha', 'beta']);
      expect(store.answers()['vehicle.fiscalPower']).toBe(7);
      expect(store.addingInsurers()).toBe(false);
    });

    it("les réponses en attente partent d'abord, dans leur propre enregistrement", () => {
      store.edit('vehicle.brand', 'Peugeot');
      store.addInsurers(input);

      expect(service.save).toHaveBeenCalledTimes(2);
      expect(service.save).toHaveBeenNthCalledWith(1, 'd1', { 'vehicle.brand': 'Peugeot' }, {});
      expect(service.save).toHaveBeenNthCalledWith(2, 'd1', input.patch, { insurerIds: ['alpha', 'beta'] });
    });

    it('refus de retirer un assureur : message clair', () => {
      service.save.mockReturnValueOnce(
        throwError(() => ({ code: 'functions/failed-precondition', message: 'Refusé.', details: { reason: 'pricing_remove' } })),
      );
      store.addInsurers({ insurerIds: ['beta'], patch: {} });

      expect(store.notice()?.text).toBe('Un assureur choisi ne peut pas être retiré pendant la tarification.');
      expect(store.selectedInsurers()).not.toContain('beta');
      expect(store.addingInsurers()).toBe(false);
    });

    it('réponses manquantes : le message du serveur liste les champs', () => {
      service.save.mockReturnValueOnce(
        throwError(() => ({
          code: 'functions/invalid-argument',
          message: 'Renseignez : Puissance fiscale.',
          details: { reason: 'incomplete' },
        })),
      );
      store.addInsurers({ insurerIds: ['alpha', 'beta'], patch: {} });

      expect(store.notice()?.text).toBe('Renseignez : Puissance fiscale.');
      expect(store.selectedInsurers()).not.toContain('beta');
    });

    it('réponses manquantes sans message du serveur : message de repli en français', () => {
      service.save.mockReturnValueOnce(
        throwError(() => ({ code: 'functions/invalid-argument', details: { reason: 'incomplete' } })),
      );
      store.addInsurers({ insurerIds: ['alpha', 'beta'], patch: {} });

      expect(store.notice()?.text).toBe('Renseignez les informations demandées par le nouvel assureur.');
    });

    it('questionnaire figé : celui du dossier quand il existe', () => {
      const snapshot = [{ title: 'Figé', questions: [] }];
      dossier$.next(dossier({ status: 'tarification', insurerIds: ['alpha'], questionnaireSnapshot: snapshot }));
      TestBed.tick();

      expect(store.frozenSchema()).toBe(snapshot);
    });
  });

  describe('Assureurs, membres et réponses à vérifier', () => {
    const insurer = (id: string, productsSupported: string[]) => ({ id, name: `Assureur ${id}`, productsSupported }) as Insurer;

    beforeEach(() => insurers$.next([insurer('alpha', ['auto']), insurer('beta', ['auto']), insurer('gamma', ['mrh'])]));

    it('propose les assureurs qui tarifent le produit, restreints à ceux activés par le cabinet', () => {
      expect(store.availableInsurers().map((i) => i.id)).toEqual(['alpha', 'beta']);

      cabinet.set({ enabledInsurers: ['beta'] } as Cabinet);
      expect(store.availableInsurers().map((i) => i.id)).toEqual(['beta']);
    });

    it('assureurs du dossier : ceux choisis, à défaut tous ceux proposés ; les autres restent ajoutables', () => {
      expect(store.chosenInsurerIds()).toEqual(['alpha', 'beta']);
      expect(store.addableInsurers()).toEqual([]);

      dossier$.next(dossier({ insurerIds: ['alpha'] }));
      expect(store.chosenInsurerIds()).toEqual(['alpha']);
      expect(store.addableInsurers().map((i) => i.id)).toEqual(['beta']);
      expect(store.insurerNames().get('alpha')).toBe('Assureur alpha');
    });

    it('nomme les membres (nom, sinon email, sinon identifiant) et ne garde que les actifs pour l’assignation', () => {
      members$.next([
        { id: 'u1', displayName: 'Jean', email: 'j@test.fr', status: 'active' },
        { id: 'u2', displayName: '', email: 'm@test.fr', status: 'disabled' },
        { id: 'u3', displayName: '', email: '', status: 'active' },
      ] as Member[]);

      expect([...store.memberNames().values()]).toEqual(['Jean', 'm@test.fr', 'u3']);
      expect(store.activeMembers().map((m) => m.id)).toEqual(['u1', 'u3']);
    });

    it("une réponse reprise reste « à vérifier » jusqu'à sa confirmation ou sa modification", () => {
      dossier$.next(
        dossier({
          data: { 'vehicle.registration': 'AB-123-CD', 'vehicle.brand': 'Renault' },
          toVerify: ['vehicle.registration', 'vehicle.brand'],
        }),
      );
      expect(store.toVerify()).toEqual(['vehicle.registration', 'vehicle.brand']);

      store.edit('vehicle.brand', 'Peugeot');
      expect(store.toVerify()).toEqual(['vehicle.registration']);

      store.confirmVerified('vehicle.registration');
      expect(store.toVerify()).toEqual([]);
      expect(service.save).toHaveBeenCalledWith('d1', expect.anything(), expect.objectContaining({ verified: ['vehicle.registration'] }));
    });

    it('libellés, garanties et besoin enregistré viennent du produit et du dossier', () => {
      expect(store.labels().get('vehicle.fiscalPower')).toBe('Puissance fiscale');
      expect(store.guarantees()).toEqual([]);
      expect(store.need()).toBeNull();
    });

    it('les réponses restent modifiables pendant la tarification, pas au-delà', () => {
      dossier$.next(dossier({ status: 'tarification' }));
      expect(store.answersEditable()).toBe(true);
      expect(store.editingDuringPricing()).toBe(true);
      expect(store.editable()).toBe(false);

      dossier$.next(dossier({ status: 'comparaison' }));
      expect(store.answersEditable()).toBe(false);
      expect(store.editingDuringPricing()).toBe(false);
    });
  });

  describe('Historique', () => {
    const event = (id: string) => ({ id }) as DossierEvent;

    it('suit la première tranche de l’historique du dossier', () => {
      expect(service.watchEvents).toHaveBeenCalledWith('c1', 'd1', 20);
    });

    it('demande une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      const events$ = new BehaviorSubject({ events: [event('e1')], hasMore: true });
      service.watchEvents.mockReturnValue(events$);
      store.select('d2');
      TestBed.tick();

      store.loadMoreEvents();
      store.loadMoreEvents();
      TestBed.tick();

      expect(service.watchEvents).toHaveBeenLastCalledWith('c1', 'd2', 40);
      expect(store.eventsLimit()).toBe(40);
      expect(store.events()).toHaveLength(1);
      expect(store.eventsLoadingMore()).toBe(false);
    });

    it("ne demande rien quand l'historique est complet", () => {
      store.loadMoreEvents();

      expect(store.eventsLimit()).toBe(20);
    });

    it("une écoute refusée affiche l'erreur", () => {
      service.watchEvents.mockReturnValue(throwError(() => ({ code: 'permission-denied', message: 'Missing permissions.' })));
      store.select('d2');
      TestBed.tick();

      expect(store.error()).toContain('droits');
    });
  });

  describe('Classement sans suite et corbeille', () => {
    it('classe le dossier sans suite et compte les tarifications annulées', () => {
      service.classerSansSuite.mockReturnValueOnce(of({ status: 'sans_suite', cancelledJobs: 2 }));
      store.classerSansSuite({ dossierId: 'd1', motif: 'Client injoignable' });

      expect(service.classerSansSuite).toHaveBeenCalledExactlyOnceWith('d1', 'Client injoignable');
      expect(store.notice()?.text).toBe('Dossier classé sans suite. 2 tarification(s) annulée(s).');
      expect(store.closing()).toBe(false);
    });

    it('sans tarification en cours, le message ne parle pas d’annulation', () => {
      store.classerSansSuite({ dossierId: 'd1', motif: 'x' });

      expect(store.notice()?.text).toBe('Dossier classé sans suite.');
    });

    it('affiche le refus du classement', () => {
      service.classerSansSuite.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Déjà souscrit.' })));
      store.classerSansSuite({ dossierId: 'd1', motif: 'x' });

      expect(store.notice()?.text).toBe('Déjà souscrit.');
      expect(store.closing()).toBe(false);
    });

    it('met le dossier à la corbeille', () => {
      store.remove('d1');

      expect(service.remove).toHaveBeenCalledExactlyOnceWith('d1');
      expect(store.removeStatus()).toBe('done');
      expect(store.notice()?.text).toBe('Dossier placé dans la corbeille.');

      store.resetRemoveStatus();
      expect(store.removeStatus()).toBe('idle');
    });

    it("signale l'échec de la mise à la corbeille", () => {
      service.remove.mockReturnValueOnce(throwError(() => ({ code: 'functions/permission-denied', message: 'Réservé à l’administrateur.' })));
      store.remove('d1');

      expect(store.removeStatus()).toBe('failed');
      expect(store.notice()?.text).toBe('Réservé à l’administrateur.');
    });
  });

  describe('Reprise des pièces du client', () => {
    const field = (canonicalPath: string, value: string, confidence: number) => ({ canonicalPath, value, confidence }) as OcrField;
    const piece = (id: string, extra: Partial<DossierDocument>) =>
      ({ id, type: 'carte_grise', status: 'uploaded', sourceAssureDocumentId: `ad-${id}`, ocrFields: [], ...extra }) as DossierDocument;

    it('lit les pièces du client et remplit seulement les champs vides, avec les valeurs sûres', () => {
      documents.watchDocuments.mockReturnValue(
        of([
          piece('p1', {}),
          piece('p2', { status: 'analyzed', ocrFields: [field('vehicle.model', '208', 0.9)] }),
          piece('p3', { sourceAssureDocumentId: undefined }),
          piece('p4', { type: 'autre' }),
        ]),
      );
      documents.analyze.mockReturnValue(
        of({
          status: 'analyzed',
          ocrFields: [
            field('vehicle.brand', 'Peugeot', 0.95),
            field('vehicle.registration', 'ZZ-999-ZZ', 0.99),
            field('vehicle.energyType', 'diesel', 0.5),
          ],
          remaining: 9,
        }),
      );

      store.takeClientPieces('d1');

      expect(documents.takeClientPieces).toHaveBeenCalledExactlyOnceWith('d1');
      expect(documents.watchDocuments).toHaveBeenCalledWith('c1', 'd1');
      // Seule la pièce du client pas encore lue part à l'IA.
      expect(documents.analyze).toHaveBeenCalledExactlyOnceWith('d1', 'p1');
      expect(store.answers()).toEqual({
        'vehicle.registration': 'AB-123-CD',
        'vehicle.brand': 'Peugeot',
        'vehicle.model': '208',
      });
      expect(service.save).toHaveBeenCalledExactlyOnceWith(
        'd1',
        { 'vehicle.brand': 'Peugeot', 'vehicle.model': '208' },
        expect.objectContaining({ event: true }),
      );
      expect(store.notice()?.text).toMatch(/^2 champ\(s\) rempli\(s\)/);
      expect(store.clientPiecesReading()).toBe(false);
    });

    it('une lecture en échec ne bloque pas les pièces suivantes', () => {
      documents.watchDocuments.mockReturnValue(of([piece('p1', {}), piece('p2', {})]));
      documents.analyze
        .mockReturnValueOnce(throwError(() => new Error('IA indisponible')))
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)], remaining: 8 }));

      store.takeClientPieces('d1');

      expect(documents.analyze).toHaveBeenCalledTimes(2);
      expect(store.answers()['vehicle.brand']).toBe('Peugeot');
    });

    it('rien à lire : rien n’est réappliqué (un champ vidé reste vide)', () => {
      documents.watchDocuments.mockReturnValue(
        of([piece('p1', { status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)] })]),
      );

      store.takeClientPieces('d1');

      expect(documents.analyze).not.toHaveBeenCalled();
      expect(store.answers()['vehicle.brand']).toBeUndefined();
      expect(service.save).not.toHaveBeenCalled();
      expect(store.clientPiecesReading()).toBe(false);
    });

    it("une reprise refusée par le serveur ferme l'écran de lecture sans rien remplir", () => {
      documents.takeClientPieces.mockReturnValueOnce(throwError(() => ({ code: 'functions/internal' })));

      store.takeClientPieces('d1');

      expect(store.clientPiecesReading()).toBe(false);
      expect(service.save).not.toHaveBeenCalled();
    });

    it("n'applique rien si le courtier a changé de dossier pendant la lecture", () => {
      documents.watchDocuments.mockReturnValue(of([piece('p1', {})]));
      documents.analyze.mockImplementation(() => {
        dossier$.next(null);
        store.select('d2');
        return of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)], remaining: 9 });
      });

      store.takeClientPieces('d1');

      expect(store.answers()['vehicle.brand']).toBeUndefined();
      expect(service.save).not.toHaveBeenCalled();
    });
  });
});
