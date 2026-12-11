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
  it('chargement, puis message quand il n’y a encore aucune offre', async () => {
    const loading = await setup({ loaded: false });
    expect(loading.text()).toContain(COMPARISON_STRUCTURE.loading);
    expect(loading.el.querySelector('app-comparison-table')).toBeNull();

    TestBed.resetTestingModule();
    const empty = await setup({ columns: [] });
    expect(empty.text()).toContain(COMPARISON_STRUCTURE.empty);
  });

  it("une erreur est affichée seule (ni chargement, ni message « aucune offre »)", async () => {
    const { el, text } = await setup({ loaded: false, error: 'Comparatif indisponible.' });
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Comparatif indisponible.');
    expect(text()).not.toContain(COMPARISON_STRUCTURE.loading);
    expect(text()).not.toContain(COMPARISON_STRUCTURE.empty);
  });

  it('score indicatif expliqué ; sans couverture souhaitée, prévient que ni écarts ni score ne sont calculés', async () => {
    const withNeed = await setup({ columns: [COLUMN], need: { mandatoryGuarantees: [], niceToHave: [] } as unknown as NeedAnalysis });
    expect(withNeed.text()).toContain(COMPARISON_STRUCTURE.indicativeScore);

    TestBed.resetTestingModule();
    const without = await setup({ columns: [COLUMN], need: null });
    expect(without.text()).toContain(COMPARISON_STRUCTURE.noNeed);
  });

  it('liste les offres à refaire et les tarifs à vérifier, absents du comparatif', async () => {
    const { text } = await setup({ columns: [COLUMN], staleNames: ['Beta', 'Gamma'], toReviewNames: ['Delta'] });
    expect(text()).toContain('Offres à refaire (informations du dossier modifiées depuis le tarif) : Beta, Gamma.');
    expect(text()).toContain('Tarifs à vérifier, absents du comparatif : Delta.');
  });

  it("offre retenue : assureur, justification et offre figée au moment du choix", async () => {
    const decision = {
      insurerId: 'alpha',
      justification: 'Meilleures garanties',
      offerSnapshot: { premiumAnnual: 600, premiumMonthly: null, quoteNumber: 'D-9', score: 70 },
    } as unknown as Dossier['decision'];
    const { el, text } = await setup({ columns: [COLUMN], decision, insurerNames: new Map([['alpha', 'Alpha Assurances']]) });

    expect(text()).toContain('Offre retenue : Alpha Assurances');
    expect(text()).toContain('Meilleures garanties');
    expect(text()).toMatch(/Offre retenue \(figée au moment du choix\) : 600 € \/ an · devis D-9 · score 70/);
    expect(el.querySelector('button.reopen')).toBeNull();
  });

  it('« Revenir au comparatif » seulement si autorisé, et émet reopen', async () => {
    const decision = { insurerId: 'alpha', justification: 'Prix' } as unknown as Dossier['decision'];
    const { el, events } = await setup({ columns: [COLUMN], decision, canReopen: true });
    el.querySelector<HTMLButtonElement>('button.reopen')!.click();
    expect(events).toEqual(['reopen']);
  });

  it('transmet le choix fait dans le tableau', async () => {
    const { el, events } = await setup({ columns: [COLUMN], canDecide: true });
    el.querySelector<HTMLButtonElement>('app-comparison-table button')!.click();
    expect(events).toEqual(['choose:alpha']);
  });
});
