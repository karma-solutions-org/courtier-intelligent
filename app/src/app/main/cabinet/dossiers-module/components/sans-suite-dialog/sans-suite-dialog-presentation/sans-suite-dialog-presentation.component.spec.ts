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

  it('doit afficher la référence du dossier et prévenir que la clôture est définitive', async () => {
    // étant donné
    const { root } = open();

    // alors
    await expect.element(root.getByRole('heading', { name: 'Classer sans suite · AUTO-2026-0042' })).toBeVisible();
    await expect.element(root.getByText(/clos définitivement/)).toBeVisible();
  });

  it('doit afficher le titre seul sans référence', async () => {
    // étant donné
    const { root } = open(null);

    // alors
    await expect.element(root.getByRole('heading', { name: 'Classer sans suite' })).toBeVisible();
  });

  it('doit exiger un motif (des espaces ne suffisent pas)', async () => {
    // étant donné
    const { motif, confirm } = open();

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await motif.fill('    ');

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await motif.fill('Client parti à la concurrence');

    // alors
    await expect.element(confirm).toBeEnabled();
  });

  it('doit compter les caractères (500 max) et renvoyer le motif sans les espaces autour quand le courtier confirme', async () => {
    // étant donné
    const { root, motif, confirm } = open();

    // alors
    await expect.element(motif).toHaveAttribute('maxlength', '500');

    // quand
    await motif.fill('  Tarif trop élevé  ');

    // alors
    await expect.element(root.getByText('20 / 500')).toBeVisible();

    // quand
    await confirm.click();

    // alors
    expect(close).toHaveBeenCalledWith('Tarif trop élevé');
  });
});
