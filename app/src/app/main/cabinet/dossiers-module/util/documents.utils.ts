import { CanonicalData, CanonicalPath, CanonicalValue, foldText, isAnalyzableDocumentType, isAnswered, isKnownValue, OCR_CONFIDENCE_THRESHOLD, OcrField, QuestionnaireSection, questionsOf } from '@shared';
import { PickedDocumentType } from '../models/document-import.model';

/** Le fichier sera lu par l'IA : type reconnu automatiquement, ou type qui s'y prête. */
export const willAnalyze = (type: PickedDocumentType): boolean => type === 'auto' || isAnalyzableDocumentType(type);

/** Valeur lue à confirmer par le courtier : confiance sous le seuil. */
export const needsConfirmation = (field: OcrField): boolean => field.confidence < OCR_CONFIDENCE_THRESHOLD;

/** Sélection par défaut des valeurs lues : cochées si la lecture est sûre, décochées « à confirmer » sinon. */
export function defaultOcrSelection(fields: OcrField[]): Partial<Record<CanonicalPath, boolean>> {
  return Object.fromEntries(fields.map(f => [f.canonicalPath, !needsConfirmation(f)]));
}

/** Même champ lu sur plusieurs documents (recto et verso…) : on garde la lecture la plus sûre. */
export function mergeOcrFields(fields: OcrField[]): OcrField[] {
  const best = new Map<CanonicalPath, OcrField>();
  for (const field of fields) {
    const current = best.get(field.canonicalPath);
    if (!current || field.confidence > current.confidence) best.set(field.canonicalPath, field);
  }
  return [...best.values()];
}

/**
 * Valeurs lues qui répondent à une question du dossier. L'IA lit toutes les questions du produit, y compris celles
 * d'extranets non choisis pour ce dossier : le serveur les refuse, et une seule ferait refuser tout l'enregistrement.
 */
export function fieldsOfDossier(fields: OcrField[], sections: QuestionnaireSection[]): OcrField[] {
  const paths = new Set(questionsOf(sections).map(question => question.canonicalPath));
  return fields.filter(field => paths.has(field.canonicalPath));
}

/**
 * Date de naissance lue pour le conducteur (permis) ou le souscripteur (CIN) : c'est aussi celle de l'autre quand le
 * dossier et les documents leur donnent le même nom et le même prénom. Deux noms différents, ou un nom manquant : rien.
 */
export function withSamePersonBirthDate(fields: OcrField[], answers: CanonicalData): OcrField[] {
  const read = new Map(fields.map(field => [field.canonicalPath, field]));
  const name = (path: CanonicalPath): string => {
    const value = isAnswered(answers[path]) ? answers[path] : read.get(path)?.value;
    return typeof value === 'string' ? foldText(value).replace(/[^a-z]+/g, ' ').trim() : '';
  };
  const same = (a: CanonicalPath, b: CanonicalPath) => name(a) !== '' && name(a) === name(b);
  if (!same('client.lastName', 'driver.lastName') || !same('client.firstName', 'driver.firstName')) return fields;
  const added = (
    [
      ['client.birthDate', 'driver.birthDate'],
      ['driver.birthDate', 'client.birthDate'],
    ] as [CanonicalPath, CanonicalPath][]
  ).flatMap(([target, source]) => {
    const field = read.get(source);
    return field && !read.has(target) && !isAnswered(answers[target]) ? [{ ...field, canonicalPath: target }] : [];
  });
  return [...fields, ...added];
}

/** Réponses à appliquer au dossier : uniquement les valeurs cochées par le courtier. */
export function selectedOcrAnswers(fields: OcrField[], selection: Partial<Record<CanonicalPath, boolean>>): CanonicalData {
  return Object.fromEntries(fields.filter(f => selection[f.canonicalPath]).map(f => [f.canonicalPath, f.value]));
}

/** Valeur affichée (nombre avec niveau de connaissance, oui / non). */
export function formatOcrValue(value: CanonicalValue): string {
  if (isKnownValue(value)) return value.value === null ? '—' : String(value.value);
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  return value === null ? '—' : String(value);
}
