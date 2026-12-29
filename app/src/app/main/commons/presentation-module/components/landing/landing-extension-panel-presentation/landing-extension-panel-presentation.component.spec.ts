import { TestBed } from '@angular/core/testing';
import { LANDING_PAGE_STRUCTURE } from '../landing-page.structure';
import { LandingExtensionPanelPresentationComponent } from './landing-extension-panel-presentation.component';

describe('LandingExtensionPanelPresentationComponent', () => {
  it('doit montrer un aperçu décoratif, étapes faites cochées et champ manquant signalé', async () => {
    // étant donné
    const fixture = TestBed.createComponent(LandingExtensionPanelPresentationComponent);
    fixture.componentRef.setInput('extension', LANDING_PAGE_STRUCTURE.extension);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const { panelTitle, panelSteps, panelMissing } = LANDING_PAGE_STRUCTURE.extension;

    // alors
    expect(host.querySelector('.panel')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.panel-title')?.textContent).toContain(panelTitle);
    const steps = [...host.querySelectorAll('.panel-steps li')];
    expect(steps.map(step => step.classList.contains('done'))).toEqual(panelSteps.map(step => step.done));
    expect(steps.map(step => step.querySelector('mat-icon')?.textContent)).toEqual(
      panelSteps.map(step => (step.done ? 'check_circle' : 'radio_button_unchecked')),
    );
    expect(host.querySelector('.panel-missing')?.textContent).toContain(panelMissing);
  });
});
