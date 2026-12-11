import { TestBed } from '@angular/core/testing';
import { DOSSIER_STATUS_LABELS, DossierStatus } from '@shared';
import { page } from 'vitest/browser';
import { StatusChipPresentationComponent } from './status-chip-presentation.component';

async function setup(status: DossierStatus) {
  const fixture = TestBed.createComponent(StatusChipPresentationComponent);
  fixture.componentRef.setInput('status', status);
  await fixture.whenStable();
  return { fixture, chip: page.elementLocator(fixture.nativeElement).getByText(DOSSIER_STATUS_LABELS[status]) };
}

describe('StatusChipPresentationComponent', () => {
  it.each(Object.keys(DOSSIER_STATUS_LABELS) as DossierStatus[])('statut « %s » : libellé et couleur', async status => {
    const { chip } = await setup(status);
    await expect.element(chip).toBeVisible();
    await expect.element(chip).toHaveAttribute('data-status', status);
  });

  it('suit le changement de statut', async () => {
    const { fixture } = await setup('tarification');
    fixture.componentRef.setInput('status', 'souscrit');
    await fixture.whenStable();
    await expect.element(page.elementLocator(fixture.nativeElement)).toHaveTextContent('Souscrit');
  });
});
