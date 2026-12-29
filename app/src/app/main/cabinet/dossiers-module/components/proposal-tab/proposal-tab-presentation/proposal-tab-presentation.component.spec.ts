import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Dossier, Offer, OfferSnapshot } from '@shared';
import { page } from 'vitest/browser';
import { ProposalTabPresentationComponent } from './proposal-tab-presentation.component';

// Comme l'application (app.config) : montants et dates en français.
registerLocaleData(localeFr);

const at = (iso: string) => ({ toMillis: () => new Date(iso).getTime() });

const OFFER = {
  premiumAnnual: 612,
  premiumMonthly: null,
  deductibles: { general: 300 },
  guarantees: [
    { code: 'RC', label: 'Responsabilité civile', included: true, limit: null, deductible: null },
    { code: 'VOL', label: 'Vol', included: true, limit: 15000, deductible: null },
    { code: 'BDG', label: 'Bris de glace', included: false, limit: null, deductible: null },
  ],
} as unknown as Offer;

const dossier = (overrides: Partial<Dossier> = {}) =>
  ({ id: 'd1', status: 'decision', decision: { insurerId: 'alpha', justification: 'Meilleur prix' }, ...overrides }) as Dossier;

async function setup(inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({
    providers: [
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: LOCALE_ID, useValue: 'fr-FR' },
    ],
  });
  const fixture = TestBed.createComponent(ProposalTabPresentationComponent);
  for (const [name, value] of Object.entries({ insurerName: 'Alpha', ...inputs })) fixture.componentRef.setInput(name, value);
  const events: unknown[] = [];
  fixture.componentInstance.sendRequested.subscribe(e => events.push(e));
  fixture.componentInstance.answerRequested.subscribe(e => events.push(e));
  fixture.componentInstance.subscriptionRequested.subscribe(() => events.push('souscrit'));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { el, root: page.elementLocator(el), events, text: () => el.textContent?.replace(/\s+/g, ' ') ?? '' };
}

