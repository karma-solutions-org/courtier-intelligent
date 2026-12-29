import { deducedAnswer, valueOf, type CanonicalData, type CanonicalPath } from '@shared';
import type { FormField } from './analyzer';
import type { Mapping } from './mapping';
import { questionTypeOf } from './plan';

/**
 * Questions Oui / Non d'un extranet dont la réponse se déduit de celles du dossier, posées autrement. « Avez-vous été
 * résilié pour non-paiement ? » : le dossier dit s'il y a eu résiliation, par qui et pour quel motif. Rien n'est supposé :
 * une donnée manquante ne donne aucune réponse, et la question reste à poser au courtier.
 */

const TERMINATION_PATHS: ReadonlySet<CanonicalPath> = new Set<CanonicalPath>([
  'insuranceHistory.wasTerminated',
  'insuranceHistory.terminatedByInsurer',
  'insuranceHistory.terminationReason',
]);

/** Réponse déduite du dossier, `null` si elle ne s'en déduit pas, `undefined` si la question n'est pas de celles-ci. */
export function derivedAnswer(field: FormField, data: CanonicalData): { path: CanonicalPath; value: boolean | null } | undefined {
  if (questionTypeOf(field) !== 'boolean' || field.kind === 'checkbox') return undefined;
  return deducedAnswer(field.label, data);
}

/**
 * Applique les réponses déduites aux champs que rien d'autre ne remplit : ni une question du dossier déjà répondue
 * (la réponse du courtier l'emporte), ni une correction à la main. Une question sur UN motif reliée à la résiliation en
 * général est dessaisie : « résilié : oui » ne répond pas à « résilié pour non-paiement ? ».
 */
export function applyDerivedAnswers(fields: FormField[], mappings: Mapping[], data: CanonicalData): Mapping[] {
  const fieldByKey = new Map(fields.map(field => [field.key, field]));
  return mappings.map((mapping): Mapping => {
    const field = fieldByKey.get(mapping.fieldKey);
    if (!field || mapping.source === 'manual') return mapping;
    const tooGeneral = mapping.canonicalPath !== null && TERMINATION_PATHS.has(mapping.canonicalPath);
    const answered = mapping.canonicalPath !== null && valueOf(data[mapping.canonicalPath]) !== null;
    if (answered && !tooGeneral) return mapping;
    const derived = derivedAnswer(field, data);
    if (!derived) return mapping;
    if (derived.value !== null) return { ...mapping, canonicalPath: derived.path, status: 'mapped', confidence: 1, derived: derived.value };
    return tooGeneral ? { ...mapping, canonicalPath: null, status: 'unmapped', confidence: 0 } : mapping;
  });
}
