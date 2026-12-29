import type { CanonicalData, CanonicalPath, CanonicalValue, MissingField, QuestionType } from '@shared';
import type { FormField } from './analyzer';
import type { Mapping } from './mapping';
import { normalize } from './text';

/** Valeur à écrire dans un champ. */
export type FillValue = string | number | boolean;

export interface FillInstruction {
  field: FormField;
  path: CanonicalPath;
  value: FillValue;
}

export interface FillPlan {
  /** Champs à remplir : mappés et dont le dossier fournit une valeur. */
  instructions: FillInstruction[];
  /** Champs obligatoires de l'extranet que le dossier ne renseigne pas : à demander au courtier (`needs_info`). */
  missing: MissingField[];
  /** Champs que ni les synonymes ni l'IA n'ont reconnus : laissés vides, à traiter à la main. */
  unmapped: FormField[];
}

/**
 * Valeur utilisable d'une donnée du dossier. Rien n'est inventé : `null`, absent et chaîne vide n'ont pas de valeur ;
 * un niveau de connaissance « inconnu » ou « l'assuré ne sait pas » non plus (il ne se remplit pas à la place du courtier).
 */
export function valueOf(raw: CanonicalValue | undefined): FillValue | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'object') return raw.knowledge === 'KNOWN' && raw.value !== null ? raw.value : null;
  if (typeof raw === 'string') return raw.trim() === '' ? null : raw;
  return raw;
}

/** Type de la question à poser au courtier pour un champ manquant, d'après le champ de l'extranet. */
export function questionTypeOf(field: FormField): QuestionType {
  switch (field.kind) {
    case 'date':
      return 'date';
    case 'number':
      return 'number';
    case 'checkbox':
      return 'boolean';
    case 'radio':
    case 'select':
      return isYesNo(field) ? 'boolean' : 'choice';
    default:
      return 'text';
  }
}

const isYesNo = (field: FormField): boolean =>
  field.options.length === 2 && field.options.every(option => /^(oui|non|yes|no)$/i.test(option.label.trim()));

/**
 * Réponse de repli quand le dossier n'a pas la donnée demandée par l'extranet : le véhicule stationne en général à
 * l'adresse du souscripteur, et un véhicule sans date d'achat connue est compté depuis sa mise en circulation.
 * Utilisée même si l'extranet ne marque pas le champ obligatoire (Zephir ne le signale qu'après « Suivant »).
 */
const FALLBACK_PATHS: Partial<Record<CanonicalPath, CanonicalPath>> = {
  'vehicle.parkingPostalCode': 'client.address.postalCode',
  'vehicle.parkingCity': 'client.address.city',
  'vehicle.purchaseDate': 'vehicle.firstRegistrationDate',
};

const sameText = (a: FillValue | null, b: FillValue | null): boolean =>
  typeof a === 'string' && typeof b === 'string' && normalize(a) !== '' && normalize(a) === normalize(b);

/** Le conducteur est-il le souscripteur ? Même nom et même prénom au dossier, et pas deux dates de naissance différentes. */
function driverIsClient(data: CanonicalData): boolean {
  const births = [valueOf(data['client.birthDate']), valueOf(data['driver.birthDate'])];
  if (births[0] !== null && births[1] !== null && births[0] !== births[1]) return false;
  return (
    sameText(valueOf(data['client.lastName']), valueOf(data['driver.lastName'])) &&
    sameText(valueOf(data['client.firstName']), valueOf(data['driver.firstName']))
  );
}

/** Valeur d'un chemin : celle du dossier, sinon la même information rangée ailleurs dans le dossier. */
function valueFor(path: CanonicalPath, data: CanonicalData): FillValue | null {
  const own = valueOf(data[path]);
  if (own !== null) return own;
  // Le questionnaire ne demande qu'un téléphone, celui du souscripteur : c'est aussi celui du conducteur si c'est lui.
  if (path === 'driver.phone' && driverIsClient(data)) return valueOf(data['client.phone']);
  // Aucun sinistre déclaré : aucun sinistre responsable ni non responsable.
  if ((path === 'insuranceHistory.responsibleClaimsCount' || path === 'insuranceHistory.nonResponsibleClaimsCount') && valueOf(data['insuranceHistory.claimsCount']) === 0) return 0;
  const fallback = FALLBACK_PATHS[path];
  return fallback ? valueOf(data[fallback]) : null;
}

/**
 * Transforme le mapping en plan : quoi remplir, quoi demander (champs obligatoires absents du dossier), quoi laisser.
 * Un champ facultatif sans donnée reste vide : l'extension ne remplit rien « par défaut ».
 */
export function planFill(fields: FormField[], mappings: Mapping[], quoteData: CanonicalData): FillPlan {
  const mappingByKey = new Map(mappings.map(mapping => [mapping.fieldKey, mapping]));
  const instructions: FillInstruction[] = [];
  const missing = new Map<CanonicalPath, MissingField>();
  const unmapped: FormField[] = [];

  for (const field of fields) {
    const mapping = mappingByKey.get(field.key);
    const path = mapping?.canonicalPath ?? null;
    if (!path) {
      unmapped.push(field);
      continue;
    }
    const value = mapping?.derived ?? valueFor(path, quoteData);
    if (value === null) {
      if (field.required && !missing.has(path)) {
        missing.set(path, { canonicalPath: path, label: field.label, type: questionTypeOf(field) });
      }
      continue;
    }
    instructions.push({ field, path, value });
  }
  return { instructions, missing: [...missing.values()], unmapped };
}
