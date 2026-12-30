import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { CanonicalData, Insurer, Offer, QuoteJob } from '@shared';
import { page } from 'vitest/browser';
import { PricingCard } from '../../../store/pricing.store';
import { QuoteCardPresentationComponent } from './quote-card-presentation.component';

const INSURER: Insurer = {
  id: 'assureur-a',
  name: 'Assureur A',
  extranetUrl: 'https://extranet.assureur-a.example',
  extranetDomains: ['extranet.assureur-a.example'],
  productsSupported: ['auto'],
};

const job = (overrides: Partial<QuoteJob> = {}): QuoteJob => ({
  id: 'assureur-a',
  status: 'requested',
  ownerUid: 'u1',
  quoteData: {},
  missingFields: [],
  currentStep: null,
  totalSteps: null,
  error: null,
  attempts: 1,
  ...overrides,
});

const offer = (overrides: Partial<Offer> = {}): Offer => ({
  id: 'assureur-a',
  quoteNumber: 'DEV-1',
  premiumAnnual: 640,
  premiumMonthly: null,
  deductibles: {},
  guarantees: [],
  exclusions: [],
  source: 'manual',
  gaps: [],
  score: null,
  ...overrides,
});

/** La carte d'un assureur, telle que le courtier la voit. */
class QuoteCardTester {
  readonly fixture = TestBed.createComponent(QuoteCardPresentationComponent);
  readonly root = page.elementLocator(this.fixture.nativeElement);
  readonly launches: number[] = [];
  readonly answers: CanonicalData[] = [];

  constructor(card: Partial<PricingCard>, canPrice = true) {
    const component = this.fixture.componentInstance;
    component.launch.subscribe(() => this.launches.push(1));
    component.answered.subscribe((answers) => this.answers.push(answers));
    this.fixture.componentRef.setInput('card', {
      insurer: INSURER,
      job: null,
      offer: null,
      enabled: true,
      ...card,
    });
    this.fixture.componentRef.setInput('canPrice', canPrice);
  }

  button(name: string) {
    return this.root.getByRole('button', { name });
  }
}

describe('QuoteCardPresentationComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
  });

  it("doit proposer « Tarifer » désactivé quand aucun job n'existe et que le besoin n'est pas validé", async () => {
    // étant donné
    const blocked = new QuoteCardTester({}, false);

    // alors
    await expect.element(blocked.root.getByText(/Non lancée/)).toBeVisible();
    await expect.element(blocked.button('Tarifer')).toBeDisabled();
  });

  it("doit lancer la tarification quand le courtier clique « Tarifer » et qu'aucun job n'existe", async () => {
    // étant donné
    const ready = new QuoteCardTester({});

    // quand
    await ready.button('Tarifer').click();

    // alors
    expect(ready.launches).toHaveLength(1);
  });

  it("doit proposer seulement la saisie à la main quand l'extranet n'est pas coché pour ce produit", async () => {
    // étant donné
    const tester = new QuoteCardTester({ enabled: false });

    // alors
    await expect.element(tester.root.getByText(/Extranet non coché pour ce produit/)).toBeVisible();
    await expect.element(tester.button("Saisir l'offre")).toBeEnabled();
    await expect.element(tester.button('Tarifer')).not.toBeInTheDocument();
  });

  it("doit laisser finir la tarification en cours quand l'extranet vient d'être décoché", async () => {
    // étant donné
    const tester = new QuoteCardTester({ enabled: false, job: job({ status: 'filling' }) });

    // alors
    await expect.element(tester.button("Ouvrir l'extranet")).toBeVisible();
    await expect.element(tester.root.getByText(/Extranet non coché/)).not.toBeInTheDocument();
  });

  it("doit suivre le job en temps réel : étape en cours, et ouverture de l'extranet au lieu d'un nouveau lancement", async () => {
    // étant donné
    const tester = new QuoteCardTester({
      job: job({ status: 'filling', currentStep: 2, totalSteps: 3 }),
    });

    // alors
    await expect.element(tester.root.getByText(/Remplissage en cours/)).toBeVisible();
    await expect.element(tester.root.getByText(/Étape 2 sur 3/)).toBeVisible();
    await expect.element(tester.button("Ouvrir l'extranet")).toBeVisible();
    await expect.element(tester.button('Tarifer')).not.toBeInTheDocument();
  });

  it("doit afficher l'erreur d'un job en échec, et le relancer quand le courtier clique « Relancer »", async () => {
    // étant donné
    const tester = new QuoteCardTester({
      job: job({ status: 'failed', error: 'Page inconnue.', attempts: 2 }),
    });

    // alors
    await expect.element(tester.root.getByRole('alert').getByText(/Page inconnue./)).toBeVisible();
    await expect.element(tester.root.getByText(/2e tentative/)).toBeVisible();

    // quand
    await tester.button('Relancer').click();

    // alors
    expect(tester.launches).toHaveLength(1);
  });

  it('doit demander les champs manquants et envoyer les réponses quand elles sont remplies', async () => {
    // étant donné
    const tester = new QuoteCardTester({
      job: job({
        status: 'needs_info',
        missingFields: [{ canonicalPath: 'driver.profession', label: 'Profession', type: 'text' }],
      }),
    });

    // quand
    await tester.button("Envoyer à l'extension").click();

    // alors
    expect(tester.answers).toHaveLength(0);
    await expect.element(tester.root.getByText('Ce champ est obligatoire')).toBeVisible();

    // quand
    await tester.root.getByRole('textbox', { name: 'Profession *' }).fill('Infirmière');
    await tester.button("Envoyer à l'extension").click();

    // alors
    expect(tester.answers).toEqual([{ 'driver.profession': 'Infirmière' }]);
  });

  it("doit afficher l'offre obtenue et signaler une saisie manuelle", async () => {
    // étant donné
    const tester = new QuoteCardTester({ job: job({ status: 'captured' }), offer: offer() });

    // alors
    await expect.element(tester.root.getByText(/Tarif obtenu/)).toBeVisible();
    await expect.element(tester.root.getByText(/640/)).toBeVisible();
    await expect.element(tester.root.getByText(/Saisie manuelle/)).toBeVisible();
  });
});
