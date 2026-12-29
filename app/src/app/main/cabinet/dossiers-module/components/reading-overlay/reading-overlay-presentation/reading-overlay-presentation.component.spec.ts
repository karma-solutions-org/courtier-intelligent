import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { ReadingOverlayPresentationComponent } from './reading-overlay-presentation.component';

describe('ReadingOverlayPresentationComponent', () => {
  it('doit annoncer tout de suite un écran bloquant, avec le message de lecture', async () => {
    // étant donné
    const fixture = TestBed.createComponent(ReadingOverlayPresentationComponent);
    fixture.componentRef.setInput('message', 'Lecture de la carte grise…');
    await fixture.whenStable();

    // alors
    const overlay = page.elementLocator(fixture.nativeElement).getByRole('alertdialog');
    await expect.element(overlay).toHaveAttribute('aria-modal', 'true');
    await expect.element(overlay).toHaveAttribute('aria-live', 'assertive');
    await expect.element(overlay.getByText('Lecture de la carte grise…')).toBeVisible();
  });
});
