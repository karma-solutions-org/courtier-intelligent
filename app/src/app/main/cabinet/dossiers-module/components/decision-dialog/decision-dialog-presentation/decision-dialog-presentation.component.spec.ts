import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { page } from 'vitest/browser';
import { DecisionDialogData, DecisionDialogPresentationComponent } from './decision-dialog-presentation.component';

describe('DecisionDialogPresentationComponent', () => {
  let close: ReturnType<typeof vi.fn>;

  function open(justification: string | null = null) {
    close = vi.fn();
    const data: DecisionDialogData = { insurerName: 'Allianz', justification };
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(DecisionDialogPresentationComponent);
    const root = page.elementLocator(fixture.nativeElement);
    return {
      root,
      field: root.getByRole('textbox', { name: 'Justification du choix' }),
      confirm: root.getByRole('button', { name: 'Retenir cette offre' }),
    };
  }

  it("doit rappeler l'offre retenue", async () => {
    // étant donné
    const { root } = open();

    // alors
    await expect.element(root.getByRole('heading', { name: "Retenir l'offre · Allianz" })).toBeVisible();
  });

  it('doit exiger une justification de 10 caractères minimum, espaces non comptés', async () => {
    // étant donné
    const { field, confirm } = open();

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await field.fill('   court   ');

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await field.fill('Meilleur rapport garanties / prix');

    // alors
    await expect.element(confirm).toBeEnabled();
  });

  it('doit renvoyer la justification sans les espaces autour quand le courtier confirme', async () => {
    // étant donné
    const { field, confirm } = open();

    // quand
    await field.fill('  Franchise vol la plus basse  ');
    await confirm.click();

    // alors
    expect(close).toHaveBeenCalledWith('Franchise vol la plus basse');
  });

  it('doit repartir de la justification précédente quand le courtier change de choix', async () => {
    // étant donné
    const { field, confirm } = open('Prime la plus basse du marché');

    // alors
    await expect.element(field).toHaveValue('Prime la plus basse du marché');
    await expect.element(confirm).toBeEnabled();
  });

  it('doit limiter la saisie à 2000 caractères', async () => {
    // étant donné
    const { field } = open();

    // alors
    await expect.element(field).toHaveAttribute('maxlength', '2000');
  });
});
