import { Assure, CanonicalData, OcrField, Question } from '@shared';
import { knownAnswers } from './known-answers.utils';

const question = (canonicalPath: string, label: string, type: Question['type'], extra: Partial<Question> = {}) =>
  ({ canonicalPath, label, type, required: true, ...extra }) as Question;

const CIVILITY = question('extra.civilite', 'Civilité', 'choice', {
  choices: [
    { value: 'H', label: 'Homme' },
    { value: 'F', label: 'Femme' },
  ],
});
const NPP = question('extra.npp', 'Avez-vous été résilié pour non-paiement (NPP) ?', 'boolean');
const SENIORITY = question('insuranceHistory.seniority', "Ancienneté d'assurance (mois)", 'number', { withKnowledge: true, mustBeKnown: true });
const CLIENT = { civilite: 'Mme', firstName: 'Léa', lastName: 'Martin', phone: '0612345678' } as Assure;
const SAME_PERSON: CanonicalData = {
  'client.lastName': 'Martin',
  'client.firstName': 'Léa',
  'driver.lastName': 'MARTIN',
  'driver.firstName': 'Léa',
};
const read = (canonicalPath: string, value: unknown, confidence: number) => ({ canonicalPath, value, confidence }) as OcrField;
const known = (questions: Question[], answers: CanonicalData = {}, fields: OcrField[] = [], client: Assure | null = null) =>
  knownAnswers(questions, { answers, read: fields, client });

describe('knownAnswers', () => {
  it('doit reprendre une valeur lue dans les documents, à confirmer quand la lecture est incertaine', () => {
    // quand
    const sure = known([SENIORITY], {}, [read(SENIORITY.canonicalPath, { value: 36, knowledge: 'KNOWN' }, 0.9)]);
    const unsure = known([SENIORITY], {}, [read(SENIORITY.canonicalPath, { value: 36, knowledge: 'KNOWN' }, 0.7)]);

    // alors
    expect(sure['insuranceHistory.seniority']).toEqual({ value: { value: 36, knowledge: 'KNOWN' }, source: 'document', sure: true });
    expect(unsure['insuranceHistory.seniority']?.sure).toBe(false);
  });

  it('doit reprendre la civilité de la fiche du client, avec les mots de l’assureur, quand il est le conducteur', () => {
    // alors
    expect(known([CIVILITY], SAME_PERSON, [], CLIENT)['extra.civilite']).toEqual({ value: 'F', source: 'client', sure: true });
  });

  it('doit ne pas donner la civilité du client à un autre conducteur, ni à son conjoint', () => {
    // étant donné
    const spouse = { ...CIVILITY, label: 'Civilité du conjoint' };

    // alors
    expect(known([CIVILITY], { ...SAME_PERSON, 'driver.firstName': 'Paul' }, [], CLIENT)).toEqual({});
    expect(known([spouse], SAME_PERSON, [], CLIENT)).toEqual({});
  });

  it('doit déduire « résilié pour non-paiement ? » des réponses du dossier, et rien quand elles manquent', () => {
    // alors
    expect(known([NPP], { 'insuranceHistory.wasTerminated': false })['extra.npp']).toEqual({ value: false, source: 'dossier', sure: true });
    expect(known([NPP])).toEqual({});
  });

  it('doit faire confirmer une réponse vraie en général seulement (stationnement à l’adresse du client)', () => {
    // étant donné
    const parking = question('vehicle.parkingCity', 'Ville de stationnement', 'text');

    // alors
    expect(known([parking], { 'client.address.city': 'Lyon' })['vehicle.parkingCity']).toEqual({ value: 'Lyon', source: 'dossier', sure: false });
  });

  it('doit préférer une réponse sûre à une lecture incertaine', () => {
    // alors
    expect(known([CIVILITY], SAME_PERSON, [read('extra.civilite', 'H', 0.6)], CLIENT)['extra.civilite']?.value).toBe('F');
  });

  it('doit écarter une valeur que la question n’accepte pas, et une question déjà répondue', () => {
    // alors
    expect(known([CIVILITY], {}, [read('extra.civilite', 'Mademoiselle', 0.99)])).toEqual({});
    expect(known([NPP], { 'extra.npp': true, 'insuranceHistory.wasTerminated': false })).toEqual({});
  });
});
