import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { DossierStepperHeaderPresentationComponent } from './dossier-stepper-header-presentation.component';

async function setup(current: number) {
  const fixture = TestBed.createComponent(DossierStepperHeaderPresentationComponent);
  fixture.componentRef.setInput('current', current);
  await fixture.whenStable();
  return page.elementLocator(fixture.nativeElement).getByRole('list', { name: 'Étapes de création du dossier' }).getByRole('listitem');
}

describe('DossierStepperHeaderPresentationComponent', () => {
  it('les cinq étapes, dans l’ordre', async () => {
    const steps = await setup(1);
    expect(steps.elements().map(step => step.querySelector('.label')?.textContent)).toEqual([
      'Client',
      'Produit',
      'Extranets',
      'Documents',
      'Questionnaire',
    ]);
  });

  it('étapes passées cochées, étape courante signalée, suivantes numérotées', async () => {
    const steps = await setup(3);
    const items = steps.elements();
    expect(items.map(step => step.querySelector('.bullet')?.textContent?.trim())).toEqual(['check', 'check', '3', '4', '5']);
    expect(items.map(step => step.classList.contains('done'))).toEqual([true, true, false, false, false]);
    expect(items.map(step => step.getAttribute('aria-current'))).toEqual([null, null, 'step', null, null]);
  });
});
