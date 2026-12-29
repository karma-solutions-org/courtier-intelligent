import type { CanonicalData } from '@shared';
import { describe, expect, it, vi } from 'vitest';
import { AskAi } from './ai-fallback';
import { amountRegions, buildCaptureRequest, captureWithAi, mergeOffers, parseCaptureResponse, redactClientData } from './capture-ai';

const QUOTE_DATA: CanonicalData = {
  'client.lastName': 'Dupont',
  'client.firstName': 'Jean',
  'client.birthDate': '1985-03-12',
  'client.email': 'jean@example.fr',
  'client.address.street': '1 rue de la Paix',
  'vehicle.registration': 'AB-123-CD',
  'vehicle.fiscalPower': 5,
};

const PAGE = 'Votre devis n° DEV-77 pour Jean Dupont, né le 12/03/1985, 1 rue de la  Paix. Véhicule AB123CD. Tél. 06 12 34 56 78, contact : jean@example.fr. Formule à 712 € par an, ou 61,20 € par mois. Franchise 300 €.';

const EMPTY = { quoteNumber: null, premiumAnnual: null, premiumMonthly: null, deductibles: {}, guarantees: [], exclusions: [] };

describe('redactClientData', () => {
  it('doit masquer les valeurs du dossier (dates au format de la page, plaque sans tirets) et les coordonnées', () => {
    // quand
    const redacted = redactClientData(PAGE, QUOTE_DATA);

    // alors
    for (const secret of ['Dupont', 'Jean', '12/03/1985', 'rue de la', 'AB123CD', '06 12 34 56 78', 'jean@example.fr']) {
      expect(redacted).not.toContain(secret);
    }
  });

  it('doit garder les montants et le numéro de devis (ce qu’il faut lire)', () => {
    // quand
    const redacted = redactClientData(PAGE, QUOTE_DATA);

    // alors
    expect(redacted).toContain('712 €');
    expect(redacted).toContain('61,20 €');
    expect(redacted).toContain('DEV-77');
  });

  it('doit n’envoyer à l’IA que la page expurgée', () => {
    // quand
    const request = buildCaptureRequest(PAGE, QUOTE_DATA);

    // alors
    expect(request.messages[0].content).not.toContain('Dupont');
    expect(request.system).toContain('N\'invente rien');
  });
});

describe('redactClientData : formats et variantes', () => {
  it('doit masquer les valeurs du dossier sans casse ni accents', () => {
    // étant donné
    const data: CanonicalData = { 'client.lastName': 'Lefèvre', 'client.address.city': 'Saint-Étienne', 'vehicle.registration': 'AB-123-CD' };

    // quand
    const redacted = redactClientData('M. LEFEVRE de saint etienne, plaque ab 123 cd. Prime 500 €.', data);

    // alors
    expect(redacted).not.toMatch(/lefevre|etienne|ab 123 cd/i);
    expect(redacted).toContain('500 €');
  });

  it('doit masquer email, téléphone, IBAN, NIR, plaques, dates de naissance, code postal + ville', () => {
    // étant donné
    const page =
      'Mail : marie.durand@mail.fr ; tél +33 6 12 34 56 78 ou 01.23.45.67.89 ; IBAN FR76 3000 6000 0112 3456 7890 189 ; ' +
      'NIR 1 85 03 75 123 456 78 ; plaque EF-456-GH ou 1234 AB 75 ; née le 5/3/1990, le 1990-03-05 ou le 5 mars 1990 ; ' +
      'domicile 75008 Paris. Prime annuelle 712,40 € ; plafond 15000 EUR.';

    // quand
    const redacted = redactClientData(page, {});

    // alors
    for (const secret of ['marie.durand', '6 12 34 56 78', '01.23.45.67.89', 'FR76', '85 03 75', 'EF-456-GH', '1234 AB 75', '5/3/1990', '1990-03-05', '5 mars 1990', '75008', 'Paris']) {
      expect(redacted).not.toContain(secret);
    }
    expect(redacted).toContain('712,40 €');
    expect(redacted).toContain('15000 EUR');
  });
});

