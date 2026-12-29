import { CanonicalData, OcrField } from '@shared';
import { defaultOcrSelection, formatOcrValue, needsConfirmation, selectedOcrAnswers, withSamePersonBirthDate } from './documents.utils';

const fields: OcrField[] = [
  { canonicalPath: 'vehicle.registration', value: 'AB-123-CD', confidence: 0.95 },
  { canonicalPath: 'vehicle.brand', value: 'Renault', confidence: 0.8 },
  { canonicalPath: 'vehicle.fiscalPower', value: 7, confidence: 0.79 },
];

describe('pré-remplissage depuis un document', () => {
  it('doit décocher par défaut les valeurs sous le seuil de confiance, « à confirmer »', () => {
    // alors
    expect(needsConfirmation(fields[2])).toBe(true);
    expect(needsConfirmation(fields[1])).toBe(false);
    expect(defaultOcrSelection(fields)).toEqual({ 'vehicle.registration': true, 'vehicle.brand': true, 'vehicle.fiscalPower': false });
  });

  it("doit n'appliquer que les valeurs cochées", () => {
    // étant donné
    const selection = { ...defaultOcrSelection(fields), 'vehicle.brand': false, 'vehicle.fiscalPower': true };

    // alors
    expect(selectedOcrAnswers(fields, selection)).toEqual({ 'vehicle.registration': 'AB-123-CD', 'vehicle.fiscalPower': 7 });
    expect(selectedOcrAnswers(fields, {})).toEqual({});
  });

  it('doit afficher les valeurs lisiblement', () => {
    // alors
    expect(formatOcrValue({ value: 0.85, knowledge: 'KNOWN' })).toBe('0.85');
    expect(formatOcrValue(true)).toBe('Oui');
    expect(formatOcrValue(null)).toBe('—');
  });
});

describe('withSamePersonBirthDate', () => {
  const read: OcrField[] = [
    { canonicalPath: 'driver.lastName', value: 'LEFÈVRE', confidence: 0.95 },
    { canonicalPath: 'driver.firstName', value: 'Camille', confidence: 0.95 },
    { canonicalPath: 'driver.birthDate', value: '1988-11-03', confidence: 0.95 },
  ];
  const birthOf = (answers: CanonicalData) => withSamePersonBirthDate(read, answers).find((field) => field.canonicalPath === 'client.birthDate')?.value;

  it('doit donner au souscripteur la date de naissance lue sur son permis', () => {
    // alors
    expect(birthOf({ 'client.lastName': 'Lefèvre', 'client.firstName': 'Camille' })).toBe('1988-11-03');
  });

  it('doit ne rien donner à une autre personne, à un nom inconnu, ni remplacer une date déjà saisie', () => {
    // alors
    expect(birthOf({ 'client.lastName': 'Lefèvre', 'client.firstName': 'Anne' })).toBeUndefined();
    expect(birthOf({})).toBeUndefined();
    expect(birthOf({ 'client.lastName': 'Lefèvre', 'client.firstName': 'Camille', 'client.birthDate': '1960-01-01' })).toBeUndefined();
  });
});
