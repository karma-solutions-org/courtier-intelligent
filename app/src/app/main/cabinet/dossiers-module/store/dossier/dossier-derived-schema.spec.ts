import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dossier, DossierDocument, Insurer, OPTIONAL_SECTION_TITLE, Product, QuestionnaireSection } from '@shared';
import { BehaviorSubject, of } from 'rxjs';
import { AuthStore } from '../../../../commons/authentication-module/store/auth.store';
import { CabinetStatusStore } from '../../../../commons/main-module/store/cabinet-status.store';
import { DocumentsService } from '../../services/documents.service';
import { DossiersService } from '../../services/dossiers.service';
import { DossierStore } from '../dossier.store';

/** Catalogue en deux niveaux : un socle (`core`) et des compléments. */
const PRODUCT = {
  id: 'auto',
  name: 'Auto',
  active: true,
  guaranteeCatalog: [],
  questionnaireSchema: [
    {
      title: 'Conducteur',
      questions: [
        { canonicalPath: 'driver.lastName', label: 'Nom', type: 'text', required: true, core: true },
        { canonicalPath: 'driver.birthCountry', label: 'Pays de naissance', type: 'text', required: true },
      ],
    },
    {
      title: 'Véhicule',
      questions: [
        { canonicalPath: 'vehicle.registration', label: 'Immatriculation', type: 'text', required: true, core: true },
        { canonicalPath: 'vehicle.model', label: 'Modèle', type: 'text', required: true },
      ],
    },
    {
      title: 'Questions des extranets',
      discovered: true,
      questions: [
        { canonicalPath: 'extra.numero_permis', label: 'Numéro du permis', type: 'text', required: false, discoveredOn: [{ insurerId: 'zephir', origin: 'https://zephir.test', fieldKey: 'f' }] },
        { canonicalPath: 'extra.lieu_permis', label: "Lieu d'obtention du permis", type: 'text', required: false, discoveredOn: [{ insurerId: 'zephir', origin: 'https://zephir.test', fieldKey: 'f' }] },
      ],
    },
  ],
} as unknown as Product;

const OYAT = { id: 'oyat', name: 'Oyat', productsSupported: ['auto'], questions: { auto: ['vehicle.model'] } } as unknown as Insurer;
const ZEPHIR = { id: 'zephir', name: 'Zephir', productsSupported: ['auto'] } as unknown as Insurer;
const UNKNOWN = { id: 'inconnu', name: 'Assureur inconnu', productsSupported: ['auto'] } as unknown as Insurer;

const paths = (schema: QuestionnaireSection[]) => schema.flatMap((section) => section.questions.map((q) => q.canonicalPath));

