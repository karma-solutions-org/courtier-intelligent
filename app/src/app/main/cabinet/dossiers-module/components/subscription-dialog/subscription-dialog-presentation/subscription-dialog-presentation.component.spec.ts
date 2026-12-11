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

  it('numéro de contrat et date d’effet obligatoires', async () => {
    const { contract, date, confirm } = open();
    await expect.element(confirm).toBeDisabled();

    await contract.fill('CT-2027-001');
    await expect.element(confirm).toBeDisabled();

    await date.fill(dayFromToday(10).typed);
    await expect.element(confirm).toBeEnabled();

    await contract.fill('   ');
    await expect.element(confirm).toBeDisabled();
  });

  it('renvoie le numéro sans espaces autour et la date au format AAAA-MM-JJ', async () => {
    const { contract, date, confirm } = open();
    const effective = dayFromToday(30);
    await contract.fill('  CT-2027-001 ');
    await date.fill(effective.typed);
    await confirm.click();

    expect(close).toHaveBeenCalledWith({ contractNumber: 'CT-2027-001', effectiveDate: effective.iso });
  });

  it("refuse une date d'effet à plus de deux ans, avec le motif", async () => {
    const { root, contract, date, confirm } = open();
    await contract.fill('CT-1');
    await date.fill(dayFromToday(3 * 365).typed);

    await expect.element(confirm).toBeDisabled();
    await expect
      .element(root.getByText("La date d'effet doit être comprise entre un an avant et deux ans après aujourd'hui."))
      .toBeVisible();
  });

  it('limite le numéro de contrat à 50 caractères', async () => {
    const { contract } = open();
    await expect.element(contract).toHaveAttribute('maxlength', '50');
  });
});
