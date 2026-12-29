import { askedQuestionCount, OPTIONAL_SECTION_TITLE, schemaForInsurers, schemaWithComplements, withAddedComplements, type Question, type QuestionnaireSection } from '@shared';
import { describe, expect, it } from 'vitest';

/** Questionnaire en deux niveaux (phase 2) : socle toujours posé, compléments selon les extranets choisis. */

const q = (canonicalPath: string, extra: Partial<Question> = {}): Question =>
  ({ canonicalPath, label: canonicalPath, type: 'text', required: true, ...extra }) as Question;

const SCHEMA: QuestionnaireSection[] = [
  { title: 'Souscripteur', questions: [q('client.lastName', { core: true }), q('client.email', { core: true })] },
  {
    title: 'Conducteur',
    questions: [q('driver.licenseDate', { core: true }), q('driver.licenseCountry'), q('driver.birthCountry', { required: false })],
  },
  {
    title: 'Antécédents',
    questions: [
      q('insuranceHistory.wasTerminated', { core: true, type: 'boolean' }),
      q('insuranceHistory.terminationReason', { core: true, visibleIf: { path: 'insuranceHistory.wasTerminated', equals: true } }),
      q('insuranceHistory.claimsCount', { withKnowledge: true, mustBeKnown: true }),
      q('insuranceHistory.claims.1.date', { visibleIf: { path: 'insuranceHistory.claimsCount', equals: 1 } }),
    ],
  },
];

const OYAT = { id: 'oyat', questions: { auto: ['driver.licenseCountry', 'insuranceHistory.claims.1.date'] } };
const UNKNOWN = { id: 'assureur-inconnu' };

const titles = (schema: QuestionnaireSection[]) => schema.map(section => section.title);
const paths = (section?: QuestionnaireSection) => section?.questions.map(question => question.canonicalPath) ?? [];
const optionalOf = (schema: QuestionnaireSection[]) => schema.find(section => section.optional);