describe('amountRegions', () => {
  it('doit ne garder que les passages autour des montants', () => {
    // étant donné
    const page = `${'intro '.repeat(200)}Prime annuelle 712 € TTC${' blabla'.repeat(200)}`;

    // quand
    const regions = amountRegions(page, 20);

    // alors
    expect(regions).toContain('712 €');
    expect(regions.length).toBeLessThan(60);
  });

  it('doit plafonner la longueur des passages gardés', () => {
    // quand
    const regions = amountRegions('x'.repeat(50_000));

    // alors
    expect(regions.length).toBeLessThanOrEqual(12_000);
  });

  it('doit porter l’usage « capture » et un texte plafonné dans la requête', () => {
    // quand
    const request = buildCaptureRequest(`${PAGE} ${'z'.repeat(50_000)}`, QUOTE_DATA);

    // alors
    expect(request.purpose).toBe('capture');
    expect(request.messages[0].content.length).toBeLessThanOrEqual(12_000);
  }, 20_000); // 50 000 caractères à expurger : lent quand toute la suite tourne en parallèle
});

describe('parseCaptureResponse', () => {
  const answer = (offer: Record<string, unknown>) => `\`\`\`json\n${JSON.stringify({ isResultPage: true, ...offer })}\n\`\`\``;

  it('doit accepter les montants présents sur la page', () => {
    // quand
    const offer = parseCaptureResponse(
      answer({ quoteNumber: 'DEV-77', premiumAnnual: 712, premiumMonthly: 61.2, generalDeductible: 300, guarantees: [{ label: 'Vol', included: true, limit: null, deductible: 300 }], exclusions: [] }),
      PAGE,
    );

    // alors
    expect(offer).toEqual({
      quoteNumber: 'DEV-77',
      premiumAnnual: 712,
      premiumMonthly: 61.2,
      deductibles: { general: 300 },
      guarantees: [{ label: 'Vol', included: true, limit: null, deductible: 300 }],
      exclusions: [],
    });
  });

  it('doit écarter un montant ou un numéro de devis inventés (absents de la page)', () => {
    // quand
    const offer = parseCaptureResponse(answer({ quoteNumber: 'XYZ-1', premiumAnnual: 699, premiumMonthly: 61.2, guarantees: [{ label: 'Vol', included: true, limit: 5000, deductible: null }] }), PAGE);

    // alors
    expect(offer).toMatchObject({ quoteNumber: null, premiumAnnual: null, premiumMonthly: 61.2 });
    expect(offer?.guarantees[0].limit).toBeNull();
  });

  it('doit ne rien rendre quand l’IA dit que ce n’est pas une page de résultat', () => {
    // quand
    const offer = parseCaptureResponse('{"isResultPage":false}', PAGE);

    // alors
    expect(offer).toBeNull();
  });

  it('doit ne rien rendre quand la réponse n’est pas du JSON', () => {
    // quand
    const offer = parseCaptureResponse('Je ne sais pas.', PAGE);

    // alors
    expect(offer).toBeNull();
  });
});

describe('mergeOffers', () => {
  it('doit faire primer ce que le DOM a lu et compléter le reste par l’IA', () => {
    // quand
    const merged = mergeOffers(
      { ...EMPTY, premiumAnnual: 640, deductibles: { general: 300 } },
      { ...EMPTY, premiumAnnual: 999, premiumMonthly: 55, deductibles: { general: 999 }, guarantees: [{ label: 'Vol', included: true, limit: null, deductible: null }] },
    );

    // alors
    expect(merged).toMatchObject({ premiumAnnual: 640, premiumMonthly: 55, deductibles: { general: 300 } });
    expect(merged.guarantees).toHaveLength(1);
  });
});

describe('captureWithAi', () => {
  it('doit signaler une IA indisponible sans lever d’erreur', async () => {
    // étant donné
    const ask = vi.fn<AskAi>(async () => {
      throw new Error('quota');
    });

    // quand
    const result = await captureWithAi(PAGE, QUOTE_DATA, ask);

    // alors
    expect(result).toEqual({ offer: null, failure: 'ai_unavailable' });
  });

  it('doit signaler une réponse inutilisable', async () => {
    // quand
    const result = await captureWithAi(PAGE, QUOTE_DATA, async () => 'pas de JSON');

    // alors
    expect(result).toEqual({ offer: null, failure: 'ai_unusable' });
  });
});
