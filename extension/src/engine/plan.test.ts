import type { CanonicalData } from '@shared';
import { describe, expect, it } from 'vitest';
import type { FormField } from './analyzer';
import type { Mapping } from './mapping';
import { planFill, questionTypeOf, valueOf } from './plan';

const field = (key: string, overrides: Partial<FormField> = {}): FormField => ({
  key,
  kind: 'text',
  inputType: 'text',
  label: key,
  placeholder: null,
  name: null,
  id: null,
  autocomplete: null,
  required: false,
  section: null,
  order: 0,
  options: [],
  pattern: null,
  maxLength: null,
  ...overrides,
});
const mapped = (fieldKey: string, canonicalPath: Mapping['canonicalPath']): Mapping => ({
  fieldKey,
  canonicalPath,
  confidence: 0.9,
  status: canonicalPath ? 'mapped' : 'unmapped',
  source: 'heuristic',
  candidates: [],
});

describe('valueOf : aucune valeur inventée', () => {
  it('doit reprendre les valeurs renseignées, y compris 0 et false', () => {
    // alors
    expect(valueOf('Dupont')).toBe('Dupont');
    expect(valueOf(5)).toBe(5);
    expect(valueOf(0)).toBe(0);
    expect(valueOf(false)).toBe(false);
    expect(valueOf(true)).toBe(true);
  });

  it('doit ne donner aucune valeur pour null, absent et chaîne vide', () => {
    // alors
    expect(valueOf(null)).toBeNull();
    expect(valueOf(undefined)).toBeNull();
    expect(valueOf('')).toBeNull();
    expect(valueOf('   ')).toBeNull();
  });

  it('doit donner la valeur d’un niveau de connaissance « connu » (0 compris)', () => {
    // alors
    expect(valueOf({ value: 2, knowledge: 'KNOWN' })).toBe(2);
    expect(valueOf({ value: 0, knowledge: 'KNOWN' })).toBe(0);
  });

  it('doit ne pas remplir « inconnu » et « l’assuré ne sait pas » à la place du courtier', () => {
    // alors
    expect(valueOf({ value: null, knowledge: 'UNKNOWN' })).toBeNull();
    expect(valueOf({ value: null, knowledge: 'DECLARED_UNKNOWN' })).toBeNull();
    expect(valueOf({ value: 3, knowledge: 'UNKNOWN' })).toBeNull();
  });
});

describe('planFill', () => {
  const fields = [
    field('nom', { required: true, label: 'Nom' }),
    field('tel', { label: 'Téléphone' }),
    field('cp', { required: true, label: 'Code postal' }),
    field('civ', { kind: 'radio', inputType: 'radio', label: 'Civilité' }),
    field('sin', { kind: 'number', inputType: 'number', required: true, label: 'Sinistres' }),
  ];
  const mappings = [mapped('nom', 'client.lastName'), mapped('tel', 'client.phone'), mapped('cp', 'client.address.postalCode'), mapped('civ', null), mapped('sin', 'insuranceHistory.claimsCount')];

  it('doit remplir les champs reconnus dont le dossier a la valeur', () => {
    // étant donné
    const data: CanonicalData = { 'client.lastName': 'Dupont', 'client.phone': '0612345678', 'client.address.postalCode': '75002', 'insuranceHistory.claimsCount': { value: 0, knowledge: 'KNOWN' } };

    // quand
    const plan = planFill(fields, mappings, data);

    // alors
    expect(plan.instructions.map(i => [i.field.key, i.path, i.value])).toEqual([
      ['nom', 'client.lastName', 'Dupont'],
      ['tel', 'client.phone', '0612345678'],
      ['cp', 'client.address.postalCode', '75002'],
      ['sin', 'insuranceHistory.claimsCount', 0],
    ]);
    expect(plan.missing).toEqual([]);
  });

  it('doit demander au courtier les champs OBLIGATOIRES que le dossier ne fournit pas', () => {
    // quand
    const plan = planFill(fields, mappings, { 'client.lastName': 'Dupont', 'client.address.postalCode': null, 'insuranceHistory.claimsCount': { value: null, knowledge: 'DECLARED_UNKNOWN' } });

    // alors
    expect(plan.missing).toEqual([
      { canonicalPath: 'client.address.postalCode', label: 'Code postal', type: 'text' },
      { canonicalPath: 'insuranceHistory.claimsCount', label: 'Sinistres', type: 'number' },
    ]);
  });

  it('doit laisser vide un champ facultatif sans donnée (rien n’est rempli par défaut)', () => {
    // quand
    const plan = planFill(fields, mappings, { 'client.lastName': 'Dupont', 'client.address.postalCode': '75002', 'insuranceHistory.claimsCount': { value: 1, knowledge: 'KNOWN' }, 'client.phone': null });

    // alors
    expect(plan.instructions.map(i => i.field.key)).not.toContain('tel');
    expect(plan.missing).toEqual([]);
  });

  it('doit compter un chemin absent du dossier comme non renseigné', () => {
    // alors
    expect(planFill(fields, mappings, {}).missing.map(m => m.canonicalPath)).toEqual(['client.lastName', 'client.address.postalCode', 'insuranceHistory.claimsCount']);
  });

  it('doit lister les champs non reconnus, à traiter à la main', () => {
    // alors
    expect(planFill(fields, mappings, {}).unmapped.map(f => f.key)).toEqual(['civ']);
  });

  it('doit ne signaler qu’une fois un chemin visé par plusieurs champs (ex. confirmation de l’e-mail)', () => {
    // étant donné
    const two = [field('e1', { required: true, label: 'E-mail' }), field('e2', { required: true, label: 'Confirmez' })];

    // quand
    const plan = planFill(two, [mapped('e1', 'client.email'), mapped('e2', 'client.email')], {});

    // alors
    expect(plan.missing).toHaveLength(1);
  });

  it('doit remplir les deux champs de confirmation avec la même valeur', () => {
    // étant donné
    const two = [field('e1', { label: 'E-mail' }), field('e2', { label: 'Confirmez' })];

    // quand
    const plan = planFill(two, [mapped('e1', 'client.email'), mapped('e2', 'client.email')], { 'client.email': 'jean@example.fr' });

    // alors
    expect(plan.instructions.map(i => i.value)).toEqual(['jean@example.fr', 'jean@example.fr']);
  });
});

