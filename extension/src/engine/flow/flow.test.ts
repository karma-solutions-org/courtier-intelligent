import { afterEach, describe, expect, it } from 'vitest';
import { analyzeForm, type FormField } from '../analyzer';
import { genericAdapter } from '../extranets';
import { AdvanceGuard, replacedByBlankStep } from './advance';
import { ClaimRows, declaredClaims } from './claim-rows';
import { fillPlan } from './fill-step';

afterEach(() => {
  document.body.innerHTML = '';
});

const ADD = '<div><span>Ajouter un sinistre</span><svg></svg></div>';
const row = (n: number) => ({ row: n }) as FormField;

describe('ClaimRows', () => {
  describe('étant donné une page avec un bouton « Ajouter un sinistre »', () => {
    it('doit demander une ligne par sinistre déclaré, une seule fois par ligne', () => {
      // étant donné
      document.body.innerHTML = ADD;
      const rows = new ClaimRows(genericAdapter);
      const data = { 'insuranceHistory.claimsCount': 2 };

      // quand / alors
      expect(rows.nextAddButton(document, [], data)).not.toBeNull();
      // Le clic n'a rien ajouté : pas de nouvelle demande.
      expect(rows.nextAddButton(document, [], data)).toBeNull();
      expect(rows.nextAddButton(document, [row(1)], data)).not.toBeNull();
      expect(rows.nextAddButton(document, [row(1), row(2)], data)).toBeNull();
      rows.reset();
      expect(rows.nextAddButton(document, [], data)).not.toBeNull();
    });

    it('doit n’avoir rien à ajouter ni attendre de sinistre quand aucun sinistre n’est déclaré', () => {
      // étant donné
      document.body.innerHTML = ADD;
      const rows = new ClaimRows(genericAdapter);

      // alors
      expect(rows.nextAddButton(document, [], { 'insuranceHistory.claimsCount': 0 })).toBeNull();
      expect(rows.awaitsClaims(document, {})).toBe(false);
    });
  });

  it('doit ne pas prendre pour un tableau de sinistres le mot « sinistre » sans bouton d’ajout (volet Synthèse)', () => {
    // étant donné
    document.body.innerHTML = '<p>Sinistralité : 1 sinistre(s) corporel responsable(s)</p>';

    // alors
    expect(new ClaimRows(genericAdapter).awaitsClaims(document, { 'insuranceHistory.claimsCount': 1 })).toBe(false);
  });

  it('doit plafonner declaredClaims à 6', () => {
    // alors
    expect(declaredClaims({ 'insuranceHistory.claimsCount': 9 })).toBe(6);
  });
});

describe('replacedByBlankStep', () => {
  const PAGE = '<label for="bm">Bonus-malus</label><input id="bm" name="bonusMalus" />';

  it('doit voir une nouvelle étape quand la page est remplacée par une étape identique encore vide', () => {
    // étant donné
    document.body.innerHTML = PAGE;
    const filled = [document.querySelector<HTMLElement>('input')!];
    (filled[0] as HTMLInputElement).value = '0,68';

    // quand
    document.body.innerHTML = PAGE;

    // alors
    expect(replacedByBlankStep(filled, analyzeForm(document))).toBe(true);
  });

  it('doit ne pas voir de nouvelle étape quand l’étape est laissée en place', () => {
    // étant donné
    document.body.innerHTML = PAGE;
    const filled = [document.querySelector<HTMLElement>('input')!];

    // alors
    expect(replacedByBlankStep(filled, analyzeForm(document))).toBe(false);
  });

  it('doit ne pas voir de nouvelle étape quand l’étape est refusée puis réaffichée avec ses réponses', () => {
    // étant donné
    document.body.innerHTML = PAGE;
    const filled = [document.querySelector<HTMLElement>('input')!];

    // quand
    document.body.innerHTML = PAGE.replace('/>', 'value="0,68" />');

    // alors
    expect(replacedByBlankStep(filled, analyzeForm(document))).toBe(false);
    expect(replacedByBlankStep([], analyzeForm(document))).toBe(false);
  });
});

describe('AdvanceGuard', () => {
  it('doit autoriser un essai par étape, de nouveau après une nouvelle étape', () => {
    // étant donné
    const guard = new AdvanceGuard();

    // quand / alors
    expect(guard.firstTry('a')).toBe(true);
    expect(guard.firstTry('a')).toBe(false);
    guard.reset();
    expect(guard.firstTry('a')).toBe(true);
  });
});

describe('fillPlan : champ vidé par l’extranet après le remplissage', () => {
  const setup = () => {
    document.body.innerHTML = '<label for="v">Ville</label><input id="v" name="ville">';
    const analysis = analyzeForm(document);
    const plan = { instructions: [{ field: analysis.fields[0], path: 'client.address.city' as const, value: 'Paris' }], missing: [], unmapped: [] };
    const written = new Map<string, string>();
    return { input: document.getElementById('v') as HTMLInputElement, fill: () => fillPlan(plan, analysis, written, {}) };
  };

  it('doit le remplir de nouveau, une seule fois', async () => {
    // étant donné
    const { input, fill } = setup();
    await fill();
    input.value = '';

    // quand
    await fill();
    // alors
    expect(input.value).toBe('Paris');

    // quand
    input.value = '';
    await fill();
    // alors
    expect(input.value).toBe('');
  });

  it('doit ne pas toucher à une valeur que le courtier a corrigée', async () => {
    // étant donné
    const { input, fill } = setup();
    await fill();
    input.value = 'Lyon';

    // quand
    await fill();

    // alors
    expect(input.value).toBe('Lyon');
  });
});
