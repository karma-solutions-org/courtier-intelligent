import { ABSENT_AFTER_RUNS, applySighting, mergeDiscoveredFields, schemaForCabinet, type DiscoveredFieldInput, type Question, type QuestionnaireSection } from '@shared';
import { describe, expect, it } from 'vitest';

// Un extranet modifie ou retire une question : le questionnaire suit (shared/discovered-fields.ts), sans rien supprimer.
const ORIGIN = 'https://extranet.assureur-a.fr';
const OTHER = 'https://extranet.assureur-b.fr';

const usage = (overrides: Partial<Question> = {}): Question => ({
  canonicalPath: 'extra.usage_vehicule',
  label: 'Usage du véhicule',
  type: 'choice',
  required: true,
  choices: [
    { value: 'P', label: 'Privé' },
    { value: 'T', label: 'Trajet travail' },
  ],
  discoveredOn: [{ insurerId: 'assureur-a', origin: ORIGIN, fieldKey: 'select:usage' }],
  ...overrides,
});

const schemaWith = (question: Question): QuestionnaireSection[] => [{ title: 'Questions des assureurs', discovered: true, questions: [question] }];

const seen = (overrides: Partial<DiscoveredFieldInput> = {}): DiscoveredFieldInput => ({
  fieldKey: 'select:usage',
  label: 'Usage du véhicule',
  kind: 'select',
  inputType: 'select',
  name: 'usage',
  section: null,
  options: [
    { value: 'P', label: 'Privé' },
    { value: 'T', label: 'Trajet travail' },
  ],
  ...overrides,
});

const only = (schema: QuestionnaireSection[]) => schema[0].questions[0];

describe('applySighting : constat d’un parcours mené jusqu’au tarif', () => {
  it('doit ne rien enregistrer quand le champ est inchangé', () => {
    // quand
    const result = applySighting(schemaWith(usage()), [seen()], ORIGIN);

    // alors
    expect(result.changed).toBe(false);
  });

  it('doit mettre la question à jour quand l’extranet modifie son libellé et ses choix', () => {
    // étant donné
    const options = [
      { value: 'P', label: 'Privé' },
      { value: 'PRO', label: 'Professionnel' },
    ];

    // quand
    const result = applySighting(schemaWith(usage()), [seen({ label: 'Utilisation du véhicule *', options })], ORIGIN);

    // alors
    expect(result.changed).toBe(true);
    expect(only(result.schema).label).toBe('Utilisation du véhicule');
    expect(only(result.schema).choices).toEqual(options);
  });

  it('doit ne pas réécrire le libellé d’une question partagée avec un autre extranet', () => {
    // étant donné
    const shared = usage({ discoveredOn: [...usage().discoveredOn!, { insurerId: 'assureur-b', origin: OTHER, fieldKey: 'usage' }] });

    // quand
    const result = applySighting(schemaWith(shared), [seen({ label: 'Utilisation du véhicule' })], ORIGIN);

    // alors
    expect(only(result.schema).label).toBe('Usage du véhicule');
  });

  it(`doit ne plus poser la question quand le champ a disparu depuis ${ABSENT_AFTER_RUNS} parcours, sans la supprimer`, () => {
    // étant donné
    let schema = schemaWith(usage());

    // quand
    for (let run = 1; run < ABSENT_AFTER_RUNS; run++) schema = applySighting(schema, [], ORIGIN).schema;

    // alors
    expect(only(schema).discoveredOn![0].absent).toBeUndefined();
    expect(schemaForCabinet(schema, [])[0].questions).toHaveLength(1);

    // quand
    schema = applySighting(schema, [], ORIGIN).schema;

    // alors
    expect(only(schema).discoveredOn![0].absent).toBe(true);
    expect(schemaForCabinet(schema, [])).toEqual([]);
    expect(schemaForCabinet(schema, ['assureur-a'])).toEqual([]);
  });

  it('doit reposer la question quand le champ est revu après sa disparition', () => {
    // étant donné
    let schema = schemaWith(usage());
    for (let run = 0; run < ABSENT_AFTER_RUNS; run++) schema = applySighting(schema, [], ORIGIN).schema;

    // quand
    schema = applySighting(schema, [seen()], ORIGIN).schema;

    // alors
    expect(only(schema).discoveredOn![0]).toEqual({ insurerId: 'assureur-a', origin: ORIGIN, fieldKey: 'select:usage' });
    expect(schemaForCabinet(schema, [])[0].questions).toHaveLength(1);
  });

  it('doit ne pas compter le champ comme disparu quand le parcours a lieu sur un autre extranet', () => {
    // quand
    const result = applySighting(schemaWith(usage()), [], OTHER);

    // alors
    expect(result.changed).toBe(false);
  });

  it('doit garder la question pour l’autre extranet quand elle disparaît d’un extranet mais reste posée par un autre', () => {
    // étant donné
    let schema = schemaWith(usage({ discoveredOn: [...usage().discoveredOn!, { insurerId: 'assureur-b', origin: OTHER, fieldKey: 'usage' }] }));

    // quand
    for (let run = 0; run < ABSENT_AFTER_RUNS; run++) schema = applySighting(schema, [], ORIGIN).schema;

    // alors
    expect(schemaForCabinet(schema, ['assureur-a'])).toEqual([]);
    expect(schemaForCabinet(schema, ['assureur-b'])[0].questions).toHaveLength(1);
  });

  it('doit ne jamais toucher les questions du catalogue', () => {
    // étant donné
    const catalogue: QuestionnaireSection[] = [{ title: 'Véhicule', questions: [usage()] }];

    // quand
    const result = applySighting(catalogue, [], ORIGIN);

    // alors
    expect(result).toEqual({ schema: catalogue, changed: false });
  });

  it('doit ne pas modifier le questionnaire reçu', () => {
    // étant donné
    const schema = schemaWith(usage());

    // quand
    applySighting(schema, [], ORIGIN);

    // alors
    expect(only(schema).discoveredOn![0].missedRuns).toBeUndefined();
  });
});