describe('questionTypeOf', () => {
  it('doit déduire du champ de l’extranet le type de la question à poser', () => {
    // alors
    expect(questionTypeOf(field('a', { kind: 'date' }))).toBe('date');
    expect(questionTypeOf(field('a', { kind: 'number' }))).toBe('number');
    expect(questionTypeOf(field('a', { kind: 'checkbox' }))).toBe('boolean');
    expect(questionTypeOf(field('a', { kind: 'select', options: [{ value: 'a', label: 'Renault' }, { value: 'b', label: 'Peugeot' }] }))).toBe('choice');
    expect(questionTypeOf(field('a', { kind: 'radio', options: [{ value: '1', label: 'Oui' }, { value: '0', label: 'Non' }] }))).toBe('boolean');
    expect(questionTypeOf(field('a', { kind: 'autocomplete' }))).toBe('text');
    expect(questionTypeOf(field('a'))).toBe('text');
  });
});

describe('Réponses de repli', () => {
  const field = (key: string, required: boolean) => ({ key, kind: 'text', inputType: 'text', label: key, placeholder: null, name: null, id: null, autocomplete: null, required, section: null, order: 0, options: [], pattern: null, maxLength: null, segments: null }) as FormField;
  const mapping = (fieldKey: string, canonicalPath: string) => ({ fieldKey, canonicalPath, status: 'mapped' }) as unknown as Mapping;
  const data = { 'client.address.postalCode': '13010' } as CanonicalData;

  describe('étant donné un dossier sans code postal de stationnement', () => {
    it('doit prendre celui du souscripteur quand l’extranet l’exige', () => {
      // alors
      expect(planFill([field('cp', true)], [mapping('cp', 'vehicle.parkingPostalCode')], data).instructions[0]?.value).toBe('13010');
    });
    it('doit le prendre aussi sans marque d’obligation (Zephir ne la montre qu’après « Suivant »)', () => {
      // alors
      expect(planFill([field('cp', false)], [mapping('cp', 'vehicle.parkingPostalCode')], data).instructions[0]?.value).toBe('13010');
    });
  });
});

describe('planFill : information rangée ailleurs dans le dossier', () => {
  const valuesFor = (path: NonNullable<Mapping['canonicalPath']>, data: CanonicalData) =>
    planFill([field('f', { required: true })], [mapped('f', path)], data).instructions.map(i => i.value);
  const paul: CanonicalData = {
    'client.lastName': 'Martin', 'client.firstName': 'Paul', 'client.phone': '0612345678',
    'driver.lastName': 'MARTIN', 'driver.firstName': 'Paul',
  };

  it('doit donner le téléphone du souscripteur au conducteur quand c’est la même personne', () => {
    // alors
    expect(valuesFor('driver.phone', paul)).toEqual(['0612345678']);
  });

  it('doit ne pas le donner à un conducteur différent, ou né un autre jour', () => {
    // alors
    expect(valuesFor('driver.phone', { ...paul, 'driver.firstName': 'Léa' })).toEqual([]);
    expect(valuesFor('driver.phone', { ...paul, 'client.birthDate': '1955-01-01', 'driver.birthDate': '1984-05-22' })).toEqual([]);
    expect(valuesFor('driver.phone', { 'client.phone': '0612345678' })).toEqual([]);
  });

  it('doit compter 0 sinistre responsable quand aucun sinistre n’est déclaré, et le demander sinon', () => {
    // alors
    expect(valuesFor('insuranceHistory.responsibleClaimsCount', { 'insuranceHistory.claimsCount': { value: 0, knowledge: 'KNOWN' } })).toEqual([0]);
    expect(valuesFor('insuranceHistory.nonResponsibleClaimsCount', { 'insuranceHistory.claimsCount': 0 })).toEqual([0]);
    expect(valuesFor('insuranceHistory.responsibleClaimsCount', { 'insuranceHistory.claimsCount': 2 })).toEqual([]);
  });
});
