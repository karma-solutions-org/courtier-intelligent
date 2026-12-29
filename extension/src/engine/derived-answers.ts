import { foldText, type CanonicalData, type CanonicalPath } from '@shared';
import type { FormField } from './analyzer';
import type { Mapping } from './mapping';
import { questionTypeOf, valueOf } from './plan';
import { containsPhrase, normalize } from './text';

/**
 * Questions Oui / Non d'un extranet dont la réponse se déduit de celles du dossier, posées autrement. « Avez-vous été
 * résilié pour non-paiement ? » : le dossier dit s'il y a eu résiliation, par qui et pour quel motif. Rien n'est supposé :
 * une donnée manquante ne donne aucune réponse, et la question reste à poser au courtier.
 */

type Reason = 'non_paiement' | 'sinistres' | 'fausse_declaration' | 'alcoolemie';

/** Mots qui nomment un motif de résiliation dans une question. */
const REASON_WORDS: Record<Reason, string[]> = {
  non_paiement: ['non paiement', 'npp', 'impaye', 'impayes', 'defaut de paiement'],
  sinistres: ['sinistre', 'sinistres', 'sinistralite'],
  fausse_declaration: ['fausse declaration'],
  alcoolemie: ['alcool', 'alcoolemie', 'stupefiant', 'stupefiants'],
};

const TERMINATION_PATHS: ReadonlySet<CanonicalPath> = new Set<CanonicalPath>([
  'insuranceHistory.wasTerminated',
  'insuranceHistory.terminatedByInsurer',
  'insuranceHistory.terminationReason',
]);

/** Motif précis que vise une question sur la résiliation, « other » pour « un autre motif », ou `null` (question générale). */
function terminationReasonAsked(label: string): Reason | 'other' | null {
  if (!/\bresili/.test(normalize(label))) return null;
  if (/\b(autre motif|autres motifs|autre raison|motif autre|autre que)\b/.test(normalize(label))) return 'other';
  const named = (Object.keys(REASON_WORDS) as Reason[]).filter(reason => REASON_WORDS[reason].some(word => containsPhrase(label, word)));
  // Plusieurs motifs cités (« non-paiement, sinistre… ») : la question porte sur la résiliation en général.
  return named.length === 1 ? named[0] : null;
}

function terminationAnswer(asked: Reason | 'other', data: CanonicalData, label: string): boolean | null {
  const terminated = valueOf(data['insuranceHistory.wasTerminated']);
  if (terminated === false) return false;
  const reason = valueOf(data['insuranceHistory.terminationReason']);
  if (terminated !== true || typeof reason !== 'string') return null;
  if (asked !== 'other') return reason === asked;
  if (reason === 'non_paiement') return false;
  // « Résilié PAR LA COMPAGNIE pour un autre motif » : il faut savoir que la résiliation vient de l'assureur.
  if (!/\b(par (la|une|votre|un) (compagnie|assureur|precedent assureur)|par l assureur)\b/.test(normalize(label))) return true;
  const byInsurer = valueOf(data['insuranceHistory.terminatedByInsurer']);
  return typeof byInsurer === 'boolean' ? byInsurer : null;
}

/** « Permis obtenu en conduite accompagnée (AAC) ? » : seul un type de permis « AAC » au dossier y répond, par oui. */
function asksAccompaniedDriving(label: string): boolean {
  return containsPhrase(label, 'aac') || foldText(label).includes('conduite accompagnee');
}

/** Réponse déduite du dossier, `null` si elle ne s'en déduit pas, `undefined` si la question n'est pas de celles-ci. */
export function derivedAnswer(field: FormField, data: CanonicalData): { path: CanonicalPath; value: boolean | null } | undefined {
  if (questionTypeOf(field) !== 'boolean' || field.kind === 'checkbox') return undefined;
  const asked = terminationReasonAsked(field.label);
  if (asked) return { path: 'insuranceHistory.terminationReason', value: terminationAnswer(asked, data, field.label) };
  if (asksAccompaniedDriving(field.label)) {
    return { path: 'driver.licenseType', value: valueOf(data['driver.licenseType']) === 'AAC' ? true : null };
  }
  return undefined;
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
