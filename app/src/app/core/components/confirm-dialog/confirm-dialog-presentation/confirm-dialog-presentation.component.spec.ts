import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { page } from 'vitest/browser';
import { ConfirmDialogData } from '../models/confirm-dialog-data.model';
import { ConfirmDialogPresentationComponent } from './confirm-dialog-presentation.component';

/** Ouvre la vraie boîte de dialogue : le résultat est celui que reçoit l'appelant. */
async function open(data: ConfirmDialogData) {
  TestBed.configureTestingModule({ providers: [{ provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }] });
  const ref = TestBed.inject(MatDialog).open(ConfirmDialogPresentationComponent, { data });
  const results: unknown[] = [];
  ref.afterClosed().subscribe(result => results.push(result));
  await expect.element(page.getByRole('dialog')).toBeVisible();
  return { dialog: page.getByRole('dialog'), results };
}

describe('ConfirmDialogPresentationComponent', () => {
  afterEach(() => TestBed.inject(MatDialog).closeAll());

  const DATA: ConfirmDialogData = { title: 'Supprimer le client ?', message: 'Il ira dans la corbeille.', confirm: 'Supprimer' };

  it('doit afficher le titre et le message', async () => {
    // étant donné
    const { dialog } = await open(DATA);

    // alors
    await expect.element(dialog.getByRole('heading', { name: 'Supprimer le client ?' })).toBeVisible();
    await expect.element(dialog.getByText('Il ira dans la corbeille.')).toBeVisible();
  });

  it('doit rendre true quand le courtier confirme', async () => {
    // étant donné
    const { dialog, results } = await open(DATA);

    // quand
    await dialog.getByRole('button', { name: 'Supprimer' }).click();

    // alors
    await expect.poll(() => results).toEqual([true]);
  });

  it('doit placer le focus sur « Annuler » (Entrée ne confirme pas par mégarde) et rendre false quand le courtier annule', async () => {
    // étant donné
    const { dialog, results } = await open(DATA);
    await expect.element(dialog.getByRole('button', { name: 'Annuler' })).toHaveFocus();

    // quand
    await dialog.getByRole('button', { name: 'Annuler' }).click();

    // alors
    await expect.poll(() => results).toEqual([false]);
  });

  it('doit afficher le libellé d’annulation personnalisé et marquer l’action destructive', async () => {
    // étant donné
    const { dialog } = await open({ ...DATA, cancel: 'Garder', destructive: true });

    // alors
    await expect.element(dialog.getByRole('button', { name: 'Garder' })).toBeVisible();
    await expect.element(dialog.getByRole('button', { name: 'Supprimer' })).toHaveClass('danger');
  });
});
