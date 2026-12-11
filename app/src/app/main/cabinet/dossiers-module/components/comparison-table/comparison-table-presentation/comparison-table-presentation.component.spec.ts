import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Guarantee, Offer } from '@shared';
import { ComparisonColumn, ComparisonTablePresentationComponent, money } from './comparison-table-presentation.component';

const GUARANTEES = [
  { code: 'RC', label: 'Responsabilité civile' },
  { code: 'VOL', label: 'Vol' },
  { code: 'BDG', label: 'Bris de glace' },
] as Guarantee[];

const offer = (overrides: Partial<Offer>): Offer =>
  ({
    premiumAnnual: null,
    premiumMonthly: null,
    deductibles: {},
    guarantees: [],
    gaps: [],
    score: null,
    ...overrides,
  }) as Offer;

const ALPHA: ComparisonColumn = {
  insurerId: 'alpha',
  insurerName: 'Alpha',
  offer: offer({
    score: 82,
    premiumAnnual: 612.5,
    premiumMonthly: 52,
    deductibles: { general: 300, VOL: 450 },
    guarantees: [
      { code: 'RC', label: 'RC', included: true, limit: null, deductible: null },
      { code: 'VOL', label: 'Vol', included: true, limit: 15000, deductible: 200 },
    ],
  }),
};
const BETA: ComparisonColumn = {
  insurerId: 'beta',
  insurerName: 'Beta',
  offer: offer({
    score: 40,
    premiumAnnual: 480,
    guarantees: [{ code: 'RC', label: 'RC', included: true, limit: null, deductible: null }],
    gaps: [{ severity: 'ko', message: 'Garantie indispensable absente : Vol' }] as Offer['gaps'],
  }),
};
const GAMMA: ComparisonColumn = { insurerId: 'gamma', insurerName: 'Gamma', offer: offer({}) };

async function setup(inputs: Partial<Record<'decidedInsurerId' | 'canDecide' | 'busy', unknown>> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const fixture = TestBed.createComponent(ComparisonTablePresentationComponent);
  fixture.componentRef.setInput('columns', [ALPHA, BETA, GAMMA]);
  fixture.componentRef.setInput('guarantees', GUARANTEES);
  fixture.componentRef.setInput('mandatory', ['VOL']);
  fixture.componentRef.setInput('niceToHave', ['BDG']);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const chosen: ComparisonColumn[] = [];
  fixture.componentInstance.choose.subscribe(column => chosen.push(column));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  /** Cellules (une par assureur) de la ligne dont l'en-tête commence par `label`. */
  const cells = (label: string) => {
    const row = Array.from(el.querySelectorAll('tbody tr')).find(tr => tr.querySelector('th')?.textContent?.trim().startsWith(label));
    return Array.from(row?.querySelectorAll('td') ?? []).map(td => td.textContent?.replace(/\s+/g, ' ').trim());
  };
  return { el, cells, chosen };
}

describe('ComparisonTablePresentationComponent', () => {
  it('une colonne par assureur, le meilleur score mis en avant', async () => {
    const { el } = await setup();
    const headers = Array.from(el.querySelectorAll('thead th.insurer'));
    expect(headers.map(th => th.querySelector('.insurer-name')?.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(headers[0].classList).toContain('best');
    expect(headers[0].textContent).toContain('Meilleur score');
    expect(el.querySelectorAll('.best-flag')).toHaveLength(1);
  });

  it('score sur 100 coloré par niveau, « — » sans score', async () => {
    const { el, cells } = await setup();
    expect(cells('Score')).toEqual(['82/ 100', '40/ 100', '—']);
    const gauges = el.querySelectorAll('.gauge');
    expect(gauges[0].className).toContain('gauge--high');
    expect(gauges[1].className).toContain('gauge--low');
  });

  it('primes et franchise générale en euros, « — » si inconnues', async () => {
    const { cells } = await setup();
    expect(cells('Prime annuelle')).toEqual([money(612.5), money(480), '—'].map(v => v.replace(/\s+/g, ' ')));
    expect(cells('Prime mensuelle')).toEqual([money(52), '—', '—'].map(v => v.replace(/\s+/g, ' ')));
    expect(cells('Franchise générale')).toEqual([money(300), '—', '—'].map(v => v.replace(/\s+/g, ' ')));
  });

  it('couverture de chaque garantie, avec plafond et franchise (celle de l’offre prime)', async () => {
    const { cells } = await setup();
    expect(cells('Responsabilité civile')).toEqual(['check_circleIncluse', 'check_circleIncluse', 'cancelAbsente']);
    const vol = cells('Vol');
    expect(vol[0]).toContain('Incluse avec plafond');
    expect(vol[0]).toContain(`plafond ${money(15000)}`.replace(/\s+/g, ' '));
    expect(vol[0]).toContain(`franchise ${money(450)}`.replace(/\s+/g, ' '));
    expect(vol[1]).toContain('Absente');
  });

  it('signale les garanties indispensables et souhaitées du besoin', async () => {
    const { el } = await setup();
    const tag = (label: string) =>
      Array.from(el.querySelectorAll('tbody th')).find(th => th.textContent?.trim().startsWith(label))?.querySelector('.tag');
    expect(tag('Vol')?.textContent).toBe('indispensable');
    expect(tag('Bris de glace')?.textContent).toBe('souhaitée');
    expect(tag('Responsabilité civile')).toBeNull();
  });

  it('écarts avec la demande, « Aucun écart » sinon', async () => {
    const { cells } = await setup();
    const gaps = cells('Écarts avec la demande');
    expect(gaps[0]).toBe('Aucun écart');
    expect(gaps[1]).toContain('Garantie indispensable absente : Vol');
  });

  it('sans droit de décider : aucun bouton de choix', async () => {
    const { el } = await setup();
    expect(el.querySelectorAll('button')).toHaveLength(0);
  });

  it("choix d'une offre : renvoie la colonne ; l'offre retenue est marquée", async () => {
    const { el, chosen } = await setup({ canDecide: true, decidedInsurerId: 'beta' });
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.map(b => b.textContent?.trim())).toEqual(['Choisir cette offre', 'Offre retenue', 'Choisir cette offre']);
    expect(el.querySelectorAll('thead th.chosen')).toHaveLength(1);

    buttons[0].click();
    expect(chosen).toEqual([ALPHA]);
  });

  it('pendant un enregistrement : boutons désactivés', async () => {
    const { el } = await setup({ canDecide: true, busy: true });
    expect(Array.from(el.querySelectorAll('button')).every(b => b.disabled)).toBe(true);
  });
});
