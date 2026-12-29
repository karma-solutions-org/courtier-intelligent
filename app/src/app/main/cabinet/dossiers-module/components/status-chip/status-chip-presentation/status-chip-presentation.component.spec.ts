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
  it.each(Object.keys(DOSSIER_STATUS_LABELS) as DossierStatus[])('doit afficher le libellé et la couleur du statut « %s »', async status => {
    // étant donné
    const { chip } = await setup(status);

    // alors
    await expect.element(chip).toBeVisible();
    await expect.element(chip).toHaveAttribute('data-status', status);
  });

  it('doit suivre le changement de statut', async () => {
    // étant donné
    const { fixture } = await setup('tarification');

    // quand
    fixture.componentRef.setInput('status', 'souscrit');
    await fixture.whenStable();

    // alors
    await expect.element(page.elementLocator(fixture.nativeElement)).toHaveTextContent('Souscrit');
  });
});