describe('Questionnaire : socle et compléments', () => {
  it("doit donner le socle, pas tout le questionnaire, à un extranet sans liste connue", () => {
    // quand
    const schema = schemaWithComplements(SCHEMA, [UNKNOWN], 'auto');

    // alors
    expect(paths(schema[0])).toEqual(['client.lastName', 'client.email']);
    expect(schema.flatMap(section => (section.optional ? [] : paths(section)))).toEqual([
      'client.lastName',
      'client.email',
      'driver.licenseDate',
      'insuranceHistory.wasTerminated',
      'insuranceHistory.terminationReason',
    ]);
    // Avant : un extranet sans liste ne filtrait rien.
    expect(schemaForInsurers(SCHEMA, [UNKNOWN], 'auto').flatMap(paths)).toHaveLength(9);
  });

  it("doit ajouter les compléments demandés par un extranet choisi, avec la question qui les conditionne", () => {
    // quand
    const schema = schemaWithComplements(SCHEMA, [OYAT, UNKNOWN], 'auto');
    const asked = schema.filter(section => !section.optional).flatMap(paths);

    // alors
    expect(asked).toContain('driver.licenseCountry');
    expect(asked).toContain('insuranceHistory.claims.1.date');
    // Condition d'affichage du détail du sinistre : le nombre de sinistres est posé aussi.
    expect(asked).toContain('insuranceHistory.claimsCount');
    expect(paths(optionalOf(schema))).toEqual(['driver.birthCountry']);
  });

  it('doit ranger les compléments non demandés dans une section facultative, jamais obligatoire', () => {
    // quand
    const optional = optionalOf(schemaWithComplements(SCHEMA, [UNKNOWN], 'auto'))!;

    // alors
    expect(optional.title).toBe(OPTIONAL_SECTION_TITLE);
    expect(paths(optional)).toEqual(['driver.licenseCountry', 'driver.birthCountry', 'insuranceHistory.claimsCount', 'insuranceHistory.claims.1.date']);
    expect(optional.questions.every(question => !question.required)).toBe(true);
    expect(optional.questions.find(question => question.canonicalPath === 'insuranceHistory.claimsCount')?.mustBeKnown).toBe(false);
    // La section facultative est la dernière.
    expect(titles(schemaWithComplements(SCHEMA, [UNKNOWN], 'auto')).at(-1)).toBe(OPTIONAL_SECTION_TITLE);
  });

  it('doit garder les questions apprises des parcours comme des compléments demandés', () => {
    // quand
    const schema = schemaWithComplements(SCHEMA, [UNKNOWN], 'auto', { 'assureur-inconnu': ['driver.birthCountry'] });

    // alors
    expect(schema.filter(section => !section.optional).flatMap(paths)).toContain('driver.birthCountry');
  });

  it("doit garder les questions découvertes sur les extranets choisis hors de la section facultative", () => {
    // étant donné
    const discovered: QuestionnaireSection = {
      title: 'Questions des extranets',
      discovered: true,
      questions: [q('extra.kilometrage', { discoveredOn: [{ insurerId: 'oyat', origin: 'https://x', at: '' } as never] })],
    };

    // quand
    const schema = schemaWithComplements([...SCHEMA, discovered], [OYAT], 'auto');

    // alors
    expect(schema.find(section => section.discovered)?.questions.map(question => question.canonicalPath)).toEqual(['extra.kilometrage']);
    expect(paths(optionalOf(schema))).not.toContain('extra.kilometrage');
  });

  it('doit donner le même résultat que le filtrage par extranets pour un ancien catalogue sans socle', () => {
    // étant donné
    const legacy = SCHEMA.map(section => ({ ...section, questions: section.questions.map(({ core: _core, ...rest }) => rest) }));

    // alors
    expect(schemaWithComplements(legacy, [OYAT], 'auto')).toEqual(schemaForInsurers(legacy, [OYAT], 'auto'));
  });

  describe('étant donné un questionnaire figé et un assureur ajouté pendant la tarification', () => {
    const frozen = schemaWithComplements(SCHEMA, [UNKNOWN], 'auto');

    it('doit ajouter au questionnaire figé les compléments du nouvel assureur, obligatoires, et les retirer du facultatif', () => {
      // quand
      const { schema, added } = withAddedComplements(frozen, schemaWithComplements(SCHEMA, [UNKNOWN, OYAT], 'auto'));

      // alors
      expect(added).toEqual(['driver.licenseCountry', 'insuranceHistory.claimsCount', 'insuranceHistory.claims.1.date']);
      const conducteur = schema.find(section => section.title === 'Conducteur')!;
      expect(paths(conducteur)).toEqual(['driver.licenseDate', 'driver.licenseCountry']);
      expect(conducteur.questions[1].required).toBe(true);
      expect(paths(optionalOf(schema))).toEqual(['driver.birthCountry']);
      // Les sections existantes gardent leur ordre ; la section facultative reste la dernière.
      expect(titles(schema)).toEqual(['Souscripteur', 'Conducteur', 'Antécédents', OPTIONAL_SECTION_TITLE]);
    });

    it("doit ne rien changer quand le nouvel assureur n'ajoute aucune question", () => {
      // quand
      const result = withAddedComplements(frozen, schemaWithComplements(SCHEMA, [UNKNOWN, { id: 'autre' }], 'auto'));

      // alors
      expect(result).toEqual({ schema: frozen, added: [] });
    });

    it('doit créer la section manquante avant la section facultative', () => {
      // étant donné
      const fresh: QuestionnaireSection[] = [...SCHEMA, { title: 'Véhicule', questions: [q('vehicle.parkingCity')] }];
      const withVehicle = { id: 'v', questions: { auto: ['vehicle.parkingCity'] } };

      // quand
      const { schema } = withAddedComplements(frozen, schemaWithComplements(fresh, [UNKNOWN, withVehicle], 'auto'));

      // alors
      expect(titles(schema).slice(-2)).toEqual(['Véhicule', OPTIONAL_SECTION_TITLE]);
    });
  });

  it('doit compter les questions posées et les facultatives', () => {
    // alors
    expect(askedQuestionCount(schemaWithComplements(SCHEMA, [UNKNOWN], 'auto'))).toEqual({ asked: 5, optional: 4 });
    expect(askedQuestionCount(SCHEMA)).toEqual({ asked: 9, optional: 0 });
  });
});
