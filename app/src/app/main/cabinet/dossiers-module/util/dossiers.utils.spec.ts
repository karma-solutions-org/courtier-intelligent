import { Dossier, QuestionnaireSection } from '@shared';
import { DEFAULT_FILTER, EMPTY_FILTER, filterDossiers, isDefaultFilter, labelsByPath, manualTransitionsFrom, sectionIndexOf } from './dossiers.utils';

const dossier = (overrides: Partial<Dossier>): Dossier =>
  ({ id: 'd', reference: '2026-000001', assureId: 'a', productId: 'auto', assignedTo: 'u1', status: 'brouillon', ...overrides }) as Dossier;

describe('filtre par défaut', () => {
  it('doit activer « Mes dossiers » sans autre critère', () => {
    // alors
    expect(DEFAULT_FILTER).toEqual({ ...EMPTY_FILTER, mine: true });
    expect(isDefaultFilter(DEFAULT_FILTER)).toBe(true);
  });

  it('doit détecter un filtre modifié (bouton « Réinitialiser »)', () => {
    // alors
    expect(isDefaultFilter(EMPTY_FILTER)).toBe(false);
    expect(isDefaultFilter({ ...DEFAULT_FILTER, status: 'complet' })).toBe(false);
  });
});

describe('filterDossiers', () => {
  const dossiers = [
    dossier({ id: '1', status: 'brouillon', productId: 'auto', assignedTo: 'u1' }),
    dossier({ id: '2', status: 'complet', productId: 'auto', assignedTo: 'u2' }),
    dossier({ id: '3', status: 'complet', productId: 'habitation', assignedTo: 'u1' }),
  ];
  const ids = (filter: Partial<typeof EMPTY_FILTER>, uid: string | null = 'u1') =>
    filterDossiers(dossiers, { ...EMPTY_FILTER, ...filter }, uid).map(d => d.id);

  it('doit garder tous les dossiers quand il n’y a pas de filtre', () => {
    // alors
    expect(ids({})).toEqual(['1', '2', '3']);
  });

  it('doit filtrer par statut, par produit et par courtier', () => {
    // alors
    expect(ids({ status: 'complet' })).toEqual(['2', '3']);
    expect(ids({ productId: 'habitation' })).toEqual(['3']);
    expect(ids({ assignedTo: 'u2' })).toEqual(['2']);
  });

  it('doit cumuler les filtres', () => {
    // alors
    expect(ids({ status: 'complet', assignedTo: 'u1' })).toEqual(['3']);
    expect(ids({ status: 'brouillon', productId: 'habitation' })).toEqual([]);
  });

  it("doit ne garder que les dossiers de l'utilisateur connecté avec « Mes dossiers »", () => {
    // alors
    expect(ids({ mine: true }, 'u1')).toEqual(['1', '3']);
    expect(ids({ mine: true }, 'u2')).toEqual(['2']);
    expect(ids({ mine: true }, null)).toEqual([]);
  });

  it("doit faire primer « Mes dossiers » sur le filtre par courtier", () => {
    // alors
    expect(ids({ mine: true, assignedTo: 'u2' }, 'u1')).toEqual(['1', '3']);
  });
});

describe('manualTransitionsFrom', () => {
  it('doit proposer ce que le courtier peut déclencher, parmi les transitions de la machine à états', () => {
    // alors
    expect(manualTransitionsFrom('brouillon')).toEqual(['complet']);
    expect(manualTransitionsFrom('complet')).toEqual(['brouillon']);
  });

  it("doit ne rien proposer pour un dossier terminé, ni les statuts poussés par d'autres étapes", () => {
    // alors
    expect(manualTransitionsFrom('souscrit')).toEqual([]);
    expect(manualTransitionsFrom('tarification')).toEqual([]);
  });
});

describe('Questionnaire', () => {
  const schema: QuestionnaireSection[] = [
    { title: 'A', questions: [{ canonicalPath: 'client.lastName', label: 'Nom', type: 'text', required: true }] },
    { title: 'B', questions: [{ canonicalPath: 'vehicle.brand', label: 'Marque', type: 'text', required: true }] },
  ];

  it("doit retrouver le libellé et la section d'un champ", () => {
    // alors
    expect(labelsByPath(schema).get('vehicle.brand')).toBe('Marque');
    expect(sectionIndexOf(schema, 'client.lastName')).toBe(0);
    expect(sectionIndexOf(schema, 'vehicle.brand')).toBe(1);
    expect(sectionIndexOf(schema, 'driver.phone')).toBe(0);
  });
});
