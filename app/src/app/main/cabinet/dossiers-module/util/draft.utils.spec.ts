import { OcrField, QuestionnaireSection } from '@shared';
import { boundedSectionIndex, clientPieceAnswers, clientPieceAnswersToConfirm, missingInSection, sectionsAtStep, stepSections } from './draft.utils';

describe('boundedSectionIndex', () => {
  it('doit borner la reprise au questionnaire', () => {
    // alors
    expect(boundedSectionIndex(5, 3)).toBe(2);
    expect(boundedSectionIndex(1, 3)).toBe(1);
    expect(boundedSectionIndex(2, 0)).toBe(0);
  });
});

describe('missingInSection', () => {
  it('doit ne garder que les manques de la section affichée', () => {
    // étant donné
    const sections = [{ questions: [{ canonicalPath: 'vehicle.brand' }] }] as unknown as QuestionnaireSection[];

    // alors
    expect(missingInSection(sections, ['vehicle.brand', 'client.lastName'])).toEqual(['vehicle.brand']);
  });
});

describe('clientPieceAnswers', () => {
  const fields: OcrField[] = [
    { canonicalPath: 'vehicle.registration', value: 'AB-123-CD', confidence: 0.95 },
    { canonicalPath: 'vehicle.brand', value: 'Renault', confidence: 0.95 },
    { canonicalPath: 'vehicle.fiscalPower', value: 7, confidence: 0.5 },
    { canonicalPath: 'extra.numero_permis', value: '123456', confidence: 0.95 },
  ];
  const sections = [
    { questions: ['vehicle.registration', 'vehicle.brand', 'vehicle.fiscalPower'].map((canonicalPath) => ({ canonicalPath })) },
  ] as unknown as QuestionnaireSection[];

  it('doit écrire seulement les valeurs sûres, dans les champs vides', () => {
    // quand
    const paths = clientPieceAnswers(fields, { 'vehicle.brand': 'Peugeot' }, sections).map((field) => field.canonicalPath);

    // alors
    expect(paths).toEqual(['vehicle.registration']);
  });

  it("doit ignorer les champs absents du questionnaire (question d'un extranet non choisi)", () => {
    // quand
    const paths = clientPieceAnswers(fields, {}, sections).map((field) => field.canonicalPath);

    // alors
    expect(paths).not.toContain('extra.numero_permis');
  });
});

describe('stepSections / sectionsAtStep (section facultative)', () => {
  const sections = [
    { title: 'Conducteur', questions: [] },
    { title: 'Véhicule', questions: [] },
    { title: 'Informations complémentaires (facultatif)', questions: [], optional: true },
  ] as unknown as QuestionnaireSection[];
  const titles = (list: QuestionnaireSection[]) => list.map((section) => section.title);

  it("doit ne pas faire de la section facultative une étape", () => {
    // alors
    expect(titles(stepSections(sections))).toEqual(['Conducteur', 'Véhicule']);
  });

  it('doit afficher la section facultative seulement sous la dernière étape', () => {
    // alors
    expect(titles(sectionsAtStep(sections, 0))).toEqual(['Conducteur']);
    expect(titles(sectionsAtStep(sections, 1))).toEqual(['Véhicule', 'Informations complémentaires (facultatif)']);
  });

  it('doit ne rien changer à un questionnaire sans section facultative', () => {
    // alors
    expect(titles(sectionsAtStep(sections.slice(0, 2), 1))).toEqual(['Véhicule']);
  });
});

describe('clientPieceAnswersToConfirm', () => {
  const sections = [
    { questions: ['vehicle.registration', 'vehicle.fiscalPower', 'insuranceHistory.bonusMalus'].map((canonicalPath) => ({ canonicalPath })) },
  ] as unknown as QuestionnaireSection[];
  const fields: OcrField[] = [
    { canonicalPath: 'vehicle.registration', value: 'AB-123-CD', confidence: 0.95 },
    { canonicalPath: 'vehicle.fiscalPower', value: 7, confidence: 0.6 },
    { canonicalPath: 'insuranceHistory.bonusMalus', value: { value: 0.5, knowledge: 'KNOWN' }, confidence: 0.7 },
    { canonicalPath: 'extra.numero_permis', value: '123456', confidence: 0.5 },
  ];

  it('doit donner les valeurs incertaines des champs encore vides du dossier', () => {
    // quand
    const paths = clientPieceAnswersToConfirm(fields, { 'insuranceHistory.bonusMalus': { value: null, knowledge: 'UNKNOWN' } }, sections);

    // alors
    expect(paths.map((field) => field.canonicalPath)).toEqual(['vehicle.fiscalPower', 'insuranceHistory.bonusMalus']);
  });

  it('doit laisser de côté un champ déjà rempli', () => {
    // alors
    expect(clientPieceAnswersToConfirm(fields, { 'vehicle.fiscalPower': 5, 'insuranceHistory.bonusMalus': { value: 0.5, knowledge: 'KNOWN' } }, sections)).toEqual([]);
  });
});
