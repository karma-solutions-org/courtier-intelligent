import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { page } from 'vitest/browser';
import { SansSuiteDialogData, SansSuiteDialogPresentationComponent } from './sans-suite-dialog-presentation.component';

describe('SansSuiteDialogPresentationComponent', () => {
  let close: ReturnType<typeof vi.fn>;

  function open(reference: string | null = 'AUTO-2026-0042') {
    close = vi.fn();
    const data: SansSuiteDialogData = { reference };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(SansSuiteDialogPresentationComponent);
    const root = page.elementLocator(fixture.nativeElement);
    return {
      root,
      motif: root.getByRole('textbox', { name: 'Motif' }),
      confirm: root.getByRole('button', { name: 'Classer sans suite' }),
    };
  }

  it('affiche la référence du dossier et prévient que la clôture est définitive', async () => {
    const { root } = open();
    await expect.element(root.getByRole('heading', { name: 'Classer sans suite · AUTO-2026-0042' })).toBeVisible();
    await expect.element(root.getByText(/clos définitivement/)).toBeVisible();
  });

  it('sans référence : titre seul', async () => {
    const { root } = open(null);
    await expect.element(root.getByRole('heading', { name: 'Classer sans suite' })).toBeVisible();
  });

  it('motif obligatoire (des espaces ne suffisent pas)', async () => {
    const { motif, confirm } = open();
    await expect.element(confirm).toBeDisabled();
    await motif.fill('    ');
    await expect.element(confirm).toBeDisabled();
    await motif.fill('Client parti à la concurrence');
    await expect.element(confirm).toBeEnabled();
  });

  it('renvoie le motif sans les espaces autour, et compte les caractères (500 max)', async () => {
    const { root, motif, confirm } = open();
    await expect.element(motif).toHaveAttribute('maxlength', '500');
    await motif.fill('  Tarif trop élevé  ');
    await expect.element(root.getByText('20 / 500')).toBeVisible();
    await confirm.click();

    expect(close).toHaveBeenCalledWith('Tarif trop élevé');
  });
});
