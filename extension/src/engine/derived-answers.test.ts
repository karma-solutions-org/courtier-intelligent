import type { CanonicalData } from '@shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { JobContext } from '../shared/messages';
import { applyDerivedAnswers, derivedAnswer } from './derived-answers';
import { analyzeForm } from './analyzer';
import { mapFields } from './mapping';
import { toMemoryFields, toRequiredPaths } from './memory';
import { planFill } from './plan';
import { FormRunner } from './runner';

/** Un extranet qui pose la question `label` en Oui / Non obligatoire. */
const ask = (label: string) => {
  document.body.innerHTML = `<form><fieldset><legend>${label} *</legend>
    <label><input type="radio" name="reponse" value="1" required> Oui</label><label><input type="radio" name="reponse" value="0"> Non</label></fieldset></form>`;
  return analyzeForm(document).fields;
};
const answer = (label: string, data: CanonicalData) => derivedAnswer(ask(label)[0], data)?.value;

const NPP = 'Avez-vous été résilié pour non-paiement (NPP) ?';
const OTHER = 'Avez-vous été résilié par la compagnie pour un autre motif ?';
const terminated = (reason: string | null, byInsurer: boolean | null = true): CanonicalData => ({
  'insuranceHistory.wasTerminated': true,
  'insuranceHistory.terminationReason': reason,
  'insuranceHistory.terminatedByInsurer': byInsurer,
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('derivedAnswer : motif de résiliation', () => {
  it('doit répondre non à chaque motif quand le dossier dit que le conducteur n’a jamais été résilié', () => {
    // étant donné
    const data: CanonicalData = { 'insuranceHistory.wasTerminated': false };

    // alors
    expect(answer(NPP, data)).toBe(false);
    expect(answer(OTHER, data)).toBe(false);
  });

  it('doit répondre selon le motif du dossier quand le conducteur a été résilié', () => {
    // alors
    expect(answer(NPP, terminated('non_paiement'))).toBe(true);
    expect(answer(NPP, terminated('sinistres'))).toBe(false);
    expect(answer(OTHER, terminated('non_paiement'))).toBe(false);
    expect(answer(OTHER, terminated('sinistres'))).toBe(true);
    expect(answer(OTHER, terminated('sinistres', false))).toBe(false);
  });

  it('doit ne rien déduire quand le motif, l’auteur ou la résiliation elle-même manque au dossier', () => {
    // alors
    expect(answer(NPP, terminated(null))).toBeNull();
    expect(answer(OTHER, terminated('sinistres', null))).toBeNull();
    expect(answer(NPP, {})).toBeNull();
  });

  it('doit laisser de côté une question générale, ou sur une nullité de contrat', () => {
    // alors
    expect(answer('Avez-vous déjà été résilié ?', terminated('sinistres'))).toBeUndefined();
    expect(answer('Avez-vous été résilié (non-paiement, sinistre, fausse déclaration) ?', terminated('sinistres'))).toBeUndefined();
    expect(answer('Avez-vous fait l’objet d’une nullité pour fausse déclaration ?', terminated('fausse_declaration'))).toBeUndefined();
  });
});

describe('derivedAnswer : conduite accompagnée', () => {
  it('doit répondre oui pour un permis AAC, et ne rien déduire d’un permis B', () => {
    // étant donné
    const label = "Permis obtenu dans le cadre de l'AAC";

    // alors
    expect(answer(label, { 'driver.licenseType': 'AAC' })).toBe(true);
    expect(answer(label, { 'driver.licenseType': 'B' })).toBeNull();
  });
});

describe('applyDerivedAnswers', () => {
  /** L'IA ou une mémoire ancienne a relié la question, trop vite, à « déjà résilié ? ». */
  const asTerminated = (fields: ReturnType<typeof ask>) =>
    mapFields(fields).map(m => ({ ...m, canonicalPath: 'insuranceHistory.wasTerminated' as const, status: 'mapped' as const }));

  it('doit ne pas répondre « Oui » à « résilié pour non-paiement ? » quand le motif du dossier est « sinistres »', () => {
    // étant donné
    const fields = ask(NPP);
    const data = terminated('sinistres');

    // quand
    const mappings = applyDerivedAnswers(fields, asTerminated(fields), data);

    // alors
    expect(planFill(fields, mappings, data).instructions.map(i => i.value)).toEqual([false]);
  });

  it('doit laisser la question au courtier plutôt que d’y répondre par la résiliation en général quand le motif manque', () => {
    // étant donné
    const fields = ask(NPP);
    const data = terminated(null);

    // quand
    const mappings = applyDerivedAnswers(fields, asTerminated(fields), data);

    // alors
    expect(planFill(fields, mappings, data).instructions).toEqual([]);
  });

  it('doit garder la réponse que le courtier a donnée à cette question précise', () => {
    // étant donné
    const fields = ask(NPP);
    const data: CanonicalData = { 'insuranceHistory.wasTerminated': false, 'extra.resiliation_npp': true };
    const mappings = mapFields(fields).map(m => ({ ...m, canonicalPath: 'extra.resiliation_npp' as const, status: 'mapped' as const }));

    // quand
    const result = applyDerivedAnswers(fields, mappings, data);

    // alors
    expect(planFill(fields, result, data).instructions.map(i => i.value)).toEqual([true]);
  });

  it('doit ne pas apprendre un champ rempli par déduction comme étant la question dont elle se déduit', () => {
    // étant donné
    const fields = ask(NPP);

    // quand
    const mappings = applyDerivedAnswers(fields, mapFields(fields), { 'insuranceHistory.wasTerminated': false });

    // alors
    expect(toMemoryFields(fields, mappings)).toEqual([]);
    expect(toRequiredPaths(fields, mappings)).toEqual([]);
  });
});

describe('FormRunner : questions de résiliation déduites du dossier', () => {
  it('doit cocher les réponses sans rien demander au courtier', async () => {
    // étant donné
    document.body.innerHTML = `<form>
      <label for="nom">Nom</label><input id="nom" name="nom">
      <label for="prenom">Prénom</label><input id="prenom" name="prenom">
      <label for="mail">Email</label><input id="mail" name="mail" type="email">
      <fieldset><legend>${NPP} *</legend><label><input type="radio" name="npp" value="1" required> Oui</label><label><input type="radio" name="npp" value="0"> Non</label></fieldset>
      <fieldset><legend>${OTHER} *</legend><label><input type="radio" name="autre" value="1" required> Oui</label><label><input type="radio" name="autre" value="0"> Non</label></fieldset>
    </form>`;
    const job: JobContext = {
      dossierId: 'd1', insurerId: 'oyat', insurerName: 'Oyat', status: 'requested', missingFields: [],
      quoteData: { 'client.lastName': 'Martin', 'client.firstName': 'Paul', 'client.email': 'paul@exemple.fr', ...terminated('sinistres') },
    };
    const discovered: string[] = [];
    const runner = new FormRunner(job, {
      doc: document,
      report: async () => undefined,
      publish: () => undefined,
      reportDiscovered: async (_fingerprint, fields) => void discovered.push(...fields.map(f => f.label)),
      askAi: async () => '{"mappings":[]}',
      quietMs: 20,
      settleTimeoutMs: 300,
    });

    // quand
    await runner.start();
    runner.stop();

    // alors
    expect(document.querySelector<HTMLInputElement>('input[name="npp"]:checked')?.value).toBe('0');
    expect(document.querySelector<HTMLInputElement>('input[name="autre"]:checked')?.value).toBe('1');
    expect(discovered).toEqual([]);
  });
});
