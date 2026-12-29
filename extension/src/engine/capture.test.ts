import { afterEach, describe, expect, it } from 'vitest';
import { mountAssureurA } from './__fixtures__/assureur-a';
import { RESULT_EMPTY, RESULT_LIST, RESULT_TABLE } from './__fixtures__/resultats';
import { analyzeForm } from './analyzer';
import { detectResultPage, extractFromDom, extractQuoteNumber, parseAmounts, sanitizeOffer } from './capture';
import { mapFields } from './mapping';

const mount = (html: string) => {
  document.body.innerHTML = html;
  return extractFromDom(document);
};

/** Champs de la page que l'extension saurait remplir avec le dossier. */
const fillable = () => mapFields(analyzeForm(document).fields).filter(m => m.status === 'mapped' && m.canonicalPath !== null).length;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('parseAmounts', () => {
  it('doit lire les montants en euros des formats courants', () => {
    // quand
    const amounts = parseAmounts('642,30 € — 1 234,50 € — 1.234 € — € 53,20 — 640 EUR — 15 000 €');

    // alors
    expect(amounts.map(a => a.value)).toEqual([
      642.3, 1234.5, 1234, 53.2, 640, 15000,
    ]);
  });

  it('doit ignorer les nombres sans devise (dates, numéros, puissance fiscale)', () => {
    // quand
    const amounts = parseAmounts('Né le 12/03/1985, 5 CV, devis 2026-0042');

    // alors
    expect(amounts).toEqual([]);
  });
});

describe('extractQuoteNumber', () => {
  it('doit reconnaître les tournures usuelles', () => {
    // quand
    const devis = extractQuoteNumber('Devis n° DEV-2026-0042 · valable');
    const reference = extractQuoteNumber('Référence du devis : Q7781-B');
    const proposition = extractQuoteNumber('Numéro de proposition : 88123');

    // alors
    expect(devis).toBe('DEV-2026-0042');
    expect(reference).toBe('Q7781-B');
    expect(proposition).toBe('88123');
  });

  it('doit exiger un chiffre dans le numéro', () => {
    // quand
    const quoteNumber = extractQuoteNumber('Devis n° gratuit');

    // alors
    expect(quoteNumber).toBeNull();
  });
});

describe('extractFromDom', () => {
  it('doit lire primes, numéro de devis, franchise générale, garanties et exclusions (tableau)', () => {
    // quand
    const { offer, resultHeading } = mount(RESULT_TABLE);

    // alors
    expect(resultHeading).toBe(true);
    expect(offer).toMatchObject({ quoteNumber: 'DEV-2026-0042', premiumAnnual: 642.3, premiumMonthly: 53.53, deductibles: { general: 300 } });
    expect(offer.guarantees).toEqual([
      { label: 'Responsabilité civile', included: true, limit: null, deductible: null },
      { label: 'Vol', included: true, limit: 15000, deductible: 300 },
      { label: 'Bris de glace', included: false, limit: null, deductible: 150 },
      { label: 'Assistance 0 km', included: true, limit: null, deductible: null },
    ]);
    expect(offer.exclusions).toEqual(['Conduite sans permis valide', 'Conduite sous l’emprise d’un état alcoolique']);
  });

  it('doit ne prendre pour une prime ni une franchise, ni un plafond, ni des frais de dossier', () => {
    // quand
    const { offer } = mount(RESULT_TABLE);

    // alors
    expect([offer.premiumAnnual, offer.premiumMonthly]).not.toContain(300);
    expect([offer.premiumAnnual, offer.premiumMonthly]).not.toContain(25);
    expect([offer.premiumAnnual, offer.premiumMonthly]).not.toContain(15000);
  });

  it('doit lire une offre présentée en liste de définitions et en liste à puces', () => {
    // quand
    const { offer } = mount(RESULT_LIST);

    // alors
    expect(offer).toMatchObject({ quoteNumber: 'Q7781-B', premiumAnnual: 586.8, premiumMonthly: 48.9 });
    expect(offer.guarantees).toEqual([
      { label: 'Responsabilité civile', included: true, limit: null, deductible: null },
      { label: 'Incendie', included: true, limit: 20000, deductible: 250 },
      { label: 'Défense pénale', included: false, limit: null, deductible: null },
    ]);
  });

  it('doit n’inventer rien : sans tarif affiché, primes nulles et listes vides', () => {
    // quand
    const { offer } = mount(RESULT_EMPTY);

    // alors
    expect(offer).toEqual({ quoteNumber: null, premiumAnnual: null, premiumMonthly: null, deductibles: {}, guarantees: [], exclusions: [] });
  });
});

describe('detectResultPage', () => {
  it('doit reconnaître la page de résultat', () => {
    // quand
    const detection = detectResultPage(mount(RESULT_TABLE), fillable());

    // alors
    expect(detection).toBe('found');
  });

  it('doit reconnaître la page probable dont aucune prime n’a été lue', () => {
    // quand
    const detection = detectResultPage(mount(RESULT_EMPTY), fillable());

    // alors
    expect(detection).toBe('likely');
  });

  it('doit ne pas prendre une étape du formulaire pour une page de résultat, même avec un prix affiché', () => {
    // étant donné
    mountAssureurA(document);
    document.body.insertAdjacentHTML('afterbegin', '<h2>Votre tarif estimé</h2><p>Prime annuelle : 640 €</p>');

    // quand
    const detection = detectResultPage(extractFromDom(document), fillable());

    // alors
    expect(detection).toBe('none');
  });

  it('doit ne pas retenir une page sans titre de résultat ni numéro de devis', () => {
    // quand
    const detection = detectResultPage(mount('<h1>Mon compte</h1><p>Dernier paiement : 53 € par mois</p>'), 0);

    // alors
    expect(detection).toBe('none');
  });
});

describe('sanitizeOffer', () => {
  it('doit écarter ce qui n’a pas le bon type ou dépasse les bornes, sans rien remplacer', () => {
    // quand
    const offer = sanitizeOffer({
      quoteNumber: '<script>',
      premiumAnnual: -4,
      premiumMonthly: 53.531,
      deductibles: { general: 300, 'bad key!': 1, vol: 'x' },
      guarantees: [{ label: 'Vol', included: true, limit: 1e12, deductible: null }, { label: '', included: true }, { label: 'RC' }],
      exclusions: ['  Alcool  ', 42, ''],
    });

    // alors
    expect(offer).toEqual({
      quoteNumber: null,
      premiumAnnual: null,
      premiumMonthly: 53.53,
      deductibles: { general: 300 },
      guarantees: [{ label: 'Vol', included: true, limit: null, deductible: null }],
      exclusions: ['Alcool'],
    });
  });
});