describe('ProposalTabPresentationComponent', () => {
  it("doit ne rien afficher sans dossier", async () => {
    // étant donné
    const { text } = await setup({ dossier: null });

    // alors
    expect(text().trim()).toBe('');
  });

  it('doit résumer l’offre retenue : primes, franchises, garanties incluses avec plafond, justification', async () => {
    // étant donné
    const { text } = await setup({ dossier: dossier(), chosenOffer: OFFER });

    // alors
    expect(text()).toContain('Offre retenue : Alpha');
    expect(text()).toMatch(/Prime annuelle ?612 €/);
    expect(text()).not.toContain('Prime mensuelle');
    expect(text()).toMatch(/Franchise générale ?300 €/);
    expect(text()).toContain('Responsabilité civile');
    expect(text()).toMatch(/Vol \(plafond 15 000 €\)/);
    expect(text()).not.toContain('Bris de glace');
    expect(text()).toMatch(/Justification ?Meilleur prix/);
  });

  it('doit signaler une offre figée (copie au moment du choix et de l’envoi)', async () => {
    // étant donné
    const snapshot = { ...OFFER, insurerName: 'Alpha' } as unknown as OfferSnapshot;
    const { text } = await setup({
      dossier: dossier({ proposal: { offerSnapshot: snapshot, sentTo: 'a@b.fr', sentAt: at('2026-11-02T10:00:00') } as Dossier['proposal'] }),
      chosenOffer: snapshot,
    });

    // alors
    expect(text()).toContain("Offre figée au moment du choix et de l'envoi.");
  });

  it("doit signaler une offre retenue introuvable", async () => {
    // étant donné
    const missing = await setup({ dossier: dossier(), chosenOffer: null });

    // alors
    expect(missing.text()).toContain("L'offre retenue est introuvable.");
  });

  it('doit demander de relancer la tarification quand l’offre est à refaire (dossier modifié depuis le tarif)', async () => {
    // étant donné
    const stale = await setup({ dossier: dossier(), chosenOffer: OFFER, chosenOfferStale: true });

    // alors
    expect(stale.text()).toContain('relancez la tarification');
  });

  describe('étant donné une offre retenue à envoyer', () => {
    it('doit proposer un destinataire modifiable, exiger un email valide et transmettre le message facultatif quand le courtier envoie', async () => {
      // étant donné
      const { root, events } = await setup({ dossier: dossier(), chosenOffer: OFFER, canSend: true, defaultRecipient: 'client@mail.fr' });
      const recipient = root.getByRole('textbox', { name: 'Email du destinataire' });
      const send = root.getByRole('button', { name: 'Envoyer la proposition' });

      // alors
      await expect.element(recipient).toHaveValue('client@mail.fr');

      // quand
      await recipient.fill('pas-un-email');

      // alors
      await expect.element(send).toBeDisabled();

      // quand
      await recipient.fill('  autre@mail.fr ');
      await root.getByRole('textbox', { name: 'Message personnalisé (facultatif)' }).fill('  Bonjour, voici notre proposition.  ');
      await send.click();

      // alors
      expect(events).toEqual([{ to: 'autre@mail.fr', message: 'Bonjour, voici notre proposition.' }]);
    });

    it('doit ne pas afficher de formulaire sans droit d’envoi', async () => {
      // étant donné
      const { el } = await setup({ dossier: dossier(), chosenOffer: OFFER, canSend: false });

      // alors
      expect(el.querySelector('input[type="email"]')).toBeNull();
    });

    it('doit désactiver le bouton pendant un envoi', async () => {
      // étant donné
      const { root } = await setup({ dossier: dossier(), chosenOffer: OFFER, canSend: true, defaultRecipient: 'c@m.fr', busy: true });

      // alors
      await expect.element(root.getByRole('button', { name: 'Envoyer la proposition' })).toBeDisabled();
    });
  });

  describe('étant donné une proposition envoyée', () => {
    const sent = () =>
      dossier({
        status: 'proposition_envoyee',
        proposal: { sentTo: 'client@mail.fr', sentAt: at('2026-11-02T10:30:00') } as Dossier['proposal'],
      });

    it("doit rappeler l'envoi, proposer de renvoyer et transmettre la réponse du client quand le courtier l'enregistre", async () => {
      // étant donné
      const { root, text, events } = await setup({ dossier: sent(), chosenOffer: OFFER, canSend: true, defaultRecipient: 'client@mail.fr' });

      // alors
      expect(text()).toMatch(/Proposition envoyée le 2 nov\. 2026, 10:30 à client@mail\.fr/);
      await expect.element(root.getByRole('button', { name: 'Renvoyer' })).toBeVisible();

      // quand
      await root.getByRole('button', { name: 'Souscrit' }).click();
      await root.getByRole('button', { name: 'Refusé' }).click();

      // alors
      expect(events).toEqual(['souscrit', 'refuse']);
    });
  });

  it('doit afficher l’issue enregistrée : contrat, date d’effet et date d’enregistrement', async () => {
    // étant donné
    const { el, text } = await setup({
      dossier: dossier({
        status: 'souscrit',
        outcome: { result: 'souscrit', contractNumber: 'CT-77', effectiveDate: '2027-01-15', decidedAt: at('2026-12-01T09:00:00') },
      } as unknown as Partial<Dossier>),
      chosenOffer: OFFER,
    });

    // alors
    expect(el.querySelector('.outcome')?.getAttribute('data-status')).toBe('souscrit');
    expect(text()).toContain('Contrat souscrit');
    expect(text()).toContain('N° de contrat : CT-77');
    expect(text()).toContain("Date d'effet : 15 janv. 2027");
    expect(text()).toContain('Enregistré le 1 déc. 2026, 09:00');
    expect(text()).not.toContain('Réponse du client');
  });
});
