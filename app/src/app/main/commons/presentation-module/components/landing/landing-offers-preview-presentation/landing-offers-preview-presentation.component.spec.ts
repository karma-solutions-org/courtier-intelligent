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
  it('doit être caché aux lecteurs d’écran (décoratif)', async () => {
    // étant donné
    const host = await setup();

    // alors
    expect(host.querySelector('.preview')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('doit afficher une carte par offre, la première étant l’offre retenue', async () => {
    // étant donné
    const host = await setup();

    // alors
    const offers = [...host.querySelectorAll('.offer')];
    expect(offers.map(offer => offer.querySelector('.offer-insurer')?.textContent)).toEqual(['Assureur A', 'Assureur B', 'Assureur C']);
    expect(offers.map(offer => offer.classList.contains('chosen'))).toEqual([true, false, false]);
    expect(host.querySelectorAll('.chosen-badge')).toHaveLength(1);
    expect(offers[0].querySelector('.chosen-badge')?.textContent).toBe('Offre retenue');
  });

  it('doit colorer l’écart au besoin et choisir son icône selon le statut', async () => {
    // étant donné
    const host = await setup();

    // alors
    const gaps = [...host.querySelectorAll('p.gap')];
    expect(gaps.map(gap => gap.className)).toEqual(['gap gap-ok', 'gap gap-warn', 'gap gap-ko']);
    expect(gaps.map(gap => gap.querySelector('mat-icon')?.textContent)).toEqual(['check_circle', 'error', 'cancel']);
  });
});
