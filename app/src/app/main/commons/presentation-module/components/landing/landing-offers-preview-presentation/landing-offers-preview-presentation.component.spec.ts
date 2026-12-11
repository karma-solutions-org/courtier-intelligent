import { TestBed } from '@angular/core/testing';
import { LANDING_PAGE_STRUCTURE } from '../landing-page.structure';
import { LandingOffersPreviewPresentationComponent } from './landing-offers-preview-presentation.component';

async function setup() {
  const fixture = TestBed.createComponent(LandingOffersPreviewPresentationComponent);
  fixture.componentRef.setInput('preview', LANDING_PAGE_STRUCTURE.preview);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('LandingOffersPreviewPresentationComponent', () => {
  it('décoratif : caché aux lecteurs d’écran', async () => {
    const host = await setup();
    expect(host.querySelector('.preview')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('une carte par offre ; la première est l’offre retenue', async () => {
    const host = await setup();
    const offers = [...host.querySelectorAll('.offer')];
    expect(offers.map(offer => offer.querySelector('.offer-insurer')?.textContent)).toEqual(['Assureur A', 'Assureur B', 'Assureur C']);
    expect(offers.map(offer => offer.classList.contains('chosen'))).toEqual([true, false, false]);
    expect(host.querySelectorAll('.chosen-badge')).toHaveLength(1);
    expect(offers[0].querySelector('.chosen-badge')?.textContent).toBe('Offre retenue');
  });

  it('écart au besoin : couleur et icône selon le statut', async () => {
    const host = await setup();
    const gaps = [...host.querySelectorAll('p.gap')];
    expect(gaps.map(gap => gap.className)).toEqual(['gap gap-ok', 'gap gap-warn', 'gap gap-ko']);
    expect(gaps.map(gap => gap.querySelector('mat-icon')?.textContent)).toEqual(['check_circle', 'error', 'cancel']);
  });
});
