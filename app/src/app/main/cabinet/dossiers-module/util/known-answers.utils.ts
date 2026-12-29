import {
  Assure,
  CanonicalData,
  CanonicalPath,
  CanonicalValue,
  deducedAnswer,
  dossierValue,
  driverIsClient,
  foldText,
  isAnswered,
  isSameChoice,
  OcrField,
  PlainValue,
  Question,
  validateAnswer,
} from '@shared';
import { mergeOcrFields, needsConfirmation, withSamePersonBirthDate } from './documents.utils';

/** D'où vient une réponse déjà connue. */
export type KnownAnswerSource = 'document' | 'client' | 'dossier';

export interface KnownAnswer {
  value: CanonicalValue;
  source: KnownAnswerSource;
  /** Faux : lecture incertaine, ou réponse vraie en général mais pas toujours. Le courtier la confirme. */
  sure: boolean;
}

export type KnownAnswers = Partial<Record<CanonicalPath, KnownAnswer>>;

/** Ce qui est déjà connu quand on ajoute un assureur : les réponses du dossier, les documents lus, la fiche du client. */
export interface KnownSources {
  answers: CanonicalData;
  read: OcrField[];
  client: Assure | null;
}

/**
 * Réponses déjà connues à des questions que le dossier n'a pas encore : déduites de ses autres réponses, reprises de la
 * fiche du client, ou lues dans les documents. Une réponse sûre l'emporte sur une lecture incertaine. Rien n'est inventé :
 * une valeur que la question n'accepte pas (choix absent de la liste, hors bornes) est écartée.
 */
export function knownAnswers(questions: Question[], { answers, read, client }: KnownSources): KnownAnswers {
  const fields = new Map(withSamePersonBirthDate(mergeOcrFields(read), answers).map((field) => [field.canonicalPath, field]));
  const known: KnownAnswers = {};
  for (const question of questions) {
    if (isAnswered(answers[question.canonicalPath], question)) continue;
    const field = fields.get(question.canonicalPath);
    const candidates = [
      fromDossier(question, answers),
      fromClient(question, answers, client),
      field ? ({ value: field.value, source: 'document', sure: !needsConfirmation(field) } as const) : null,
    ].filter(
      (answer): answer is KnownAnswer =>
        answer !== null && isAnswered(answer.value, question) && validateAnswer(question, answer.value) === null,
    );
    const best = candidates.find((answer) => answer.sure) ?? candidates[0];
    if (best) known[question.canonicalPath] = best;
  }
  return known;
}

/** « Civilité », seule ou du souscripteur / conducteur principal : jamais celle d'une autre personne (conjoint, enfant…). */
const CIVILITY_LABEL = /^civilite( (du |de l )?(souscripteur|assure|conducteur( principal)?))?$/;
const asksCivility = (label: string): boolean => CIVILITY_LABEL.test(foldText(label).replace(/[^a-z]+/g, ' ').trim());

/** Valeur au format de la question (nombre avec niveau de connaissance). */
const asAnswer = (question: Question, value: PlainValue): CanonicalValue =>
  question.withKnowledge && typeof value === 'number' ? { value, knowledge: 'KNOWN' } : value;

function fromDossier(question: Question, answers: CanonicalData): KnownAnswer | null {
  const deduced = question.type === 'boolean' ? deducedAnswer(question.label, answers) : undefined;
  if (deduced) return deduced.value === null ? null : { value: deduced.value, source: 'dossier', sure: true };
  const elsewhere = dossierValue(question.canonicalPath, answers);
  return elsewhere && { value: asAnswer(question, elsewhere.value), source: 'dossier', sure: elsewhere.sure };
}

/** Fiche du client : ses coordonnées, et sa civilité quand la question porte sur lui. */
function fromClient(question: Question, answers: CanonicalData, client: Assure | null): KnownAnswer | null {
  if (!client) return null;
  const value = clientValue(question, answers, client);
  return value ? { value, source: 'client', sure: true } : null;
}

function clientValue(question: Question, answers: CanonicalData, client: Assure): string | null | undefined {
  const isDriver = driverIsClient(answers);
  switch (question.canonicalPath) {
    case 'client.birthDate':
      return client.birthDate;
    case 'client.email':
      return client.email;
    case 'client.phone':
      return client.phone;
    case 'driver.birthDate':
      return isDriver ? client.birthDate : null;
    case 'driver.phone':
      return isDriver ? client.phone : null;
  }
  // « Civilité » seule : sur un extranet, c'est souvent celle du conducteur. Reprise seulement si c'est la même personne.
  if (question.type !== 'choice' || !asksCivility(question.label) || !client.civilite || !isDriver) return null;
  const same = (question.choices ?? []).filter((choice) =>
    [choice.value, choice.label].some((text) => isSameChoice(text, client.civilite!)),
  );
  return same.length === 1 ? same[0].value : null;
}
