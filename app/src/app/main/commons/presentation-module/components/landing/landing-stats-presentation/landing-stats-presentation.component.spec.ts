import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { LANDING_PAGE_STRUCTURE } from '../landing-page.structure';
import { LandingStatsPresentationComponent } from './landing-stats-presentation.component';

describe('LandingStatsPresentationComponent', () => {
  it('doit afficher chaque chiffre clé avec son libellé, dans l’ordre', async () => {
    // étant donné
    const fixture = TestBed.createComponent(LandingStatsPresentationComponent);
    fixture.componentRef.setInput('stats', LANDING_PAGE_STRUCTURE.stats);
    await fixture.whenStable();

    // alors
    const stats = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.stat')].map(stat => [
      stat.querySelector('.stat-value')?.textContent,
      stat.querySelector('.stat-label')?.textContent,
    ]);
    expect(stats).toEqual(LANDING_PAGE_STRUCTURE.stats.map(stat => [stat.value, stat.label]));
    await expect.element(page.elementLocator(fixture.nativeElement).getByText('100 %')).toBeVisible();
  });
});
