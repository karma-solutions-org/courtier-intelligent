import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Dossier, NeedAnalysis, Offer } from '@shared';
import { ComparisonColumn } from '../../comparison-table/comparison-table-presentation/comparison-table-presentation.component';
import { COMPARISON_STRUCTURE } from '../comparison-tab.structure';
import { ComparisonTabPresentationComponent } from './comparison-tab-presentation.component';

// Comme l'application (app.config) : montants en français.
registerLocaleData(localeFr);

const COLUMN: ComparisonColumn = {
  insurerId: 'alpha',
  insurerName: 'Alpha',
  offer: { premiumAnnual: 600, premiumMonthly: null, deductibles: {}, guarantees: [], gaps: [], score: 70 } as unknown as Offer,
};

async function setup(inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: LOCALE_ID, useValue: 'fr-FR' },
    ] });
  const fixture = TestBed.createComponent(ComparisonTabPresentationComponent);
  for (const [name, value] of Object.entries({ loaded: true, ...inputs })) fixture.componentRef.setInput(name, value);
  const events: string[] = [];
  fixture.componentInstance.reopen.subscribe(() => events.push('reopen'));
  fixture.componentInstance.choose.subscribe(column => events.push(`choose:${column.insurerId}`));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { el, events, text: () => el.textContent?.replace(/\s+/g, ' ') ?? '' };
}

describe('ComparisonTabPresentationComponent', () => {
  it('doit afficher le chargement, sans tableau, tant que le comparatif n’est pas chargé', async () => {
    // étant donné
    const loading = await setup({ loaded: false });

    // alors
    expect(loading.text()).toContain(COMPARISON_STRUCTURE.loading);
    expect(loading.el.querySelector('app-comparison-table')).toBeNull();
  });

  it('doit afficher un message quand il n’y a encore aucune offre', async () => {
    // étant donné
    const empty = await setup({ columns: [] });

    // alors
    expect(empty.text()).toContain(COMPARISON_STRUCTURE.empty);
  });

  it("doit afficher une erreur seule (ni chargement, ni message « aucune offre »)", async () => {
    // étant donné
    const { el, text } = await setup({ loaded: false, error: 'Comparatif indisponible.' });

    // alors
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Comparatif indisponible.');
    expect(text()).not.toContain(COMPARISON_STRUCTURE.loading);
    expect(text()).not.toContain(COMPARISON_STRUCTURE.empty);
  });

  it('doit expliquer le score indicatif quand une couverture est souhaitée', async () => {
    // étant donné
    const withNeed = await setup({ columns: [COLUMN], need: { mandatoryGuarantees: [], niceToHave: [] } as unknown as NeedAnalysis });

    // alors
    expect(withNeed.text()).toContain(COMPARISON_STRUCTURE.indicativeScore);
  });

  it('doit prévenir que ni écarts ni score ne sont calculés quand aucune couverture n’est souhaitée', async () => {
    // étant donné
    const without = await setup({ columns: [COLUMN], need: null });

    // alors
    expect(without.text()).toContain(COMPARISON_STRUCTURE.noNeed);
  });

  it('doit lister les offres à refaire et les tarifs à vérifier, absents du comparatif', async () => {
    // étant donné
    const { text } = await setup({ columns: [COLUMN], staleNames: ['Beta', 'Gamma'], toReviewNames: ['Delta'] });

    // alors
    expect(text()).toContain('Offres à refaire (informations du dossier modifiées depuis le tarif) : Beta, Gamma.');
    expect(text()).toContain('Tarifs à vérifier, absents du comparatif : Delta.');
  });

  it("doit afficher l'assureur retenu, la justification et l'offre figée au moment du choix", async () => {
    // étant donné
    const decision = {
      insurerId: 'alpha',
      justification: 'Meilleures garanties',
      offerSnapshot: { premiumAnnual: 600, premiumMonthly: null, quoteNumber: 'D-9', score: 70 },
    } as unknown as Dossier['decision'];
    const { el, text } = await setup({ columns: [COLUMN], decision, insurerNames: new Map([['alpha', 'Alpha Assurances']]) });

    // alors
    expect(text()).toContain('Offre retenue : Alpha Assurances');
    expect(text()).toContain('Meilleures garanties');
    expect(text()).toMatch(/Offre retenue \(figée au moment du choix\) : 600 € \/ an · devis D-9 · score 70/);
    expect(el.querySelector('button.reopen')).toBeNull();
  });

  it('doit émettre reopen quand le courtier clique « Revenir au comparatif », proposé seulement si autorisé', async () => {
    // étant donné
    const decision = { insurerId: 'alpha', justification: 'Prix' } as unknown as Dossier['decision'];
    const { el, events } = await setup({ columns: [COLUMN], decision, canReopen: true });

    // quand
    el.querySelector<HTMLButtonElement>('button.reopen')!.click();

    // alors
    expect(events).toEqual(['reopen']);
  });

  it('doit transmettre le choix quand le courtier choisit une offre dans le tableau', async () => {
    // étant donné
    const { el, events } = await setup({ columns: [COLUMN], canDecide: true });

    // quand
    el.querySelector<HTMLButtonElement>('app-comparison-table button')!.click();

    // alors
    expect(events).toEqual(['choose:alpha']);
  });
});
