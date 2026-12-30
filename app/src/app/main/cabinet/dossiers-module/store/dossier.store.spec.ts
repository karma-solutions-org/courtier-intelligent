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
    it("doit conserver l'état quand le même dossier est resélectionné (l'écoute ne réémettrait pas)", () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.select('d1');

      // alors
      expect(store.dossier()?.id).toBe('d1');
      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
      expect(store.saveStatus()).toBe('dirty');
    });

    it("doit repartir d'un état vide quand un autre dossier est sélectionné", () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);
      dossier$.next(null);

      // quand
      store.select('d2');

      // alors
      expect(store.selectedId()).toBe('d2');
      expect(store.answers()).toEqual({});
      expect(store.pending()).toEqual({});
      expect(store.saveStatus()).toBe('idle');
      expect(store.hasPendingEdits()).toBe(false);
    });

    it("doit afficher une erreur d'écoute, marquer le chargement terminé et ne pas arrêter l'écoute suivante", () => {
      // quand
      dossier$.error({ code: 'permission-denied', message: 'Accès refusé.' });
      TestBed.tick();

      // alors
      expect(store.error()).toBeTruthy();
      expect(store.loaded()).toBe(true);

      // quand
      dossier$ = new BehaviorSubject<Dossier | null>(dossier({ id: 'd2' }));
      store.select('d2');
      TestBed.tick();

      // alors
      expect(store.dossier()?.id).toBe('d2');
      expect(store.error()).toBeNull();
    });

    it('doit envoyer un enregistrement mis en file vers le dossier sélectionné à ce moment-là', () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.saveNow();
      store.select('d2');

      // alors
      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', { 'vehicle.fiscalPower': 5 }, {});
    });
  });

  describe('Reprise du brouillon', () => {
    it("doit restaurer les réponses et la section où le courtier s'était arrêté", () => {
      // alors
      expect(store.answers()).toEqual({ 'vehicle.registration': 'AB-123-CD' });
      expect(store.sectionIndex()).toBe(1);
      expect(store.schema()).toHaveLength(2);
    });

    it('doit démarrer à la première section un dossier sans reprise enregistrée', () => {
      // étant donné
      dossier$.next(null);

      // quand
      store.select('d2');
      dossier$.next(dossier({ id: 'd2', draft: null }));
      TestBed.tick();

      // alors
      expect(store.sectionIndex()).toBe(0);
    });

    it("doit garder la saisie en cours quand le serveur envoie une mise à jour", () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);

      // quand
      dossier$.next(
        dossier({ status: 'brouillon', data: { 'vehicle.registration': 'AB-123-CD' } }),
      );

      // alors
      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
    });
  });

  describe('Sauvegarde automatique', () => {
    it("doit afficher la réponse aussitôt et l'enregistrer quand la frappe s'arrête", async () => {
      // quand
      store.edit('vehicle.fiscalPower', 5);

      // alors
      expect(store.answers()['vehicle.fiscalPower']).toBe(5);
      expect(store.saveStatus()).toBe('dirty');
      expect(service.save).not.toHaveBeenCalled();

      // quand
      await typingStops();

      // alors
      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', { 'vehicle.fiscalPower': 5 }, {});
      expect(store.saveStatus()).toBe('saved');
    });

    it('doit regrouper plusieurs frappes rapprochées en un seul enregistrement', async () => {
      // quand
      store.edit('vehicle.registration', 'A');
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(300);
      store.edit('vehicle.registration', 'AB');
      store.edit('vehicle.fiscalPower', 7);
      await typingStops();

      // alors
      expect(service.save).toHaveBeenCalledOnce();
      expect(service.save.mock.calls[0][1]).toEqual({
        'vehicle.registration': 'AB',
        'vehicle.fiscalPower': 7,
      });
    });

    it('doit conserver null et 0 (effacer ≠ répondre zéro)', async () => {
      // quand
      store.edit('vehicle.registration', null);
      store.edit('vehicle.fiscalPower', 0);
      await typingStops();

      // alors
      expect(service.save.mock.calls[0][1]).toEqual({
        'vehicle.registration': null,
        'vehicle.fiscalPower': 0,
      });
    });

    it("doit garder les réponses en cas d'échec et les renvoyer à l'enregistrement suivant", async () => {
      // étant donné
      service.save.mockReturnValueOnce(throwError(() => ({ code: 'functions/unavailable' })));

      // quand
      store.edit('vehicle.fiscalPower', 5);
      await typingStops();

      // alors
      expect(store.saveStatus()).toBe('error');
      expect(store.error()).toBeTruthy();

      // quand
      store.edit('vehicle.registration', 'ZZ');
      await typingStops();

      // alors
      expect(service.save).toHaveBeenCalledTimes(2);
      expect(service.save.mock.calls[1][1]).toEqual({
        'vehicle.fiscalPower': 5,
        'vehicle.registration': 'ZZ',
      });
      expect(store.saveStatus()).toBe('saved');
    });

    it("doit ne pas enregistrer à la frappe quand la sauvegarde automatique est désactivée (fiche du dossier)", async () => {
      // étant donné
      store.setAutosave(false);

      // quand
      store.edit('vehicle.fiscalPower', 5);
      await typingStops();

      // alors
      expect(service.save).not.toHaveBeenCalled();

      // quand
      store.saveNow({ event: true });
      // alors
      expect(service.save).toHaveBeenCalledExactlyOnceWith(
        'd1',
        { 'vehicle.fiscalPower': 5 },
        { event: true },
      );
    });

    it('doit mémoriser la section quand le courtier change de page, même sans nouvelle réponse', () => {
      // quand
      store.goToSection(0);

      // alors
      expect(store.sectionIndex()).toBe(0);
      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', {}, { sectionIndex: 0 });
    });
  });

  describe('Complétude', () => {
    it('doit lister les champs obligatoires manquants, à chaque frappe', () => {
      // étant donné : il manque la puissance fiscale
      expect(store.missing()).toEqual(['vehicle.fiscalPower']);
      expect(store.isComplete()).toBe(false);

      // quand
      store.edit('vehicle.fiscalPower', 0);

      // alors
      expect(store.missing()).toEqual([]);
      expect(store.isComplete()).toBe(true);
    });

    it('doit rendre manquant un champ effacé', () => {
      // quand
      store.edit('vehicle.registration', null);

      // alors
      expect(store.missing()).toContain('vehicle.registration');
    });
  });

  describe('Statut', () => {
    it('doit enregistrer les réponses en attente avant de changer le statut', () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.changeStatus('complet');

      // alors
      expect(service.save).toHaveBeenCalledOnce();
      expect(service.changeStatus).toHaveBeenCalledExactlyOnceWith('d1', 'complet');
      expect(service.save.mock.invocationCallOrder[0]).toBeLessThan(
        service.changeStatus.mock.invocationCallOrder[0],
      );
    });

    it("doit ne pas changer le statut quand l'enregistrement des réponses a échoué", () => {
      // étant donné
      service.save.mockReturnValueOnce(throwError(() => ({ message: 'Hors ligne' })));
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.changeStatus('complet');

      // alors
      expect(service.changeStatus).not.toHaveBeenCalled();
      expect(store.error()).toBe('Hors ligne');
    });

    it('doit afficher le refus du serveur (ex. dossier incomplet)', () => {
      // étant donné
      service.changeStatus.mockReturnValueOnce(
        throwError(() => ({
          message: 'Le dossier est incomplet : 1 champ(s) obligatoire(s) manquant(s).',
        })),
      );

      // quand
      store.changeStatus('complet');

      // alors
      expect(store.error()).toContain('incomplet');
    });

    it('doit proposer les transitions manuelles autorisées par la machine à états', () => {
      // alors
      expect(store.transitions()).toEqual(['complet']);
    });

    it('doit ne proposer aucune transition et rendre le dossier non modifiable quand il est souscrit', () => {
      // quand
      dossier$.next(dossier({ status: 'souscrit' }));

      // alors
      expect(store.transitions()).toEqual([]);
      expect(store.editable()).toBe(false);
    });
  });

  describe('Assignation', () => {
    it('doit réassigner le dossier à un membre', () => {
      // quand
      store.assign('u2');

      // alors
      expect(service.assign).toHaveBeenCalledExactlyOnceWith('d1', 'u2');
      expect(store.successMessage()).toBeTruthy();
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.assign.mockReturnValueOnce(
        throwError(() => ({ message: "Ce membre n'est pas actif dans le cabinet." })),
      );

      // quand
      store.assign('u2');

      // alors
      expect(store.error()).toBe("Ce membre n'est pas actif dans le cabinet.");
    });
  });

  describe('quoteData', () => {
    it('doit être construit depuis les réponses locales, avec null et niveau de connaissance respectés', () => {
      // quand
      store.edit('vehicle.fiscalPower', 0);
      store.edit('insuranceHistory.claimsCount', { value: null, knowledge: 'DECLARED_UNKNOWN' });

      // alors
      expect(store.quoteData()).toEqual({
        'vehicle.registration': 'AB-123-CD',
        'vehicle.fiscalPower': 0,
        'vehicle.brand': null,
        'vehicle.model': null,
        'vehicle.energyType': null,
        'insuranceHistory.claimsCount': { value: null, knowledge: 'DECLARED_UNKNOWN' },
      });
    });

    it('doit valoir null pour un champ jamais renseigné, pas une valeur inventée', () => {
      // alors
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

    it('doit être fermée à un dossier en brouillon', () => {
      // alors
      expect(store.needEditable()).toBe(false);
    });

    it('doit être ouverte à un dossier complet', () => {
      // quand
      dossier$.next(dossier({ status: 'complet' }));

      // alors
      expect(store.needEditable()).toBe(true);
    });

    it('doit être ouverte au besoin validé', () => {
      // quand
      dossier$.next(dossier({ status: 'besoin_valide' }));

      // alors
      expect(store.needEditable()).toBe(true);
    });

    it('doit être fermée à un dossier en tarification', () => {
      // quand
      dossier$.next(dossier({ status: 'tarification' }));

      // alors
      expect(store.needEditable()).toBe(false);
    });

    it('doit enregistrer le besoin, après avoir enregistré les réponses en attente', () => {
      // étant donné
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.saveNeed({ ...need, mandatoryGuarantees: ['RC'], niceToHave: [] });

      // alors
      expect(service.saveNeed).toHaveBeenCalledOnce();
      expect(service.save.mock.invocationCallOrder[0]).toBeLessThan(
        service.saveNeed.mock.invocationCallOrder[0],
      );
      expect(store.successMessage()).toBe('Couverture enregistrée.');
    });

    it("doit ne pas enregistrer le besoin quand les réponses en attente n'ont pas pu l'être", () => {
      // étant donné
      service.save.mockReturnValueOnce(throwError(() => ({ message: 'Hors ligne' })));
      store.edit('vehicle.fiscalPower', 5);

      // quand
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      // alors
      expect(service.saveNeed).not.toHaveBeenCalled();
      expect(store.error()).toBe('Hors ligne');
    });

    it("doit signaler quand rien n'a changé", () => {
      // étant donné
      service.saveNeed.mockReturnValueOnce(of({ status: 'complet', changed: [] }));

      // quand
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      // alors
      expect(store.successMessage()).toBe('Aucune modification.');
    });

    it('doit afficher le refus du serveur', () => {
      // étant donné
      service.saveNeed.mockReturnValueOnce(
        throwError(() => ({ message: 'Niveau de couverture invalide.' })),
      );

      // quand
      store.saveNeed({ ...need, mandatoryGuarantees: [], niceToHave: [] });

      // alors
      expect(store.error()).toBe('Niveau de couverture invalide.');
    });

    it('doit valider le besoin', () => {
      // quand
      store.validateNeed();

      // alors
      expect(service.validateNeed).toHaveBeenCalledExactlyOnceWith('d1');
      expect(store.successMessage()).toBe('Couverture validée.');
    });

    it('doit afficher le refus de validation du serveur', () => {
      // étant donné
      service.validateNeed.mockReturnValueOnce(
        throwError(() => ({
          message: 'Choisissez et enregistrez un niveau de couverture avant de valider le besoin.',
        })),
      );

      // quand
      store.validateNeed();

      // alors
      expect(store.error()).toContain('niveau de couverture');
    });

    it("doit suggérer un besoin d'après les réponses du questionnaire, sans budget ni franchise", () => {
      // étant donné
      store.edit('vehicle.firstRegistrationDate', `${new Date().getFullYear() - 1}-01-01`);

      // quand
      const suggestion = store.needSuggestion();

      // alors
      expect(suggestion.coverageLevel).toBe('tous_risques');
      expect(suggestion.mandatoryGuarantees).toEqual([]); // le produit de test n'a pas de référentiel de garanties
      expect(suggestion).not.toHaveProperty('budgetMax');
    });
  });

  describe('étant donné un dossier en tarification chez un premier assureur', () => {
    const input = { insurerIds: ['alpha', 'beta'], patch: { 'vehicle.fiscalPower': 7 } };

    beforeEach(() => {
      dossier$.next(dossier({ status: 'tarification', insurerIds: ['alpha'] }));
      TestBed.tick();
    });

    it('doit envoyer assureurs et réponses en un seul enregistrement, puis inviter à tarifer le nouvel assureur', () => {
      // quand
      store.addInsurers(input);

      // alors
      expect(service.save).toHaveBeenCalledExactlyOnceWith('d1', input.patch, { insurerIds: ['alpha', 'beta'] });
      expect(store.notice()?.text).toBe('Assureur ajouté : lancez sa tarification.');
      expect(store.selectedInsurers()).toEqual(['alpha', 'beta']);
      expect(store.answers()['vehicle.fiscalPower']).toBe(7);
      expect(store.addingInsurers()).toBe(false);
    });

    it("doit envoyer d'abord les réponses en attente, dans leur propre enregistrement", () => {
      // étant donné
      store.edit('vehicle.brand', 'Peugeot');

      // quand
      store.addInsurers(input);

      // alors
      expect(service.save).toHaveBeenCalledTimes(2);
      expect(service.save).toHaveBeenNthCalledWith(1, 'd1', { 'vehicle.brand': 'Peugeot' }, {});
      expect(service.save).toHaveBeenNthCalledWith(2, 'd1', input.patch, { insurerIds: ['alpha', 'beta'] });
    });

    it('doit afficher un message clair quand le serveur refuse de retirer un assureur', () => {
      // étant donné
      service.save.mockReturnValueOnce(
        throwError(() => ({ code: 'functions/failed-precondition', message: 'Refusé.', details: { reason: 'pricing_remove' } })),
      );

      // quand
      store.addInsurers({ insurerIds: ['beta'], patch: {} });

      // alors
      expect(store.notice()?.text).toBe('Un assureur choisi ne peut pas être retiré pendant la tarification.');
      expect(store.selectedInsurers()).not.toContain('beta');
      expect(store.addingInsurers()).toBe(false);
    });

    it('doit afficher le message du serveur, qui liste les champs, quand des réponses manquent', () => {
      // étant donné
      service.save.mockReturnValueOnce(
        throwError(() => ({
          code: 'functions/invalid-argument',
          message: 'Renseignez : Puissance fiscale.',
          details: { reason: 'incomplete' },
        })),
      );

      // quand
      store.addInsurers({ insurerIds: ['alpha', 'beta'], patch: {} });

      // alors
      expect(store.notice()?.text).toBe('Renseignez : Puissance fiscale.');
      expect(store.selectedInsurers()).not.toContain('beta');
    });

    it('doit afficher un message de repli en français quand des réponses manquent sans message du serveur', () => {
      // étant donné
      service.save.mockReturnValueOnce(
        throwError(() => ({ code: 'functions/invalid-argument', details: { reason: 'incomplete' } })),
      );

      // quand
      store.addInsurers({ insurerIds: ['alpha', 'beta'], patch: {} });

      // alors
      expect(store.notice()?.text).toBe('Renseignez les informations demandées par le nouvel assureur.');
    });

    it('doit figer le questionnaire sur celui du dossier quand il existe', () => {
      // étant donné
      const snapshot = [{ title: 'Figé', questions: [] }];

      // quand
      dossier$.next(dossier({ status: 'tarification', insurerIds: ['alpha'], questionnaireSnapshot: snapshot }));
      TestBed.tick();

      // alors
      expect(store.frozenSchema()).toBe(snapshot);
    });
  });

  describe('Assureurs, membres et réponses à vérifier', () => {
    const insurer = (id: string, productsSupported: string[]) => ({ id, name: `Assureur ${id}`, productsSupported }) as Insurer;

    beforeEach(() => {
      insurers$.next([insurer('alpha', ['auto']), insurer('beta', ['auto']), insurer('gamma', ['mrh'])]);
      cabinet.set({ insurersByProduct: { auto: ['alpha', 'beta', 'gamma'] } } as unknown as Cabinet);
    });

    it('doit ne proposer aucun assureur quand le cabinet n’en a coché aucun pour le produit', () => {
      // quand
      cabinet.set({ insurersByProduct: { mrh: ['gamma'] } } as unknown as Cabinet);

      // alors
      expect(store.availableInsurers()).toEqual([]);
    });

    it('doit signaler le produit sans extranet coché, jusqu’à ce que le cabinet en coche un', () => {
      // étant donné
      expect(store.productWithoutInsurer()).toBeNull();

      // quand
      cabinet.set({ insurersByProduct: { auto: [] } } as unknown as Cabinet);

      // alors
      expect(store.productWithoutInsurer()).toBe('Auto');

      // quand
      cabinet.set({ insurersByProduct: { auto: ['alpha'] } } as unknown as Cabinet);

      // alors
      expect(store.productWithoutInsurer()).toBeNull();
    });

    it('doit ne rien signaler tant que le cabinet n’est pas lu', () => {
      // quand
      cabinet.set(null);

      // alors
      expect(store.productWithoutInsurer()).toBeNull();
    });

    it('doit proposer les assureurs cochés qui tarifent le produit', () => {
      // alors
      expect(store.availableInsurers().map((i) => i.id)).toEqual(['alpha', 'beta']);
    });

    it('doit reprendre pour l’Auto l’ancien choix du cabinet', () => {
      // quand
      cabinet.set({ enabledInsurers: ['beta'] } as Cabinet);

      // alors
      expect(store.availableInsurers().map((i) => i.id)).toEqual(['beta']);
    });

    it('doit retenir tous les assureurs proposés quand le dossier n’en a pas choisi', () => {
      // alors
      expect(store.chosenInsurerIds()).toEqual(['alpha', 'beta']);
      expect(store.addableInsurers()).toEqual([]);
    });

    it('doit retenir les assureurs choisis par le dossier et laisser les autres ajoutables', () => {
      // quand
      dossier$.next(dossier({ insurerIds: ['alpha'] }));

      // alors
      expect(store.chosenInsurerIds()).toEqual(['alpha']);
      expect(store.addableInsurers().map((i) => i.id)).toEqual(['beta']);
      expect(store.insurerNames().get('alpha')).toBe('Assureur alpha');
    });

    it('doit nommer les membres (nom, sinon email, sinon identifiant) et ne garder que les actifs pour l’assignation', () => {
      // quand
      members$.next([
        { id: 'u1', displayName: 'Jean', email: 'j@test.fr', status: 'active' },
        { id: 'u2', displayName: '', email: 'm@test.fr', status: 'disabled' },
        { id: 'u3', displayName: '', email: '', status: 'active' },
      ] as Member[]);

      // alors
      expect([...store.memberNames().values()]).toEqual(['Jean', 'm@test.fr', 'u3']);
      expect(store.activeMembers().map((m) => m.id)).toEqual(['u1', 'u3']);
    });

    it("doit garder une réponse reprise « à vérifier » jusqu'à sa confirmation ou sa modification", () => {
      // étant donné
      dossier$.next(
        dossier({
          data: { 'vehicle.registration': 'AB-123-CD', 'vehicle.brand': 'Renault' },
          toVerify: ['vehicle.registration', 'vehicle.brand'],
        }),
      );
      expect(store.toVerify()).toEqual(['vehicle.registration', 'vehicle.brand']);

      // quand
      store.edit('vehicle.brand', 'Peugeot');
      // alors
      expect(store.toVerify()).toEqual(['vehicle.registration']);

      // quand
      store.confirmVerified('vehicle.registration');
      // alors
      expect(store.toVerify()).toEqual([]);
      expect(service.save).toHaveBeenCalledWith('d1', expect.anything(), expect.objectContaining({ verified: ['vehicle.registration'] }));
    });

    it('doit prendre les libellés, les garanties et le besoin enregistré dans le produit et le dossier', () => {
      // alors
      expect(store.labels().get('vehicle.fiscalPower')).toBe('Puissance fiscale');
      expect(store.guarantees()).toEqual([]);
      expect(store.need()).toBeNull();
    });

    it('doit laisser les réponses modifiables pendant la tarification', () => {
      // quand
      dossier$.next(dossier({ status: 'tarification' }));

      // alors
      expect(store.answersEditable()).toBe(true);
      expect(store.editingDuringPricing()).toBe(true);
      expect(store.editable()).toBe(false);
    });

    it('doit ne plus laisser les réponses modifiables au-delà de la tarification', () => {
      // quand
      dossier$.next(dossier({ status: 'comparaison' }));

      // alors
      expect(store.answersEditable()).toBe(false);
      expect(store.editingDuringPricing()).toBe(false);
    });
  });

  describe('Historique', () => {
    const event = (id: string) => ({ id }) as DossierEvent;

    it('doit suivre la première tranche de l’historique du dossier', () => {
      // alors
      expect(service.watchEvents).toHaveBeenCalledWith('c1', 'd1', 20);
    });

    it('doit demander une tranche de plus en fin de défilement, une seule fois tant qu’elle n’est pas arrivée', () => {
      // étant donné
      const events$ = new BehaviorSubject({ events: [event('e1')], hasMore: true });
      service.watchEvents.mockReturnValue(events$);
      store.select('d2');
      TestBed.tick();

      // quand
      store.loadMoreEvents();
      store.loadMoreEvents();
      TestBed.tick();

      // alors
      expect(service.watchEvents).toHaveBeenLastCalledWith('c1', 'd2', 40);
      expect(store.eventsLimit()).toBe(40);
      expect(store.events()).toHaveLength(1);
      expect(store.eventsLoadingMore()).toBe(false);
    });

    it("doit ne rien demander quand l'historique est complet", () => {
      // quand
      store.loadMoreEvents();

      // alors
      expect(store.eventsLimit()).toBe(20);
    });

    it("doit afficher l'erreur quand l'écoute est refusée", () => {
      // étant donné
      service.watchEvents.mockReturnValue(throwError(() => ({ code: 'permission-denied', message: 'Missing permissions.' })));

      // quand
      store.select('d2');
      TestBed.tick();

      // alors
      expect(store.error()).toContain('droits');
    });
  });

  describe('Classement sans suite et corbeille', () => {
    it('doit classer le dossier sans suite et compter les tarifications annulées', () => {
      // étant donné
      service.classerSansSuite.mockReturnValueOnce(of({ status: 'sans_suite', cancelledJobs: 2 }));

      // quand
      store.classerSansSuite({ dossierId: 'd1', motif: 'Client injoignable' });

      // alors
      expect(service.classerSansSuite).toHaveBeenCalledExactlyOnceWith('d1', 'Client injoignable');
      expect(store.notice()?.text).toBe('Dossier classé sans suite. 2 tarification(s) annulée(s).');
      expect(store.closing()).toBe(false);
    });

    it('doit ne pas parler d’annulation quand aucune tarification n’est en cours', () => {
      // quand
      store.classerSansSuite({ dossierId: 'd1', motif: 'x' });

      // alors
      expect(store.notice()?.text).toBe('Dossier classé sans suite.');
    });

    it('doit afficher le refus du classement', () => {
      // étant donné
      service.classerSansSuite.mockReturnValueOnce(throwError(() => ({ code: 'functions/failed-precondition', message: 'Déjà souscrit.' })));

      // quand
      store.classerSansSuite({ dossierId: 'd1', motif: 'x' });

      // alors
      expect(store.notice()?.text).toBe('Déjà souscrit.');
      expect(store.closing()).toBe(false);
    });

    it('doit mettre le dossier à la corbeille', () => {
      // quand
      store.remove('d1');

      // alors
      expect(service.remove).toHaveBeenCalledExactlyOnceWith('d1');
      expect(store.removeStatus()).toBe('done');
      expect(store.notice()?.text).toBe('Dossier placé dans la corbeille.');

      // quand
      store.resetRemoveStatus();
      // alors
      expect(store.removeStatus()).toBe('idle');
    });

    it("doit signaler l'échec de la mise à la corbeille", () => {
      // étant donné
      service.remove.mockReturnValueOnce(throwError(() => ({ code: 'functions/permission-denied', message: 'Réservé à l’administrateur.' })));

      // quand
      store.remove('d1');

      // alors
      expect(store.removeStatus()).toBe('failed');
      expect(store.notice()?.text).toBe('Réservé à l’administrateur.');
    });
  });

  describe('Reprise des pièces du client', () => {
    const field = (canonicalPath: string, value: string, confidence: number) => ({ canonicalPath, value, confidence }) as OcrField;
    const piece = (id: string, extra: Partial<DossierDocument>) =>
      ({ id, type: 'carte_grise', status: 'uploaded', sourceAssureDocumentId: `ad-${id}`, ocrFields: [], ...extra }) as DossierDocument;

    it('doit lire les pièces du client et remplir seulement les champs vides, avec les valeurs sûres', () => {
      // étant donné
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

      // quand
      store.takeClientPieces('d1');

      // alors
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

    it('doit garder à confirmer les valeurs incertaines, sans les écrire, tant que leur champ est vide', () => {
      // étant donné
      documents.watchDocuments.mockReturnValue(of([piece('p1', {})]));
      documents.analyze.mockReturnValue(of({ status: 'analyzed', ocrFields: [field('vehicle.energyType', 'diesel', 0.6)], remaining: 9 }));

      // quand
      store.takeClientPieces('d1');

      // alors
      expect(store.toConfirm()).toEqual([field('vehicle.energyType', 'diesel', 0.6)]);
      expect(store.answers()['vehicle.energyType']).toBeUndefined();
      expect(service.save).not.toHaveBeenCalled();

      // quand
      store.edit('vehicle.energyType', 'essence');
      // alors
      expect(store.toConfirm()).toEqual([]);
    });

    it('doit continuer avec les pièces suivantes quand une lecture échoue', () => {
      // étant donné
      documents.watchDocuments.mockReturnValue(of([piece('p1', {}), piece('p2', {})]));
      documents.analyze
        .mockReturnValueOnce(throwError(() => new Error('IA indisponible')))
        .mockReturnValueOnce(of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)], remaining: 8 }));

      // quand
      store.takeClientPieces('d1');

      // alors
      expect(documents.analyze).toHaveBeenCalledTimes(2);
      expect(store.answers()['vehicle.brand']).toBe('Peugeot');
    });

    it('doit ne rien réappliquer quand il n’y a rien à lire (un champ vidé reste vide)', () => {
      // étant donné
      documents.watchDocuments.mockReturnValue(
        of([piece('p1', { status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)] })]),
      );

      // quand
      store.takeClientPieces('d1');

      // alors
      expect(documents.analyze).not.toHaveBeenCalled();
      expect(store.answers()['vehicle.brand']).toBeUndefined();
      expect(service.save).not.toHaveBeenCalled();
      expect(store.clientPiecesReading()).toBe(false);
    });

    it("doit fermer l'écran de lecture sans rien remplir quand le serveur refuse la reprise", () => {
      // étant donné
      documents.takeClientPieces.mockReturnValueOnce(throwError(() => ({ code: 'functions/internal' })));

      // quand
      store.takeClientPieces('d1');

      // alors
      expect(store.clientPiecesReading()).toBe(false);
      expect(service.save).not.toHaveBeenCalled();
    });

    it("doit ne rien appliquer quand le courtier a changé de dossier pendant la lecture", () => {
      // étant donné
      documents.watchDocuments.mockReturnValue(of([piece('p1', {})]));
      documents.analyze.mockImplementation(() => {
        dossier$.next(null);
        store.select('d2');
        return of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Peugeot', 0.95)], remaining: 9 });
      });

      // quand
      store.takeClientPieces('d1');

      // alors
      expect(store.answers()['vehicle.brand']).toBeUndefined();
      expect(service.save).not.toHaveBeenCalled();
    });
  });

  describe('Documents relus pour l’ajout d’un assureur', () => {
    const field = (canonicalPath: string, value: string) => ({ canonicalPath, value, confidence: 0.95 }) as OcrField;
    const read = (id: string, extra: Partial<DossierDocument> = {}) =>
      ({ id, type: 'permis', status: 'analyzed', ocrFields: [field('driver.lastName', id)], ...extra }) as DossierDocument;

    beforeEach(() => {
      documents.watchDocuments.mockReturnValue(of([read('p1'), read('p2', { status: 'failed' }), read('p3', { type: 'autre' })]));
      store.loadReadableDocuments();
    });

    it('doit charger les valeurs déjà lues sans rien écrire dans le dossier', () => {
      // alors
      expect(store.documentFields()).toEqual([field('driver.lastName', 'p1')]);
      expect(store.readableDocuments().map((document) => document.id)).toEqual(['p1', 'p2']);
      expect(service.save).not.toHaveBeenCalled();
    });

    it('doit remplacer les valeurs des documents relus', () => {
      // étant donné
      documents.analyze.mockReturnValue(of({ status: 'analyzed', ocrFields: [field('vehicle.brand', 'Kia')], remaining: 5 }));

      // quand
      store.rereadDocuments();

      // alors
      expect(documents.analyze.mock.calls).toEqual([
        ['d1', 'p1'],
        ['d1', 'p2'],
      ]);
      expect(store.documentFields()).toEqual([field('vehicle.brand', 'Kia'), field('vehicle.brand', 'Kia')]);
      expect(store.documentsReread()).toBe('idle');
    });

    it('doit garder les valeurs connues et signaler l’échec quand une relecture échoue', () => {
      // étant donné
      documents.analyze.mockReturnValue(throwError(() => new Error('IA indisponible')));

      // quand
      store.rereadDocuments();

      // alors
      expect(store.documentFields()).toEqual([field('driver.lastName', 'p1')]);
      expect(store.documentsReread()).toBe('failed');
    });
  });
});