/** Tests du questionnaire calculé par `withDossierDerived` (schemaWithComplements), avec un faux service. */
describe('DossierStore — questionnaire en deux niveaux', () => {
  let store: InstanceType<typeof DossierStore>;
  const documents = { watchDocuments: vi.fn(() => of([] as DossierDocument[])) };
  const save = vi.fn((_id: string, _patch: unknown, _options: unknown) => of({}));

  function open(insurerIds: string[]) {
    const dossier = { id: 'd1', productId: 'auto', status: 'brouillon', data: {}, insurerIds } as unknown as Dossier;
    TestBed.configureTestingModule({
      providers: [
        DossierStore,
        { provide: CabinetStatusStore, useValue: { cabinet: signal(null) } },
        {
          provide: DossiersService,
          useValue: {
            watchDossier: () => new BehaviorSubject<Dossier | null>(dossier),
            watchEvents: () => of({ events: [], hasMore: false }),
            watchProducts: () => of([PRODUCT]),
            watchInsurers: () => of([OYAT, UNKNOWN, ZEPHIR]),
            watchMembers: () => of([]),
            watchAssure: () => of(null),
            save,
          },
        },
        { provide: AuthStore, useValue: { cabinetId: signal('c1'), user: signal({ uid: 'u1' }) } },
        { provide: DocumentsService, useValue: documents },
      ],
    });
    store = TestBed.inject(DossierStore);
    store.select('d1');
    TestBed.tick();
  }

  it('doit ne donner que le socle à un assureur sans liste connue, les autres questions étant facultatives', () => {
    // étant donné
    open(['inconnu']);

    // quand
    const schema = store.schema();

    // alors
    expect(paths(schema.filter((section) => !section.optional))).toEqual(['driver.lastName', 'vehicle.registration']);
    const optional = schema.at(-1)!;
    expect(optional).toMatchObject({ title: OPTIONAL_SECTION_TITLE, optional: true });
    expect(paths([optional])).toEqual(['driver.birthCountry', 'vehicle.model']);
    expect(optional.questions.every((question) => !question.required)).toBe(true);
  });

  it('doit ne pas bloquer la complétude par les questions facultatives', () => {
    // étant donné
    open(['inconnu']);

    // quand
    store.edit('driver.lastName', 'Martin');
    store.edit('vehicle.registration', 'AB-123-CD');

    // alors
    expect(store.missing()).toEqual([]);
    expect(store.isComplete()).toBe(true);
  });

  it("doit garder posé (et obligatoire), hors section facultative, un complément demandé par un extranet choisi", () => {
    // étant donné
    open(['oyat']);

    // quand
    const schema = store.schema();

    // alors
    expect(paths(schema.filter((section) => !section.optional))).toEqual([
      'driver.lastName',
      'vehicle.registration',
      'vehicle.model',
    ]);
    expect(paths(schema.filter((section) => section.optional))).toEqual(['driver.birthCountry']);
    expect(store.missing()).toContain('vehicle.model');
  });

  describe("étant donné des documents déjà lus, puis un extranet choisi qui ajoute ses questions", () => {
    const read = (id: string, sourceAssureDocumentId: string | null, canonicalPath: string, value: unknown, confidence: number) =>
      ({ id, type: 'permis', status: 'analyzed', sourceAssureDocumentId, ocrFields: [{ canonicalPath, value, confidence }] }) as unknown as DossierDocument;

    beforeEach(() => save.mockClear());

    it("doit remplir la nouvelle question avec la valeur sûre d'une pièce du client, après avoir enregistré l'extranet", () => {
      // étant donné
      open(['oyat']);
      documents.watchDocuments.mockReturnValue(of([read('p1', 'src', 'extra.numero_permis', '12AB34', 0.95)]));

      // quand
      store.chooseInsurers(['oyat', 'zephir']);

      // alors
      expect(store.answers()['extra.numero_permis']).toBe('12AB34');
      expect(save.mock.calls.map(([, patch, options]) => [patch, options])).toEqual([
        [{}, { insurerIds: ['oyat', 'zephir'] }],
        [{ 'extra.numero_permis': '12AB34' }, { event: true, sectionIndex: 0 }],
      ]);
    });

    it('doit seulement la proposer quand elle vient d’un document envoyé à la main, ou qu’elle est incertaine', () => {
      // étant donné
      open(['oyat']);
      documents.watchDocuments.mockReturnValue(
        of([read('p1', null, 'extra.numero_permis', '12AB34', 0.95), read('p2', 'src', 'extra.lieu_permis', 'Paris', 0.6)]),
      );

      // quand
      store.chooseInsurers(['oyat', 'zephir']);

      // alors
      expect(store.toConfirm().map((field) => field.canonicalPath)).toEqual(['extra.numero_permis', 'extra.lieu_permis']);
      expect(store.answers()['extra.numero_permis']).toBeUndefined();
    });

    it('doit laisser vide un champ déjà posé avant, que le courtier a pu vider', () => {
      // étant donné
      open(['oyat']);
      documents.watchDocuments.mockReturnValue(of([read('p1', 'src', 'driver.lastName', 'Martin', 0.95)]));

      // quand
      store.chooseInsurers(['oyat', 'zephir']);

      // alors
      expect(store.answers()['driver.lastName']).toBeUndefined();
      expect(store.toConfirm()).toEqual([]);
    });
  });
});
