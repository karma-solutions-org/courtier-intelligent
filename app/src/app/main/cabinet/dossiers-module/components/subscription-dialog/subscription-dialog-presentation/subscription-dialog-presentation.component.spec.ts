import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialogRef } from '@angular/material/dialog';
import { page } from 'vitest/browser';
import { provideIsoDates } from '../../../../../../core/providers/iso-date-adapter';
import { SubscriptionDialogPresentationComponent } from './subscription-dialog-presentation.component';

/** Date du jour décalée de `days` jours : saisie « jj/mm/aaaa » et valeur ISO attendue. */
function dayFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const [y, m, d] = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')];
  return { typed: `${d}/${m}/${y}`, iso: `${y}-${m}-${d}` };
}

describe('SubscriptionDialogPresentationComponent', () => {
  let close: ReturnType<typeof vi.fn>;

  function open() {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MatDialogRef, useValue: { close } },
        provideIsoDates(),
      ],
    });
    const fixture = TestBed.createComponent(SubscriptionDialogPresentationComponent);
    const root = page.elementLocator(fixture.nativeElement);
    return {
      root,
      contract: root.getByRole('textbox', { name: 'Numéro de contrat' }),
      date: root.getByRole('textbox', { name: "Date d'effet (jj/mm/aaaa)" }),
      confirm: root.getByRole('button', { name: 'Enregistrer la souscription' }),
    };
  }

  it('doit exiger le numéro de contrat et la date d’effet', async () => {
    // étant donné
    const { contract, date, confirm } = open();

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await contract.fill('CT-2027-001');

    // alors
    await expect.element(confirm).toBeDisabled();

    // quand
    await date.fill(dayFromToday(10).typed);

    // alors
    await expect.element(confirm).toBeEnabled();

    // quand
    await contract.fill('   ');

    // alors
    await expect.element(confirm).toBeDisabled();
  });

  it('doit renvoyer le numéro sans espaces autour et la date au format AAAA-MM-JJ quand le courtier enregistre', async () => {
    // étant donné
    const { contract, date, confirm } = open();
    const effective = dayFromToday(30);

    // quand
    await contract.fill('  CT-2027-001 ');
    await date.fill(effective.typed);
    await confirm.click();

    // alors
    expect(close).toHaveBeenCalledWith({ contractNumber: 'CT-2027-001', effectiveDate: effective.iso });
  });

  it("doit refuser une date d'effet à plus de deux ans, avec le motif", async () => {
    // étant donné
    const { root, contract, date, confirm } = open();

    // quand
    await contract.fill('CT-1');
    await date.fill(dayFromToday(3 * 365).typed);

    // alors
    await expect.element(confirm).toBeDisabled();
    await expect
      .element(root.getByText("La date d'effet doit être comprise entre un an avant et deux ans après aujourd'hui."))
      .toBeVisible();
  });

  it('doit limiter le numéro de contrat à 50 caractères', async () => {
    // étant donné
    const { contract } = open();

    // alors
    await expect.element(contract).toHaveAttribute('maxlength', '50');
  });
});