describe('mergeDiscoveredFields : même champ, libellé modifié', () => {
  it('doit mettre la question à jour au lieu d’en créer une seconde quand le champ est reconnu à sa clé', () => {
    // quand
    const result = mergeDiscoveredFields(schemaWith(usage()), [seen({ label: 'Utilisation principale du véhicule', required: true })], {
      insurerId: 'assureur-a',
      origin: ORIGIN,
    });

    // alors
    expect(result.added).toEqual([]);
    expect(result.mapping).toEqual({ 'select:usage': 'extra.usage_vehicule' });
    expect(only(result.schema).label).toBe('Utilisation principale du véhicule');
  });
});

describe('schemaForCabinet : obligatoire selon les extranets visés', () => {
  const shared = (requiredOnOyat: boolean, requiredOnZephir: boolean): Question =>
    usage({
      required: true,
      discoveredOn: [
        { insurerId: 'oyat', origin: ORIGIN, fieldKey: 'select:usage', required: requiredOnOyat },
        { insurerId: 'zephir', origin: OTHER, fieldKey: 'usage', required: requiredOnZephir },
      ],
    });

  it('doit rendre obligatoire dans un dossier Oyat, et facultative dans un dossier Zephir, une question obligatoire pour Oyat seulement', () => {
    // étant donné
    const schema = schemaWith(shared(true, false));

    // quand
    const forOyat = schemaForCabinet(schema, ['oyat']);
    const forZephir = schemaForCabinet(schema, ['zephir']);

    // alors
    expect(forOyat[0].questions[0].required).toBe(true);
    expect(forZephir[0].questions[0].required).toBe(false);
  });

  it('doit rendre la question obligatoire quand l’un des deux extranets visés l’exige', () => {
    // quand
    const result = schemaForCabinet(schemaWith(shared(true, false)), ['oyat', 'zephir']);

    // alors
    expect(result[0].questions[0].required).toBe(true);
  });

  it('doit laisser la question facultative quand aucun des deux extranets visés ne l’exige', () => {
    // quand
    const result = schemaForCabinet(schemaWith(shared(false, false)), ['oyat', 'zephir']);

    // alors
    expect(result[0].questions[0].required).toBe(false);
  });

  it('doit garder l’exigence globale d’une question enregistrée avant la règle (sans `required` par extranet)', () => {
    // quand
    const result = schemaForCabinet(schemaWith(usage({ required: true })), ['assureur-a']);

    // alors
    expect(result[0].questions[0].required).toBe(true);
  });

  it('doit enregistrer pour cet extranet l’exigence d’une question créée depuis un extranet', () => {
    // quand
    const result = mergeDiscoveredFields([], [seen({ fieldKey: 'radio:aac', label: 'Permis obtenu dans le cadre de l’AAC', required: true })], { insurerId: 'oyat', origin: ORIGIN });

    // alors
    expect(result.added[0].discoveredOn).toEqual([{ insurerId: 'oyat', origin: ORIGIN, fieldKey: 'radio:aac', required: true }]);
  });
});
